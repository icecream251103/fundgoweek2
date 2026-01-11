# Hướng Dẫn Verify Contracts trên BSCScan

## Thông Tin Deployment

**Network:** BSC Testnet (Chain ID: 97)  
**Deployed:** January 2026

### Contract Addresses

| Contract | Address |
|----------|---------|
| Token (STK) | `0x8CC97c6aa0A0F7976cEE71D2313F446cfc18136d` |
| VaultFactory | `0xBC6D78A9F5390722116A00E87E8053CAE20d5E6f` |
| Vault | `0x8Bc9fcFea9f90FE14C30918B67fdd1227124BE07` |

---

## Phương Pháp 1: Verify qua Hardhat (Recommended)

### Bước 1: Cài đặt Plugin
```bash
npm install --save-dev @nomicfoundation/hardhat-verify
```

### Bước 2: Cập nhật hardhat.config.ts
```typescript
import "@nomicfoundation/hardhat-verify";

const config: HardhatUserConfig = {
  // ... existing config
  etherscan: {
    apiKey: {
      bscTestnet: process.env.BSCSCAN_API_KEY
    }
  }
};
```

### Bước 3: Lấy API Key
1. Truy cập: https://bscscan.com/myapikey
2. Đăng ký/Đăng nhập
3. Tạo API key mới
4. Thêm vào `.env`:
```
BSCSCAN_API_KEY=your_api_key_here
```

### Bước 4: Verify Contracts

**Verify Token:**
```bash
npx hardhat verify --network bscTestnet 0x8CC97c6aa0A0F7976cEE71D2313F446cfc18136d "Secured Test Token" "STK"
```

**Verify VaultFactory:**
```bash
npx hardhat verify --network bscTestnet 0xBC6D78A9F5390722116A00E87E8053CAE20d5E6f
```

**Verify Vault:**
```bash
npx hardhat verify --network bscTestnet 0x8Bc9fcFea9f90FE14C30918B67fdd1227124BE07 0x8CC97c6aa0A0F7976cEE71D2313F446cfc18136d 0xBC6D78A9F5390722116A00E87E8053CAE20d5E6f
```

---

## Phương Pháp 2: Verify Thủ Công trên BscScan

### Bước 1: Truy cập Contract trên BscScan
1. Vào https://testnet.bscscan.com/address/[CONTRACT_ADDRESS]
2. Click tab "Contract"
3. Click "Verify and Publish"

### Bước 2: Chọn Options
- **Compiler Type:** Solidity (Single file)
- **Compiler Version:** v0.8.20+commit.a1b79de6
- **Open Source License Type:** MIT

### Bước 3: Paste Source Code

**MockToken.sol:**
```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract MockToken {
    string public name;
    string public symbol;
    uint8 public decimals = 18;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    constructor(string memory _name, string memory _symbol) {
        name = _name;
        symbol = _symbol;
    }

    function transfer(address recipient, uint256 amount) external returns (bool) {
        require(balanceOf[msg.sender] >= amount, "Insufficient balance");
        balanceOf[msg.sender] -= amount;
        balanceOf[recipient] += amount;
        emit Transfer(msg.sender, recipient, amount);
        return true;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        emit Approval(msg.sender, spender, amount);
        return true;
    }

    function transferFrom(address sender, address recipient, uint256 amount) external returns (bool) {
        require(balanceOf[sender] >= amount, "Insufficient balance");
        require(allowance[sender][msg.sender] >= amount, "Insufficient allowance");
        
        allowance[sender][msg.sender] -= amount;
        balanceOf[sender] -= amount;
        balanceOf[recipient] += amount;
        emit Transfer(sender, recipient, amount);
        return true;
    }

    function mint(address to, uint256 amount) public {
        totalSupply += amount;
        balanceOf[to] += amount;
        emit Transfer(address(0), to, amount);
    }
}
```

### Bước 4: Constructor Arguments (ABI-encoded)

**Token Constructor:**
- Name: "Secured Test Token"
- Symbol: "STK"

Encode parameters:
```
0x0000000000000000000000000000000000000000000000000000000000000040
0000000000000000000000000000000000000000000000000000000000000080
0000000000000000000000000000000000000000000000000000000000000013
5365637572656420546573742546f6b656e000000000000000000000000000000
0000000000000000000000000000000000000000000000000000000000000003
53544b0000000000000000000000000000000000000000000000000000000000
```

**Vault Constructor:**
- Token address: `0x8CC97c6aa0A0F7976cEE71D2313F446cfc18136d`
- Factory address: `0xBC6D78A9F5390722116A00E87E8053CAE20d5E6f`

---

## Xác Minh Thành Công

Sau khi verify thành công, bạn sẽ thấy:
- Checkmark xanh trên BscScan
- Tab "Read Contract" để đọc state
- Tab "Write Contract" để tương tác
- Source code hiển thị đầy đủ

---

## Test Tương Tác

### 1. Read Contract State
Truy cập tab "Read Contract" và kiểm tra:
- `totalShares()` - Should be 11000 (10000 + 1000 burned)
- `shares(deployer_address)` - Should be 10000
- `shares(0x000...000)` - Should be 1000 (burned)
- `paused()` - Should be false

### 2. Write Contract (Test Deposit)
**Chú ý:** Cần testnet BNB và approve token trước

1. Approve token cho vault:
   ```
   Token.approve(vault_address, amount)
   ```

2. Deposit vào vault:
   ```
   Vault.deposit(amount)
   ```

3. Check shares:
   ```
   Vault.shares(your_address)
   ```

### 3. Test Security Features

**Test Minimum Liquidity:**
```javascript
// Thử deposit ít hơn MINIMUM_LIQUIDITY vào vault mới
// Should fail with: "First deposit must be >= MINIMUM_LIQUIDITY"
```

**Test Reentrancy Protection:**
```javascript
// Deploy malicious token và thử reentrancy attack
// Should fail with: "ReentrancyGuard: reentrant call"
```

---

## Troubleshooting

### Lỗi: "Already Verified"
- Contract đã được verify trước đó
- Kiểm tra tab Contract trên BscScan

### Lỗi: "Compilation Failed"
- Kiểm tra compiler version (phải là 0.8.20)
- Đảm bảo optimization settings giống khi compile
- Kiểm tra license type

### Lỗi: "Constructor Arguments Invalid"
- Sử dụng tool encode ABI: https://abi.hashex.org/
- Hoặc dùng hardhat verify (tự động)

---

## Resources

- **BscScan Testnet:** https://testnet.bscscan.com
- **Get Testnet BNB:** https://testnet.bnbchain.org/faucet-smart
- **Hardhat Verify Docs:** https://hardhat.org/hardhat-runner/plugins/nomicfoundation-hardhat-verify

---

## Summary Commands

```bash
# Compile
npm run compile

# Deploy
npm run deploy

# Verify all contracts
npx hardhat verify --network bscTestnet 0x8CC97c6aa0A0F7976cEE71D2313F446cfc18136d "Secured Test Token" "STK"
npx hardhat verify --network bscTestnet 0xBC6D78A9F5390722116A00E87E8053CAE20d5E6f
npx hardhat verify --network bscTestnet 0x8Bc9fcFea9f90FE14C30918B67fdd1227124BE07 0x8CC97c6aa0A0F7976cEE71D2313F446cfc18136d 0xBC6D78A9F5390722116A00E87E8053CAE20d5E6f
```

---

**Updated:** January 2026  
**Status:** Contracts Deployed | Verification Pending
