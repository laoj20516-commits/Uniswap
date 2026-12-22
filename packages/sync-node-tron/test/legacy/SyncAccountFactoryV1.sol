// Test-only copy of the v1 source frozen in build-tvm-frozen/tv_0.8.26-cancun-ir (the Nile SyncAccount v1 build).
// Only contract/library names and import paths are changed so it compiles next to the current contracts.
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {TRC1967Proxy} from "@openzeppelin/tron-contracts/proxy/TRC1967/TRC1967Proxy.sol";
import {Create2} from "@openzeppelin/tron-contracts/utils/Create2.sol";
import {SyncAccountV1 as SyncAccount} from "./SyncAccountV1.sol";

/**
 * @title SyncAccountFactory (TRON)
 * @notice 以 CREATE2（TIP-26，0x41 前缀）部署 {SyncAccount} 的 TRC1967 代理，并可在同一笔交易里执行首个批量调用。
 * @dev 账户地址由 (签名人配置, threshold, salt) 唯一决定，与谁提交无关；初始化数据进入 initcode，
 *      代理构造时即完成 initialize，不存在“已部署未初始化”的窗口。地址已存在时直接复用。
 *      账户实现由本工厂在构造时部署，`factory` 不可变，之后的升级由每个账户自己的签名人决定。
 */
contract SyncAccountFactoryV1 {
    address public immutable accountImplementation;

    mapping(address => bool) public isAccount;

    event AccountCreated(address indexed account, bytes32 indexed configHash, bytes32 indexed salt, address creator);

    error AccountAddressMismatch(address predicted, address deployed);

    constructor() {
        accountImplementation = address(new SyncAccount(address(this)));
    }

    function predictAccount(SyncAccount.SignerInit[] calldata signers, uint64 threshold, bytes32 salt)
        public
        view
        returns (address)
    {
        return _computeAddress(salt, keccak256(_initCode(signers, threshold)));
    }

    function configHash(SyncAccount.SignerInit[] calldata signers, uint64 threshold) public pure returns (bytes32) {
        return keccak256(abi.encode(signers, threshold));
    }

    function createAccount(SyncAccount.SignerInit[] calldata signers, uint64 threshold, bytes32 salt)
        external
        returns (address)
    {
        return _ensureAccount(signers, threshold, salt);
    }

    /// @notice 签名人 EOA 一笔交易完成：部署（如未部署）→ 批量调用 → 后置校验；任一失败整笔回滚。
    function createAndExecute(
        SyncAccount.SignerInit[] calldata signers,
        uint64 threshold,
        bytes32 salt,
        SyncAccount.Call[] calldata calls,
        SyncAccount.Check[] calldata checks
    ) external payable returns (address account, bytes[] memory results) {
        account = _ensureAccount(signers, threshold, salt);
        results = SyncAccount(payable(account)).executeFromFactory{value: msg.value}(msg.sender, calls, checks);
    }

    /// @notice 中继提交：签名针对预测地址的 TIP-712 域，账户可在首次执行前就被签名授权（反事实地址）。
    function createAndExecuteWithSignatures(
        SyncAccount.SignerInit[] calldata signers,
        uint64 threshold,
        bytes32 salt,
        SyncAccount.Call[] calldata calls,
        SyncAccount.Check[] calldata checks,
        uint256 nonce,
        uint256 deadline,
        SyncAccount.Signature[] calldata signatures
    ) external returns (address account, bytes[] memory results) {
        account = _ensureAccount(signers, threshold, salt);
        results = SyncAccount(payable(account)).executeWithSignatures(calls, checks, nonce, deadline, signatures);
    }

    function _ensureAccount(SyncAccount.SignerInit[] calldata signers, uint64 threshold, bytes32 salt)
        private
        returns (address account)
    {
        bytes memory initCode = _initCode(signers, threshold);
        address predicted = _computeAddress(salt, keccak256(initCode));
        if (predicted.code.length > 0) return predicted;
        account = Create2.deploy(0, salt, initCode);
        if (account != predicted) revert AccountAddressMismatch(predicted, account);
        isAccount[account] = true;
        emit AccountCreated(account, configHash(signers, threshold), salt, msg.sender);
    }

    function _initCode(SyncAccount.SignerInit[] calldata signers, uint64 threshold)
        private
        view
        returns (bytes memory)
    {
        bytes memory initData = abi.encodeCall(SyncAccount.initialize, (signers, threshold));
        return bytes.concat(type(TRC1967Proxy).creationCode, abi.encode(accountImplementation, initData));
    }

    /// @dev TVM CREATE2（0x41）。仅 EVM 测试替身可覆盖为 0xff；生产部署不得覆盖。
    function _computeAddress(bytes32 salt, bytes32 initCodeHash) internal view virtual returns (address) {
        return Create2.computeAddress(salt, initCodeHash);
    }
}

/// @dev EVM CREATE2 (0xff) stand-in, as EvmCreate2SyncAccountFactory does for the current factory.
contract EvmCreate2SyncAccountFactoryV1 is SyncAccountFactoryV1 {
    function _computeAddress(bytes32 salt, bytes32 initCodeHash) internal view override returns (address) {
        return address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0xff), address(this), salt, initCodeHash)))));
    }
}
