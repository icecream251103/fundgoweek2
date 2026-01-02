import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";
import { ethers } from "hardhat";

const VaultSystemModule = buildModule("VaultSystemModule", (m) => {
  // 1. Deploy Mock Token (cho môi trường test/local)
  // Trong thực tế, bạn có thể truyền địa chỉ token có sẵn vào
  const initialSupply = m.getParameter("initialSupply", 1_000_000n * 10n**18n);
  const token = m.contract("MockToken", [initialSupply]);

  // 2. Deploy VaultFactory
  const factory = m.contract("VaultFactory");

  // 3. Create a Vault via Factory
  // Ignition không hỗ trợ trực tiếp return value từ function call để dùng làm input cho step sau dễ dàng như script cũ
  // Nhưng ta có thể gọi function.
  const createVaultTx = m.call(factory, "createVault", [token]);

  // Lưu ý: Ignition chủ yếu để deploy contract. Việc tương tác phức tạp (như lấy địa chỉ vault vừa tạo)
  // thường được làm trong script post-deployment hoặc test.
  // Tuy nhiên, để đáp ứng yêu cầu "Deploy script logs addresses", ta sẽ dùng console.log trong script chạy module này
  // hoặc dùng m.library nếu cần.
  
  return { token, factory };
});

export default VaultSystemModule;
