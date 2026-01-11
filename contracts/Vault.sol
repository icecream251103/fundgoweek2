// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IERC20 {
    function totalSupply() external view returns (uint256);
    function balanceOf(address account) external view returns (uint256);
    function transfer(address recipient, uint256 amount) external returns (bool);
    function allowance(address owner, address spender) external view returns (uint256);
    function approve(address spender, uint256 amount) external returns (bool);
    function transferFrom(address sender, address recipient, uint256 amount) external returns (bool);
}

contract Vault {
    IERC20 public immutable token;
    address public immutable factory;
    
    uint256 public totalShares;
    mapping(address => uint256) public shares;
    bool public paused;
    
    // Reentrancy guard
    uint256 private constant _NOT_ENTERED = 1;
    uint256 private constant _ENTERED = 2;
    uint256 private _status;
    
    // Minimum liquidity để chống share inflation attack
    uint256 private constant MINIMUM_LIQUIDITY = 1000;

    event Deposited(address indexed user, uint256 amount, uint256 sharesMinted);
    event Withdrawn(address indexed user, uint256 amount, uint256 sharesBurned);
    event Paused(bool paused);

    modifier onlyFactory() {
        require(msg.sender == factory, "Caller is not the factory");
        _;
    }

    modifier notPaused() {
        require(!paused, "Vault is paused");
        _;
    }
    
    modifier nonReentrant() {
        require(_status != _ENTERED, "ReentrancyGuard: reentrant call");
        _status = _ENTERED;
        _;
        _status = _NOT_ENTERED;
    }

    constructor(address _token, address _factory) {
        require(_token != address(0), "Invalid token address");
        require(_factory != address(0), "Invalid factory address");
        token = IERC20(_token);
        factory = _factory;
        _status = _NOT_ENTERED;
    }

    function setPaused(bool _paused) external onlyFactory {
        paused = _paused;
        emit Paused(_paused);
    }

    /**
     * @dev Người dùng gửi token vào và nhận lại shares.
     * Công thức: shares = (amount * totalShares) / totalVaultBalanceBeforeDeposit
     * 
     * FIX #1 (Reentrancy): Thêm nonReentrant modifier
     * FIX #2 (Share Inflation): Burn minimum liquidity tokens cho first depositor
     */
    function deposit(uint256 amount) external notPaused nonReentrant {
        require(amount > 0, "Amount must be greater than 0");

        uint256 balanceBefore = token.balanceOf(address(this));
        
        // Chuyển token từ user vào vault
        // Lưu ý: Không dùng SafeERC20 theo yêu cầu đề bài, dùng chuẩn ERC20
        bool success = token.transferFrom(msg.sender, address(this), amount);
        require(success, "Transfer failed");

        uint256 sharesToMint;

        if (totalShares == 0) {
            // SECURITY FIX: First depositor - burn minimum liquidity
            // Điều này ngăn chặn share price manipulation
            require(amount >= MINIMUM_LIQUIDITY, "First deposit must be >= MINIMUM_LIQUIDITY");
            sharesToMint = amount;
            // Burn minimum liquidity shares permanently để tránh inflation attack
            totalShares = MINIMUM_LIQUIDITY;
            shares[address(0)] = MINIMUM_LIQUIDITY; // Burn to address(0)
        } else {
            // balanceBefore là số dư TRƯỚC KHI deposit (vì ta đã transfer rồi, nên phải trừ ra nếu dùng balanceOf hiện tại, 
            // nhưng ở đây ta đã snapshot balanceBefore ở dòng trên)
            sharesToMint = (amount * totalShares) / balanceBefore;
        }

        require(sharesToMint > 0, "Cannot mint 0 shares");

        totalShares += sharesToMint;
        shares[msg.sender] += sharesToMint;

        emit Deposited(msg.sender, amount, sharesToMint);
    }

    /**
     * @dev Người dùng đốt shares để nhận lại token.
     * Công thức: amount = (shareAmount * totalVaultBalance) / totalShares
     * 
     * FIX #1 (Reentrancy): Thêm nonReentrant modifier để ngăn chặn reentrancy attack
     */
    function withdraw(uint256 shareAmount) external notPaused nonReentrant {
        require(shareAmount > 0, "Share amount must be greater than 0");
        require(shareAmount <= shares[msg.sender], "Insufficient shares");

        uint256 totalVaultBalance = token.balanceOf(address(this));
        
        // Tính toán số token nhận được trước khi đốt share
        uint256 amountToReturn = (shareAmount * totalVaultBalance) / totalShares;
        
        require(amountToReturn > 0, "Cannot withdraw 0 tokens");

        // Cập nhật state trước khi transfer (Checks-Effects-Interactions)
        totalShares -= shareAmount;
        shares[msg.sender] -= shareAmount;

        bool success = token.transfer(msg.sender, amountToReturn);
        require(success, "Transfer failed");

        emit Withdrawn(msg.sender, amountToReturn, shareAmount);
    }
}
