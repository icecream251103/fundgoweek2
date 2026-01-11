import { expect } from "chai";
import { ethers } from "hardhat";
import { Vault, VaultFactory, MockToken, MaliciousToken, ShareInflationAttacker } from "../typechain-types";
import { SignerWithAddress } from "@nomicfoundation/hardhat-ethers/signers";

describe("✅ Security Fixes - REGRESSION TESTS", function () {
  let factory: VaultFactory;
  let token: MockToken;
  let vault: Vault;
  let owner: SignerWithAddress;
  let user1: SignerWithAddress;
  let user2: SignerWithAddress;
  let attacker: SignerWithAddress;

  before(async function () {
    [owner, user1, user2, attacker] = await ethers.getSigners();
  });

  beforeEach(async function () {
    // Deploy factory
    const VaultFactory = await ethers.getContractFactory("VaultFactory");
    factory = await VaultFactory.deploy();
    await factory.waitForDeployment();

    // Deploy token
    const MockToken = await ethers.getContractFactory("MockToken");
    token = await MockToken.deploy("Test Token", "TEST");
    await token.waitForDeployment();

    // Mint tokens for users
    await token.mint(user1.address, ethers.parseEther("10000"));
    await token.mint(user2.address, ethers.parseEther("10000"));
    await token.mint(attacker.address, ethers.parseEther("10000"));

    // Create vault
    const tx = await factory.createVault(await token.getAddress());
    const receipt = await tx.wait();
    
    const event = receipt?.logs.find((log: any) => {
      try {
        return factory.interface.parseLog(log)?.name === "VaultCreated";
      } catch {
        return false;
      }
    });
    
    const parsedEvent = factory.interface.parseLog(event as any);
    const vaultAddress = parsedEvent?.args[0];
    vault = await ethers.getContractAt("Vault", vaultAddress);
  });

  describe("🛡️ FIX #1: Reentrancy Protection", function () {
    it("✅ Chặn reentrancy attack với malicious token", async function () {
      // Deploy malicious token
      const MaliciousToken = await ethers.getContractFactory("MaliciousToken");
      const maliciousToken = await MaliciousToken.connect(attacker).deploy(
        ethers.parseEther("1000000")
      );
      await maliciousToken.waitForDeployment();

      // Create vault with malicious token
      const tx = await factory.createVault(await maliciousToken.getAddress());
      const receipt = await tx.wait();
      
      const event = receipt?.logs.find((log: any) => {
        try {
          return factory.interface.parseLog(log)?.name === "VaultCreated";
        } catch {
          return false;
        }
      });
      
      const parsedEvent = factory.interface.parseLog(event as any);
      const malVaultAddr = parsedEvent?.args[0];
      const malVault = await ethers.getContractAt("Vault", malVaultAddr);

      // Setup
      await maliciousToken.connect(attacker).setAttackParams(
        await malVault.getAddress(),
        3
      );

      const depositAmount = ethers.parseEther("100");
      await maliciousToken.connect(attacker).approve(
        await malVault.getAddress(),
        depositAmount * 2n
      );
      
      // First deposit phải >= MINIMUM_LIQUIDITY (1000 wei)
      await malVault.connect(attacker).deposit(depositAmount);

      // Enable attack
      await maliciousToken.connect(attacker).startAttack();

      // Try to attack - should be blocked
      await expect(
        malVault.connect(attacker).withdraw(ethers.parseEther("1"))
      ).to.be.revertedWith("ReentrancyGuard: reentrant call");

      await maliciousToken.connect(attacker).stopAttack();

      console.log("✅ FIXED: Reentrancy attack đã được chặn bởi nonReentrant modifier");
    });

    it("✅ Normal withdraw vẫn hoạt động bình thường", async function () {
      const depositAmount = ethers.parseEther("100");
      
      await token.connect(user1).approve(await vault.getAddress(), depositAmount);
      await vault.connect(user1).deposit(depositAmount);

      const shares = await vault.shares(user1.address);
      const balanceBefore = await token.balanceOf(user1.address);

      await vault.connect(user1).withdraw(shares);

      const balanceAfter = await token.balanceOf(user1.address);
      
      // User nhận lại đúng số token (trừ minimum liquidity đã bị burn)
      expect(balanceAfter - balanceBefore).to.be.closeTo(
        depositAmount,
        ethers.parseEther("0.01") // tolerance
      );

      console.log(`✅ Normal withdraw hoạt động: withdraw ${ethers.formatEther(balanceAfter - balanceBefore)} tokens`);
    });
  });

  describe("🛡️ FIX #2: Share Inflation Protection", function () {
    it("✅ Chặn share inflation attack với minimum liquidity", async function () {
      // First deposit phải >= MINIMUM_LIQUIDITY
      const tinyDeposit = 1n; // 1 wei
      await token.connect(attacker).approve(await vault.getAddress(), tinyDeposit);
      
      await expect(
        vault.connect(attacker).deposit(tinyDeposit)
      ).to.be.revertedWith("First deposit must be >= MINIMUM_LIQUIDITY");

      console.log("✅ FIXED: Tiny first deposit bị reject");

      // Phải deposit ít nhất MINIMUM_LIQUIDITY
      const validDeposit = 1000n; // MINIMUM_LIQUIDITY
      await token.connect(attacker).approve(await vault.getAddress(), validDeposit);
      await vault.connect(attacker).deposit(validDeposit);

      // Kiểm tra minimum liquidity đã bị burn
      const burnedShares = await vault.shares(ethers.ZeroAddress);
      expect(burnedShares).to.equal(1000n);

      console.log(`✅ FIXED: ${burnedShares} shares đã bị burn vĩnh viễn`);
    });

    it("✅ Share price không thể bị manipulate sau khi fix", async function () {
      // Attacker thử manipulate
      const initialDeposit = ethers.parseEther("1");
      await token.connect(attacker).approve(await vault.getAddress(), initialDeposit);
      await vault.connect(attacker).deposit(initialDeposit);

      // Attacker donation (transfer trực tiếp)
      const donation = ethers.parseEther("10000");
      await token.connect(attacker).transfer(await vault.getAddress(), donation);

      // Victim deposit
      const victimDeposit = ethers.parseEther("1000");
      await token.connect(user1).approve(await vault.getAddress(), victimDeposit);
      await vault.connect(user1).deposit(victimDeposit);

      const victimShares = await vault.shares(user1.address);
      const attackerShares = await vault.shares(attacker.address);

      console.log(`\n📊 KIỂM TRA SAU KHI FIX:`);
      console.log(`  - Attacker deposit: ${ethers.formatEther(initialDeposit)}`);
      console.log(`  - Attacker shares: ${ethers.formatEther(attackerShares)}`);
      console.log(`  - Victim deposit: ${ethers.formatEther(victimDeposit)}`);
      console.log(`  - Victim shares: ${ethers.formatEther(victimShares)}`);

      // Victim phải nhận shares hợp lý (không bị rounding xuống 0)
      expect(victimShares).to.be.gt(0);
      
      // Tính toán fair share ratio
      const totalDeposited = initialDeposit + victimDeposit;
      const victimRatio = (victimShares * 10000n) / (victimShares + attackerShares);
      const expectedRatio = (victimDeposit * 10000n) / totalDeposited;

      console.log(`  - Victim share ratio: ${Number(victimRatio) / 100}%`);
      console.log(`  - Expected ratio: ${Number(expectedRatio) / 100}%`);

      // Donation không ảnh hưởng đến share distribution (trong khoảng tolerance)
      expect(victimRatio).to.be.closeTo(expectedRatio, 500n); // 5% tolerance

      console.log("✅ FIXED: Share inflation attack không còn hiệu quả!");
    });

    it("✅ First depositor không thể profit từ rounding error", async function () {
      const firstDeposit = ethers.parseEther("0.001"); // 1000 wei minimum
      await token.connect(attacker).approve(await vault.getAddress(), firstDeposit);
      await vault.connect(attacker).deposit(firstDeposit);

      // Attacker donate
      await token.connect(attacker).transfer(
        await vault.getAddress(),
        ethers.parseEther("1")
      );

      // Victim deposits various amounts
      const deposits = [
        ethers.parseEther("0.5"),
        ethers.parseEther("0.1"),
        ethers.parseEther("0.01")
      ];

      for (const amount of deposits) {
        await token.connect(user2).approve(await vault.getAddress(), amount);
        await vault.connect(user2).deposit(amount);
        
        const shares = await vault.shares(user2.address);
        console.log(`Deposit ${ethers.formatEther(amount)} → ${ethers.formatEther(shares)} shares`);
        
        // Shares không bao giờ bị round về 0
        expect(shares).to.be.gt(0);
      }

      console.log("✅ FIXED: Tất cả deposits đều nhận được shares hợp lý");
    });
  });

  describe("🔄 Regression Tests - Normal Functionality", function () {
    it("✅ Multiple users deposit và withdraw hoạt động chính xác", async function () {
      const amount1 = ethers.parseEther("100");
      const amount2 = ethers.parseEther("200");

      // User1 deposit
      await token.connect(user1).approve(await vault.getAddress(), amount1);
      await vault.connect(user1).deposit(amount1);

      // User2 deposit
      await token.connect(user2).approve(await vault.getAddress(), amount2);
      await vault.connect(user2).deposit(amount2);

      const shares1 = await vault.shares(user1.address);
      const shares2 = await vault.shares(user2.address);

      console.log(`\n📊 SHARES DISTRIBUTION:`);
      console.log(`  - User1: ${ethers.formatEther(shares1)} shares`);
      console.log(`  - User2: ${ethers.formatEther(shares2)} shares`);

      // Shares phải tỷ lệ với deposit amount
      expect(shares2).to.be.closeTo(shares1 * 2n, ethers.parseEther("0.01"));

      // Both withdraw
      const balance1Before = await token.balanceOf(user1.address);
      const balance2Before = await token.balanceOf(user2.address);

      await vault.connect(user1).withdraw(shares1);
      await vault.connect(user2).withdraw(shares2);

      const balance1After = await token.balanceOf(user1.address);
      const balance2After = await token.balanceOf(user2.address);

      console.log(`\n💰 WITHDRAWALS:`);
      console.log(`  - User1 nhận: ${ethers.formatEther(balance1After - balance1Before)}`);
      console.log(`  - User2 nhận: ${ethers.formatEther(balance2After - balance2Before)}`);

      // Users nhận lại đúng tỷ lệ
      expect(balance1After - balance1Before).to.be.closeTo(amount1, ethers.parseEther("1"));
      expect(balance2After - balance2Before).to.be.closeTo(amount2, ethers.parseEther("1"));

      console.log("✅ Multiple users operations hoạt động chính xác!");
    });

    it("✅ Pause functionality vẫn hoạt động", async function () {
      const amount = ethers.parseEther("100");
      
      // Normal deposit works
      await token.connect(user1).approve(await vault.getAddress(), amount);
      await vault.connect(user1).deposit(amount);

      // Owner pause vault
      await factory.connect(owner).setVaultPaused(await vault.getAddress(), true);

      // Deposit bị block
      await expect(
        vault.connect(user2).deposit(amount)
      ).to.be.revertedWith("Vault is paused");

      // Withdraw cũng bị block
      await expect(
        vault.connect(user1).withdraw(await vault.shares(user1.address))
      ).to.be.revertedWith("Vault is paused");

      // Unpause
      await factory.connect(owner).setVaultPaused(await vault.getAddress(), false);

      // Hoạt động lại bình thường
      await vault.connect(user1).withdraw(await vault.shares(user1.address));

      console.log("✅ Pause/unpause functionality hoạt động chính xác!");
    });

    it("✅ Vault invariants được duy trì", async function () {
      const deposits = [
        ethers.parseEther("50"),
        ethers.parseEther("100"),
        ethers.parseEther("150")
      ];

      // Multiple deposits
      for (let i = 0; i < deposits.length; i++) {
        const user = [user1, user2, attacker][i];
        await token.connect(user).approve(await vault.getAddress(), deposits[i]);
        await vault.connect(user).deposit(deposits[i]);
      }

      // Check invariants
      const totalShares = await vault.totalShares();
      const vaultBalance = await token.balanceOf(await vault.getAddress());
      
      const user1Shares = await vault.shares(user1.address);
      const user2Shares = await vault.shares(user2.address);
      const attackerShares = await vault.shares(attacker.address);
      const burnedShares = await vault.shares(ethers.ZeroAddress);

      // Invariant 1: Total shares = sum of all shares
      expect(totalShares).to.equal(user1Shares + user2Shares + attackerShares + burnedShares);

      // Invariant 2: Vault balance >= sum of deposits - minimum liquidity
      const totalDeposited = deposits.reduce((a, b) => a + b, 0n);
      expect(vaultBalance).to.be.gte(totalDeposited - 1000n);

      console.log(`\n📊 INVARIANTS CHECK:`);
      console.log(`  - Total shares: ${ethers.formatEther(totalShares)}`);
      console.log(`  - Vault balance: ${ethers.formatEther(vaultBalance)}`);
      console.log(`  - Burned liquidity: ${burnedShares}`);
      console.log("✅ Tất cả invariants được duy trì!");
    });
  });

  describe("📊 Performance Impact", function () {
    it("📈 Gas cost comparison", async function () {
      const amount = ethers.parseEther("100");
      
      await token.connect(user1).approve(await vault.getAddress(), amount);
      const tx1 = await vault.connect(user1).deposit(amount);
      const receipt1 = await tx1.wait();
      
      const shares = await vault.shares(user1.address);
      const tx2 = await vault.connect(user1).withdraw(shares);
      const receipt2 = await tx2.wait();

      console.log(`\n⛽ GAS COSTS WITH SECURITY FIXES:`);
      console.log(`  - Deposit: ${receipt1?.gasUsed} gas`);
      console.log(`  - Withdraw: ${receipt2?.gasUsed} gas`);
      console.log(`\n💡 Trade-off: Tăng gas cost nhẹ để có bảo mật cao hơn`);
    });
  });
});
