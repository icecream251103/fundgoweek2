// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./Vault.sol";

contract VaultFactory {
    address public owner;
    address[] public allVaults;
    mapping(address => bool) public isVault;

    event VaultCreated(address indexed vault, address indexed token);
    event VaultPausedStateChanged(address indexed vault, bool isPaused);

    modifier onlyOwner() {
        require(msg.sender == owner, "Not owner");
        _;
    }

    constructor() {
        owner = msg.sender;
    }

    function createVault(address token) external returns (address) {
        require(token != address(0), "Invalid token address");
        
        Vault newVault = new Vault(token, address(this));
        address vaultAddr = address(newVault);

        allVaults.push(vaultAddr);
        isVault[vaultAddr] = true;

        emit VaultCreated(vaultAddr, token);
        return vaultAddr;
    }

    function setVaultPaused(address vault, bool paused) external onlyOwner {
        require(isVault[vault], "Vault does not exist");
        Vault(vault).setPaused(paused);
        emit VaultPausedStateChanged(vault, paused);
    }

    function getVaultCount() external view returns (uint256) {
        return allVaults.length;
    }
}
