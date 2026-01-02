# Blockchain Intern Assignment – Week 2: Multi-Vault Architecture

Dự án này triển khai hệ thống Vault quản lý tài sản dựa trên cơ chế cổ phần (Share-based Accounting), thay vì theo dõi số dư trực tiếp.

## 1. Sơ đồ kiến trúc tổng thể (High-level Architecture)

Hệ thống được thiết kế theo mô hình Factory-Vault, tách biệt quyền quản lý và logic lưu trữ tài sản.

*   **VaultFactory (Nhà máy & Quản trị)**:
    *   **Vai trò**: Là điểm khởi tạo duy nhất cho các Vault mới.
    *   **Quan hệ**:
        *   Lưu trữ danh sách tất cả các Vault đã được tạo (`allVaults`).
        *   Đóng vai trò là **Admin** duy nhất có quyền Pause/Unpause các Vault (thông qua hàm `setVaultPaused`).
        *   Không nắm giữ tài sản của người dùng.

*   **Vault (Két tiền & Kế toán)**:
    *   **Vai trò**: Nắm giữ ERC20 token và quản lý logic chia sẻ lợi nhuận.
    *   **Quan hệ**:
        *   Mỗi Vault gắn liền với một loại Token ERC20 cụ thể (`token`).
        *   Người dùng tương tác trực tiếp với Vault để `deposit` (gửi tiền) và `withdraw` (rút tiền).
        *   Chỉ nhận lệnh Pause từ địa chỉ `factory`.

**Luồng hoạt động**:
User -> (Deposit Token) -> Vault -> (Mint Shares) -> User
User -> (Burn Shares) -> Vault -> (Return Token) -> User
Admin -> (Pause Command) -> VaultFactory -> (Set Pause) -> Vault

## 2. Cơ chế hạch toán dựa trên Shares (Share-based Accounting)

### Tại sao không lưu số dư Token theo từng User?
Trong các hệ thống DeFi sinh lời (Yield Bearing), tổng tài sản trong Vault thường xuyên thay đổi (do lãi suất, phí giao dịch, hoặc donation) mà không có tương tác trực tiếp từ người dùng.
*   Nếu lưu số dư Token: Khi Vault sinh lời, ta phải cập nhật số dư cho **tất cả** người dùng. Điều này tốn rất nhiều Gas (O(n)) và không khả thi trên Blockchain.
*   **Giải pháp Shares**: Ta chỉ cần cập nhật tổng tài sản của Vault. Giá trị của mỗi Share sẽ tự động tăng lên tương ứng. Chi phí tính toán luôn là O(1).

### Shares đại diện cho quyền sở hữu như thế nào?
Shares đại diện cho tỷ lệ phần trăm sở hữu của người dùng đối với tổng tài sản trong Vault.

`Tỷ lệ sở hữu = Shares của User / Tổng Shares`

`Tài sản của User = Tỷ lệ sở hữu * Tổng tài sản trong Vault`

## 3. Ví dụ tính toán (Math Examples)

Giả sử Vault bắt đầu rỗng (0 Token, 0 Shares).

### Kịch bản 1: Người dùng đầu tiên (Alice) Deposit
*   **Hành động**: Alice gửi **100 Token**.
*   **Trạng thái**: `totalShares = 0`.
*   **Tính toán**: Vì là người đầu tiên, tỷ lệ là 1:1.
    *   `Shares Minted = 100`.
*   **Kết quả**:
    *   Vault: 100 Token, 100 Shares.
    *   Alice: 100 Shares.
    *   Giá trị 1 Share = 1 Token.

### Kịch bản 2: Vault sinh lời (Yield)
*   **Hành động**: Vault nhận được lợi nhuận **100 Token** (từ farming hoặc donation).
*   **Kết quả**:
    *   Vault: 200 Token, 100 Shares.
    *   Giá trị 1 Share = 200 / 100 = **2 Token**.

### Kịch bản 3: Người dùng thứ hai (Bob) Deposit
*   **Hành động**: Bob gửi **200 Token**.
*   **Trạng thái**: `totalShares = 100`, `Balance (trước deposit) = 200`.
*   **Tính toán**:
    `Shares = (Amount * TotalShares) / BalanceBefore`
    `Shares = (200 * 100) / 200 = 100 Shares`
*   **Kết quả**:
    *   Vault: 400 Token (200 cũ + 200 mới), 200 Shares (100 cũ + 100 mới).
    *   Bob: 100 Shares.
    *   Giá trị 1 Share vẫn là 2 Token (400 / 200). Bob không bị thiệt, Alice không bị pha loãng giá trị.

### Kịch bản 4: Alice Withdraw
*   **Hành động**: Alice rút **50 Shares**.
*   **Trạng thái**: `totalShares = 200`, `Balance = 400`.
*   **Tính toán**:
    `Amount = (Shares * Balance) / TotalShares`
    `Amount = (50 * 400) / 200 = 100 Token`
*   **Kết quả**:
    *   Alice nhận về 100 Token (lãi gấp đôi vốn gốc vì giá trị Share tăng gấp đôi).
    *   Vault còn: 300 Token, 150 Shares.

## 4. Hướng dẫn chạy Test

### Cài đặt Dependencies
Yêu cầu Node.js đã được cài đặt.
```bash
npm install
```

### Chạy toàn bộ Test
Bộ test bao gồm các kịch bản: Happy path, Math correctness, Rounding edge cases, Access Control.
```bash
npx hardhat test
```
*Kết quả mong đợi: 12 passing.*

## 5. Hướng dẫn Deploy

### Cấu hình môi trường
Tạo file `.env` từ file mẫu và điền Private Key của bạn (bắt buộc cho mạng Testnet).
```bash
cp .env.example .env
# Điền PRIVATE_KEY và BSCSCAN_API_KEY vào file .env
```

### Deploy trên môi trường Local (Hardhat Network)
```bash
npx hardhat run scripts/deploy.ts --network hardhat
```
Hoặc chạy node local riêng:
```bash
npx hardhat node
npx hardhat run scripts/deploy.ts --network localhost
```

### Deploy lên BSC Testnet
Đảm bảo ví của bạn có đủ tBNB làm phí gas.
```bash
npx hardhat run scripts/deploy.ts --network bscTestnet
```
Sau khi chạy xong, terminal sẽ xuất ra địa chỉ của: Token, VaultFactory, và Vault.

## 6. Giới hạn và Giả định (Known Limitations & Assumptions)

1.  **Lỗi làm tròn (Rounding Errors)**:
    *   Do Solidity sử dụng số nguyên, phép chia sẽ luôn làm tròn xuống (floor).
    *   **Giả định**: Người dùng chấp nhận mất một lượng nhỏ (wei) do làm tròn. Hệ thống được thiết kế để làm tròn có lợi cho Vault (giữ lại số dư lẻ) để đảm bảo tính thanh khoản, tránh việc rút quá số dư thực tế.

2.  **Tấn công lạm phát (Inflation Attack / First Depositor Issue)**:
    *   Vấn đề: Kẻ tấn công có thể gửi 1 wei token vào Vault rỗng, sau đó gửi trực tiếp (donate) một lượng lớn token vào Vault để đẩy giá 1 Share lên cực cao, khiến người đến sau deposit nhưng nhận được 0 share do làm tròn.
    *   **Xử lý hiện tại**: Contract có `require(sharesToMint > 0)` để ngăn chặn người dùng mất tiền oan.
    *   **Giới hạn**: Chưa triển khai cơ chế "Dead Shares" (gửi 1000 share đầu tiên vào địa chỉ 0) như chuẩn ERC4626 để triệt tiêu hoàn toàn khả năng thao túng giá share ban đầu, vì yêu cầu bài tập là giữ kiến trúc đơn giản và không dùng thư viện có sẵn.

3.  **Token hỗ trợ**:
    *   Hệ thống giả định Token tuân thủ chuẩn ERC20 tiêu chuẩn (18 decimals).
    *   Chưa xử lý các loại Token đặc biệt như Fee-on-transfer tokens hoặc Rebase tokens.
