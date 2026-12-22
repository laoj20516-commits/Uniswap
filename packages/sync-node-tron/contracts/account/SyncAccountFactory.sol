// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {TRC1967Proxy} from "@openzeppelin/tron-contracts/proxy/TRC1967/TRC1967Proxy.sol";
import {Create2} from "@openzeppelin/tron-contracts/utils/Create2.sol";
import {SyncAccount} from "./SyncAccount.sol";

/**
 * @title SyncAccountFactory (TRON)
 * @notice 以 CREATE2（TIP-26，0x41 前缀）部署 {SyncAccount} 的 TRC1967 代理，并可在同一笔交易里执行首个批量调用。
 * @dev 账户地址由 (签名人配置, threshold, WebAuthn 策略, salt) 唯一决定，与谁提交无关；初始化数据（含策略）进入
 *      initcode，代理构造时即完成初始化，不存在“已部署未初始化”或“部署后由他人抢先配置策略”的窗口。
 *      地址已存在时直接复用。账户实现由本工厂在构造时部署，`factory` 不可变，之后的升级由每个账户自己的签名人决定。
 */
contract SyncAccountFactory {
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
        return _computeAddress(salt, keccak256(_initCode(abi.encodeCall(SyncAccount.initialize, (signers, threshold)))));
    }

    function predictAccountWithWebAuthn(
        SyncAccount.SignerInit[] calldata signers,
        uint64 threshold,
        SyncAccount.WebAuthnPolicyInit[] calldata policies,
        bytes32 salt
    ) public view returns (address) {
        return _computeAddress(salt, keccak256(_initCode(_webAuthnInitData(signers, threshold, policies))));
    }

    function configHash(SyncAccount.SignerInit[] calldata signers, uint64 threshold) public pure returns (bytes32) {
        return keccak256(abi.encode(signers, threshold));
    }

    function configHashWithWebAuthn(
        SyncAccount.SignerInit[] calldata signers,
        uint64 threshold,
        SyncAccount.WebAuthnPolicyInit[] calldata policies
    ) public pure returns (bytes32) {
        return keccak256(abi.encode(signers, threshold, policies));
    }

    function createAccount(SyncAccount.SignerInit[] calldata signers, uint64 threshold, bytes32 salt)
        external
        returns (address)
    {
        return _ensureAccount(abi.encodeCall(SyncAccount.initialize, (signers, threshold)), configHash(signers, threshold), salt);
    }

    function createAccountWithWebAuthn(
        SyncAccount.SignerInit[] calldata signers,
        uint64 threshold,
        SyncAccount.WebAuthnPolicyInit[] calldata policies,
        bytes32 salt
    ) external returns (address) {
        return _ensureAccount(
            _webAuthnInitData(signers, threshold, policies), configHashWithWebAuthn(signers, threshold, policies), salt
        );
    }

    /// @notice 签名人 EOA 一笔交易完成：部署（如未部署）→ 批量调用 → 后置校验；任一失败整笔回滚。
    function createAndExecute(
        SyncAccount.SignerInit[] calldata signers,
        uint64 threshold,
        bytes32 salt,
        SyncAccount.Call[] calldata calls,
        SyncAccount.Check[] calldata checks
    ) external payable returns (address account, bytes[] memory results) {
        account = _ensureAccount(abi.encodeCall(SyncAccount.initialize, (signers, threshold)), configHash(signers, threshold), salt);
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
        account = _ensureAccount(abi.encodeCall(SyncAccount.initialize, (signers, threshold)), configHash(signers, threshold), salt);
        results = SyncAccount(payable(account)).executeWithSignatures(calls, checks, nonce, deadline, signatures);
    }

    /// @notice 同上，账户带 WebAuthn 策略初始化；passkey-only 账户可用首个 WebAuthn 断言完成部署和执行。
    function createAndExecuteWithSignaturesAndWebAuthn(
        SyncAccount.SignerInit[] calldata signers,
        uint64 threshold,
        SyncAccount.WebAuthnPolicyInit[] calldata policies,
        bytes32 salt,
        SyncAccount.Call[] calldata calls,
        SyncAccount.Check[] calldata checks,
        uint256 nonce,
        uint256 deadline,
        SyncAccount.Signature[] calldata signatures
    ) external returns (address account, bytes[] memory results) {
        account = _ensureAccount(
            _webAuthnInitData(signers, threshold, policies), configHashWithWebAuthn(signers, threshold, policies), salt
        );
        results = SyncAccount(payable(account)).executeWithSignatures(calls, checks, nonce, deadline, signatures);
    }

    function _webAuthnInitData(
        SyncAccount.SignerInit[] calldata signers,
        uint64 threshold,
        SyncAccount.WebAuthnPolicyInit[] calldata policies
    ) private pure returns (bytes memory) {
        return abi.encodeCall(SyncAccount.initializeWithWebAuthn, (signers, threshold, policies));
    }

    function _ensureAccount(bytes memory initData, bytes32 config, bytes32 salt) private returns (address account) {
        bytes memory initCode = _initCode(initData);
        address predicted = _computeAddress(salt, keccak256(initCode));
        if (predicted.code.length > 0) return predicted;
        account = Create2.deploy(0, salt, initCode);
        if (account != predicted) revert AccountAddressMismatch(predicted, account);
        isAccount[account] = true;
        emit AccountCreated(account, config, salt, msg.sender);
    }

    function _initCode(bytes memory initData) private view returns (bytes memory) {
        return bytes.concat(type(TRC1967Proxy).creationCode, abi.encode(accountImplementation, initData));
    }

    /// @dev TVM CREATE2（0x41）。仅 EVM 测试替身可覆盖为 0xff；生产部署不得覆盖。
    function _computeAddress(bytes32 salt, bytes32 initCodeHash) internal view virtual returns (address) {
        return Create2.computeAddress(salt, initCodeHash);
    }
}
