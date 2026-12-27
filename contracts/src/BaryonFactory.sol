// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {BaryonVault} from "./BaryonVault.sol";

/// @title BaryonFactory
/// @notice Opens one personal BaryonVault (a minimal clone) per call. The admin can only change
///         the terms offered to vaults opened later: the default executor, treasury and fee.
///         It has no power over vaults that already exist.
contract BaryonFactory {
    address public immutable implementation;

    address public admin;
    address public pendingAdmin;
    address public treasury;
    address public defaultExecutor;
    uint16 public feeBps;

    mapping(address owner => address[]) private vaultsOf;
    address[] public allVaults;

    event VaultOpened(address indexed owner, address indexed vault, uint256 index);
    event TermsSet(address treasury, address defaultExecutor, uint16 feeBps);
    event AdminTransferStarted(address indexed from, address indexed to);
    event AdminTransferred(address indexed from, address indexed to);

    error NotAdmin();
    error BadTerms();
    error CloneFailed();

    constructor(
        address usd,
        address router,
        address v3Factory,
        address admin_,
        address treasury_,
        address executor_,
        uint16 feeBps_
    ) {
        implementation = address(new BaryonVault(usd, router, v3Factory));
        admin = admin_;
        _setTerms(treasury_, executor_, feeBps_);
    }

    /// @notice Open a vault for msg.sender. `agentsOn` sets the default executor right away.
    function openVault(
        BaryonVault.Limits calldata limits,
        address[] calldata tokens,
        uint24[] calldata poolFees,
        bool agentsOn
    ) external returns (address vault) {
        uint256 index = vaultsOf[msg.sender].length;
        vault = _clone(implementation, _salt(msg.sender, index));
        BaryonVault(vault).initialize(
            msg.sender, agentsOn ? defaultExecutor : address(0), treasury, feeBps, limits, tokens, poolFees
        );
        vaultsOf[msg.sender].push(vault);
        allVaults.push(vault);
        emit VaultOpened(msg.sender, vault, index);
    }

    function vaults(address owner) external view returns (address[] memory) {
        return vaultsOf[owner];
    }

    function vaultCount() external view returns (uint256) {
        return allVaults.length;
    }

    function predictVault(address owner, uint256 index) external view returns (address) {
        return _predict(implementation, _salt(owner, index), address(this));
    }

    // ------------------------------------------------------------------ admin (future vaults only)

    function setTerms(address treasury_, address executor_, uint16 feeBps_) external {
        if (msg.sender != admin) revert NotAdmin();
        _setTerms(treasury_, executor_, feeBps_);
    }

    function transferAdmin(address to) external {
        if (msg.sender != admin) revert NotAdmin();
        pendingAdmin = to;
        emit AdminTransferStarted(admin, to);
    }

    function acceptAdmin() external {
        if (msg.sender != pendingAdmin) revert NotAdmin();
        emit AdminTransferred(admin, msg.sender);
        admin = msg.sender;
        pendingAdmin = address(0);
    }

    // ------------------------------------------------------------------ internals

    function _setTerms(address treasury_, address executor_, uint16 feeBps_) internal {
        if (treasury_ == address(0) || feeBps_ > 50) revert BadTerms();
        treasury = treasury_;
        defaultExecutor = executor_;
        feeBps = feeBps_;
        emit TermsSet(treasury_, executor_, feeBps_);
    }

    function _salt(address owner, uint256 index) internal pure returns (bytes32) {
        return keccak256(abi.encode(owner, index));
    }

    /// @dev EIP-1167 minimal proxy via CREATE2 (same layout as OpenZeppelin Clones v5).
    function _clone(address impl, bytes32 salt) internal returns (address instance) {
        assembly {
            mstore(0x00, or(shr(0xe8, shl(0x60, impl)), 0x3d602d80600a3d3981f3363d3d373d3d3d363d73000000))
            mstore(0x20, or(shl(0x78, impl), 0x5af43d82803e903d91602b57fd5bf3))
            instance := create2(0, 0x09, 0x37, salt)
        }
        if (instance == address(0)) revert CloneFailed();
    }

    function _predict(address impl, bytes32 salt, address deployer) internal pure returns (address predicted) {
        assembly {
            let ptr := mload(0x40)
            mstore(add(ptr, 0x38), deployer)
            mstore(add(ptr, 0x24), 0x5af43d82803e903d91602b57fd5bf3ff)
            mstore(add(ptr, 0x14), impl)
            mstore(ptr, 0x3d602d80600a3d3981f3363d3d373d3d3d363d73)
            mstore(add(ptr, 0x58), salt)
            mstore(add(ptr, 0x78), keccak256(add(ptr, 0x0c), 0x37))
            predicted := and(keccak256(add(ptr, 0x43), 0x55), 0xffffffffffffffffffffffffffffffffffffffff)
        }
    }
}
