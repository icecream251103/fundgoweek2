import { ethers } from "hardhat";

async function main() {
  console.log("========================================");
  console.log("🚀 DEPLOYING VAULT SYSTEM (WEEK 3 - SECURED VERSION)");
  console.log("========================================\n");

  const [deployer] = await ethers.getSigners();
  console.log("Deployer address:", deployer.address);
  console.log("Balance:", ethers.formatEther(await ethers.provider.getBalance(deployer.address)), "BNB\n");

  // 1. Deploy Mock Token
  console.log("📝 Step 1: Deploying Mock Token...");
  const MockToken = await ethers.getContractFactory("MockToken");
  const token = await MockToken.deploy("Secured Test Token", "STK");
  await token.waitForDeployment();
  const tokenAddress = await token.getAddress();
  console.log(`✅ Token deployed to: ${tokenAddress}`);
  
  // Mint initial supply
  const mintTx = await token.mint(deployer.address, ethers.parseEther("1000000"));
  await mintTx.wait();
  console.log("✅ Minted 1,000,000 tokens to deployer\n");

  // 2. Deploy VaultFactory
  console.log("📝 Step 2: Deploying VaultFactory (with security fixes)...");
  const VaultFactory = await ethers.getContractFactory("VaultFactory");
  const factory = await VaultFactory.deploy();
  await factory.waitForDeployment();
  const factoryAddress = await factory.getAddress();
  console.log(`✅ VaultFactory deployed to: ${factoryAddress}\n`);

  // 3. Create a Vault via the factory
  console.log("📝 Step 3: Creating Vault through Factory...");
  const tx = await factory.createVault(tokenAddress);
  const receipt = await tx.wait();
  console.log(`✅ Transaction hash: ${receipt?.hash}`);

  const vaultAddress = await factory.allVaults(0);
  console.log(`✅ Vault deployed to: ${vaultAddress}\n`);

  // 4. Test initial deposit
  console.log("📝 Step 4: Testing initial deposit with minimum liquidity...");
  const vault = await ethers.getContractAt("Vault", vaultAddress);
  
  const depositAmount = ethers.parseEther("10000"); // 10,000 tokens
  const approveTx = await token.approve(vaultAddress, depositAmount);
  await approveTx.wait();
  console.log("✅ Approved vault to spend tokens");
  
  const depositTx = await vault.deposit(depositAmount);
  await depositTx.wait();
  console.log("✅ Deposited 10,000 tokens to vault");
  
  const shares = await vault.shares(deployer.address);
  const burnedShares = await vault.shares(ethers.ZeroAddress);
  console.log(`  - Deployer shares: ${ethers.formatEther(shares)}`);
  console.log(`  - Burned shares (minimum liquidity): ${burnedShares}`);

  // Summary
  console.log("\n========================================");
  console.log("✅ DEPLOYMENT COMPLETE");
  console.log("========================================");
  console.log("\n📋 CONTRACT ADDRESSES:");
  console.log("┌────────────────────┬────────────────────────────────────────────┐");
  console.log(`│ Token (STK)        │ ${tokenAddress} │`);
  console.log(`│ VaultFactory       │ ${factoryAddress} │`);
  console.log(`│ Vault              │ ${vaultAddress} │`);
  console.log("└────────────────────┴────────────────────────────────────────────┘");
  
  console.log("\n🔗 BSCSCAN LINKS:");
  console.log(`Token:   https://testnet.bscscan.com/address/${tokenAddress}`);
  console.log(`Factory: https://testnet.bscscan.com/address/${factoryAddress}`);
  console.log(`Vault:   https://testnet.bscscan.com/address/${vaultAddress}`);
  
  console.log("\n🛡️ SECURITY FEATURES:");
  console.log("✅ Reentrancy Guard - Prevents recursive calls");
  console.log("✅ Minimum Liquidity - Prevents share inflation attack");
  console.log("✅ Pause Mechanism - Factory can pause vault operations");
  
  console.log("\n📝 NEXT STEPS:");
  console.log("1. Verify contracts on BscScan");
  console.log("2. Test deposit/withdraw on testnet");
  console.log("3. Run security tests");
  console.log("4. Update SECURITY.md with deployment addresses");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
