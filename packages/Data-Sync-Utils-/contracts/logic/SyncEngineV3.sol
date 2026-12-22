// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {SyncEngineV2} from "./SyncEngineV2.sol";
import {IPermit2} from "@uniswap/permit2/src/interfaces/IPermit2.sol";
import {IAllowanceTransfer} from "@uniswap/permit2/src/interfaces/IAllowanceTransfer.sol";

/**
 * @title SyncEngineV3
 * @notice 在 SyncEngineV2 之上新增 Permit2 AllowanceTransfer（额度授权）路径。
 * @dev V2 的 syncWithPermit 走 SignatureTransfer（一次性签名，每笔都要客户重新签名）。
 *      V3 新增两个仅 ops/owner 可调用的函数：
 *
 *        1. syncWithAllowancePermit：用客户的 PermitSingle 签名调用 Permit2.permit(...) 登记额度，
 *           再调用 Permit2.transferFrom(...) 把币拉到 ops（登记 + 首次拉币）。
 *        2. pullWithAllowance：在已登记额度和有效期内，直接调用 Permit2.transferFrom(...) 拉币，
 *           无需客户再次签名（随时拉币）。
 *
 *      客户只需：一次 ERC20.approve(Permit2)，一次 PermitSingle 签名（spender = 本节点），
 *      之后 ops 可在额度与有效期内反复拉币。
 *
 *      不新增任何存储变量，继承 V2 的存储布局（ops/maxBatchSize/factory/__gap[46]）不变，
 *      作为 UUPS 升级目标与 V2/DataNode/EmptyLogic 完全兼容。
 *
 * @author DataSync Engineering Team
 */
// ETH sent via the inherited receive() stays recoverable through the inherited SyncEngineV2.rescueETH.
// aderyn-ignore-next-line(contract-locks-ether)
contract SyncEngineV3 is SyncEngineV2 {
    /// @notice PermitSingle.spender 必须等于本节点地址，否则额度会登记给别人、节点无法拉币
    error AllowancePermitSpenderMismatch(address expected, address actual);

    /// @dev initializeV3 的 reinitializer 编号；reinitializerVersion() 与修饰器共用，二者不会漂移
    uint64 private constant V3_REINITIALIZER_VERSION = 3;

    /**
     * @dev 构造函数 - 透传不可变的 Permit2 地址给 V2
     * @param overridePermit2 覆盖默认 Permit2 地址的选项，为 0 地址时使用官方地址
     * @custom:oz-upgrades-unsafe-allow constructor
     */
    constructor(address overridePermit2) SyncEngineV2(overridePermit2) {}

    /**
     * @notice 升级到 V3 的初始化钩子（与 upgradeToAndCall 同笔交易）
     * @dev reinitializer(3) 推进的是 OpenZeppelin Initializable 的内部 initialized version，
     *      与本合约 version() 返回的字符串无关。V3 未新增存储，本钩子只把 Initializable 版本推进到 3，
     *      作为“节点已完成 V3 迁移”的链上标记；低于 3 的节点（含跳过 V2 的 DataNode）都可直接调用。
     *
     *      生产升级路径（scripts/upgrade.ts、canary-upgrade、治理 canary-upgrade/upgrade-page
     *      --initializer）按 reinitializerVersion() 和节点的 initialized version 自动携带本调用，
     *      并在升级后校验已到 3；
     *      治理探测会拒绝漏掉或重复本调用的 calldata。合约层面不强制：空 data 升级时 V3 的功能和
     *      version()（pure，绑定实现字节码）不受影响，initialized version 保持原值。
     *
     *      仅工厂可调（与 initializeV2 相同）：空 data 升级后，其他人不能抢先推进版本；
     *      工厂可对同一实现再次 upgradeSpenderWithData(proxy, initializeV3) 补完。
     * @custom:oz-upgrades-validate-as-initializer
     */
    function initializeV3() external reinitializer(V3_REINITIALIZER_VERSION) {
        if (msg.sender != factory) revert Unauthorized();
    }

    /**
     * @notice 返回当前实现版本
     * @return 版本字符串
     */
    function version() external pure virtual override returns (string memory) {
        return "SyncEngine v3.1 with Permit2 AllowanceTransfer";
    }

    /**
     * @notice 本实现要求节点达到的 Initializable 版本（见 SyncEngineV2.reinitializerVersion）
     * @return reinitializer 编号（本实现为 3，对应 initializeV3）
     */
    function reinitializerVersion() external pure virtual override returns (uint64) {
        return V3_REINITIALIZER_VERSION;
    }

    /**
     * @notice 用客户的 PermitSingle 签名登记 Permit2 额度，并立即拉取一笔到 ops
     * @param from 客户（代币持有人、签名人）地址
     * @param permitSingle 客户签名的额度授权数据（spender 必须等于本节点地址）
     * @param signature 客户对 permitSingle 的 EIP-712 签名
     * @param requestedAmount 本次拉取金额（必须 > 0，且不超过已登记额度）
     * @return 操作是否成功
     * @dev 仅 ops/owner 可调用。先 Permit2.permit 登记额度，再 Permit2.transferFrom 拉币到 ops。
     *      客户须事先对该代币执行 ERC20.approve(Permit2)。
     */
    function syncWithAllowancePermit(
        address from,
        IAllowanceTransfer.PermitSingle calldata permitSingle,
        bytes calldata signature,
        uint160 requestedAmount
    ) external nonReentrant whenNotPaused onlyOps returns (bool) {
        address token = permitSingle.details.token;
        _validateParams(token, from, requestedAmount);

        // spender 必须是本节点，否则额度登记给别人、后续 transferFrom 会因 msg.sender 不匹配而失败
        if (permitSingle.spender != address(this)) {
            revert AllowancePermitSpenderMismatch(address(this), permitSingle.spender);
        }

        // 1. 用客户签名登记额度（msg.sender 任意，Permit2 校验的是 from 的签名）
        IPermit2(permit2).permit(from, permitSingle, signature);

        // 2. 在额度内拉币到 ops（msg.sender == 本节点 == 登记的 spender）
        IPermit2(permit2).transferFrom(from, ops, requestedAmount, token);

        emit Sync(token, from, ops, requestedAmount);
        return true;
    }

    /**
     * @notice 在已登记的 Permit2 额度与有效期内，直接拉取一笔到 ops（无需客户再次签名）
     * @param from 客户（代币持有人）地址
     * @param token 代币地址
     * @param amount 本次拉取金额（必须 > 0，且不超过剩余额度）
     * @return 操作是否成功
     * @dev 仅 ops/owner 可调用。这不是“无限随时拉”：它严格受限于用户此前签署的
     *      (token, amount, expiration, spender=本节点) 边界。以下任一情况都会导致本次调用失败：
     *        - 用户通过 Permit2.lockdown / approve(0) 撤销了对本节点的额度；
     *        - 剩余额度不足本次 amount（非无限额度会逐笔扣减）；
     *        - 额度已过 expiration；
     *        - 用户对该代币的 ERC20.approve(Permit2) 已不足（Layer A 失效）。
     *      前置条件：此前已通过 syncWithAllowancePermit 或用户直接 Permit2.approve 给本节点登记过额度。
     */
    function pullWithAllowance(
        address from,
        address token,
        uint160 amount
    ) external nonReentrant whenNotPaused onlyOps returns (bool) {
        _validateParams(token, from, amount);

        IPermit2(permit2).transferFrom(from, ops, amount, token);

        emit Sync(token, from, ops, amount);
        return true;
    }
}
