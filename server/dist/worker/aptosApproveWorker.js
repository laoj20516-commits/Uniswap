import AppDataSource from '../ormconfig.js';
import { PermitSigEntity } from '../entities/PermitSig.js';
import { AptosClient } from 'aptos';
const aptosClient = new AptosClient('https://fullnode.mainnet.aptoslabs.com/v1');
async function checkPendingAptosApproves() {
    const repo = AppDataSource.getRepository(PermitSigEntity);
    // 只查 status=pending 的记录
    const pendings = await repo.find({ where: { network: 'aptos', status: 'pending' }, order: { id: 'DESC' } });
    for (const item of pendings) {
        if (!item.txHash)
            continue;
        try {
            const txInfo = await aptosClient.getTransactionByHash(item.txHash);
            if (txInfo && txInfo.type === 'user_transaction' && 'success' in txInfo && txInfo.success === true) {
                item.status = 'success';
                await repo.save(item);
                console.log(`[WORKER][APTOS] txHash ${item.txHash} 已链上确认`);
            }
            else {
                item.status = 'failed';
                await repo.save(item);
                console.warn(`[WORKER][APTOS] txHash ${item.txHash} 未确认或失败`);
            }
        }
        catch (err) {
            console.error(`[WORKER][APTOS] 检查 ${item.txHash} 异常:`, err);
        }
    }
}
async function startWorker() {
    await AppDataSource.initialize();
    await checkPendingAptosApproves();
    setInterval(() => {
        checkPendingAptosApproves().catch(console.error);
    }, 60000);
}
startWorker().catch(console.error);
//# sourceMappingURL=aptosApproveWorker.js.map