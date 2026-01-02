import { expect } from "chai";
import { ethers } from "hardhat";
import { loadFixture } from "@nomicfoundation/hardhat-toolbox/network-helpers";

describe("Vault System", function () {
  async function deployVaultFixture() {
    const [owner, user1, user2, user3] = await ethers.getSigners();

    // Deploy Mock Token
    const MockToken = await ethers.getContractFactory("MockToken");
    const token = await MockToken.deploy(ethers.parseEther("1000000")); // 1M tokens

    // Deploy Factory
    const VaultFactory = await ethers.getContractFactory("VaultFactory");
    const factory = await VaultFactory.deploy();

    // Create Vault via Factory
    await factory.createVault(await token.getAddress());
    const vaultAddress = (await factory.allVaults(0));
    const Vault = await ethers.getContractFactory("Vault");
    const vault = Vault.attach(vaultAddress);

    // Distribute tokens to users
    await token.transfer(user1.address, ethers.parseEther("1000"));
    await token.transfer(user2.address, ethers.parseEther("1000"));
    await token.transfer(user3.address, ethers.parseEther("1000"));

    // Approve vault to spend tokens
    await token.connect(user1).approve(vaultAddress, ethers.MaxUint256);
    await token.connect(user2).approve(vaultAddress, ethers.MaxUint256);
    await token.connect(user3).approve(vaultAddress, ethers.MaxUint256);

    return { factory, vault, token, owner, user1, user2, user3 };
  }

  describe("Deployment", function () {
    it("Should set the correct factory and token", async function () {
      const { vault, factory, token } = await loadFixture(deployVaultFixture);
      expect(await vault.factory()).to.equal(await factory.getAddress());
      expect(await vault.token()).to.equal(await token.getAddress());
    });

    it("Should start with 0 shares and unpaused", async function () {
      const { vault } = await loadFixture(deployVaultFixture);
      expect(await vault.totalShares()).to.equal(0);
      expect(await vault.paused()).to.equal(false);
    });
  });

  describe("Deposits & Shares (Happy Path)", function () {
    it("First deposit should mint 1:1 shares", async function () {
      const { vault, user1 } = await loadFixture(deployVaultFixture);
      const amount = ethers.parseEther("100");

      await expect(vault.connect(user1).deposit(amount))
        .to.emit(vault, "Deposited")
        .withArgs(user1.address, amount, amount);

      expect(await vault.shares(user1.address)).to.equal(amount);
      expect(await vault.totalShares()).to.equal(amount);
    });

    it("Should maintain correct share ratio after multiple deposits", async function () {
      const { vault, token, user1, user2 } = await loadFixture(deployVaultFixture);
      
      // User 1 deposits 100
      await vault.connect(user1).deposit(ethers.parseEther("100"));
      
      // Simulate yield: Vault gains 100 tokens (total 200 tokens, 100 shares)
      // Price per share = 200 / 100 = 2 tokens per share
      await token.transfer(await vault.getAddress(), ethers.parseEther("100"));

      // User 2 deposits 200 tokens
      // Expected shares = (200 * 100) / 200 = 100 shares
      await vault.connect(user2).deposit(ethers.parseEther("200"));

      expect(await vault.shares(user2.address)).to.equal(ethers.parseEther("100"));
      expect(await vault.totalShares()).to.equal(ethers.parseEther("200"));
    });
  });

  describe("Withdrawals", function () {
    it("Should return correct proportional amount", async function () {
      const { vault, token, user1 } = await loadFixture(deployVaultFixture);
      
      await vault.connect(user1).deposit(ethers.parseEther("100"));
      
      // Simulate yield: Vault doubles in value
      await token.transfer(await vault.getAddress(), ethers.parseEther("100"));
      
      // User 1 withdraws half their shares (50 shares)
      // Total Supply: 200 tokens. Total Shares: 100.
      // Expected return: (50 * 200) / 100 = 100 tokens.
      const sharesToWithdraw = ethers.parseEther("50");
      
      await expect(vault.connect(user1).withdraw(sharesToWithdraw))
        .to.emit(vault, "Withdrawn")
        .withArgs(user1.address, ethers.parseEther("100"), sharesToWithdraw);

      expect(await vault.shares(user1.address)).to.equal(ethers.parseEther("50"));
    });

    it("Should handle full withdrawal correctly", async function () {
      const { vault, user1 } = await loadFixture(deployVaultFixture);
      await vault.connect(user1).deposit(ethers.parseEther("100"));
      await vault.connect(user1).withdraw(ethers.parseEther("100"));
      
      expect(await vault.shares(user1.address)).to.equal(0);
      expect(await vault.totalShares()).to.equal(0);
    });
  });

  describe("Edge Cases & Math", function () {
    it("Should prevent zero-share minting (Rounding down)", async function () {
      const { vault, token, user1, user2 } = await loadFixture(deployVaultFixture);
      
      // Setup: User 1 deposits 1 wei. Shares = 1. Balance = 1.
      await vault.connect(user1).deposit(1n);
      
      // Donate 100 ETH to vault to make 1 share worth ~100 ETH
      // Note: We need to use a user who has funds to donate. User 1 has ~999 ETH left.
      await token.connect(user1).transfer(await vault.getAddress(), ethers.parseEther("100"));
      
      // User 2 tries to deposit 1 ETH (which is much less than the value of 1 share)
      // shares = (1 ETH * 1) / (100 ETH + 1 wei) = 0
      await expect(vault.connect(user2).deposit(ethers.parseEther("1"))).to.be.revertedWith("Cannot mint 0 shares");
    });

    it("Should prevent zero-amount withdrawals", async function () {
        const { vault, user1 } = await loadFixture(deployVaultFixture);
        await vault.connect(user1).deposit(ethers.parseEther("100"));
        await expect(vault.connect(user1).withdraw(0)).to.be.revertedWith("Share amount must be greater than 0");
    });
  });

  describe("Access Control & Pausing", function () {
    it("Only factory can pause vault", async function () {
      const { vault, user1 } = await loadFixture(deployVaultFixture);
      // User tries to call setPaused directly on Vault
      await expect(vault.connect(user1).setPaused(true)).to.be.revertedWith("Caller is not the factory");
    });

    it("Factory owner can pause vault via factory", async function () {
      const { factory, vault, owner } = await loadFixture(deployVaultFixture);
      await factory.connect(owner).setVaultPaused(await vault.getAddress(), true);
      expect(await vault.paused()).to.equal(true);
    });

    it("Should block deposits and withdrawals when paused", async function () {
      const { factory, vault, owner, user1 } = await loadFixture(deployVaultFixture);
      await vault.connect(user1).deposit(ethers.parseEther("10")); // Setup
      
      await factory.connect(owner).setVaultPaused(await vault.getAddress(), true);
      
      await expect(vault.connect(user1).deposit(ethers.parseEther("10"))).to.be.revertedWith("Vault is paused");
      await expect(vault.connect(user1).withdraw(ethers.parseEther("10"))).to.be.revertedWith("Vault is paused");
    });

    it("Factory cannot pause unknown vault", async function () {
        const { factory, owner, user1 } = await loadFixture(deployVaultFixture);
        await expect(factory.connect(owner).setVaultPaused(user1.address, true)).to.be.revertedWith("Vault does not exist");
    });
  });
});
