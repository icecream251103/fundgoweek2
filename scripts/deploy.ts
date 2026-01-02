import { ethers } from "hardhat";

async function main() {
  console.log("Starting deployment...");

  // 1. Deploy Mock Token
  const MockToken = await ethers.getContractFactory("MockToken");
  const token = await MockToken.deploy(ethers.parseEther("1000000"));
  await token.waitForDeployment();
  const tokenAddress = await token.getAddress();
  console.log(`Token deployed to: ${tokenAddress}`);

  // 2. Deploy VaultFactory
  const VaultFactory = await ethers.getContractFactory("VaultFactory");
  const factory = await VaultFactory.deploy();
  await factory.waitForDeployment();
  const factoryAddress = await factory.getAddress();
  console.log(`VaultFactory deployed to: ${factoryAddress}`);

  // 3. Create a Vault via the factory
  console.log("Creating Vault...");
  const tx = await factory.createVault(tokenAddress);
  const receipt = await tx.wait();

  // Lấy địa chỉ Vault từ event VaultCreated
  // Event signature: VaultCreated(address indexed vault, address indexed token)
  // Trong ethers v6, việc parse log hơi khác một chút, nhưng ta có thể lấy từ factory.allVaults(0) cho đơn giản
  // hoặc parse logs.
  
  // Cách đơn giản nhất để lấy địa chỉ vault vừa tạo trong script này:
  const vaultAddress = await factory.allVaults(0);
  console.log(`Vault deployed to: ${vaultAddress}`);

  console.log("\n--- Deployment Summary ---");
  console.log(`Token:   ${tokenAddress}`);
  console.log(`Factory: ${factoryAddress}`);
  console.log(`Vault:   ${vaultAddress}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
