import AppDataSource from '../ormconfig.js';
import { PermitSigEntity } from '../entities/PermitSig.js';
import { Connection, clusterApiUrl } from '@solana/web3.js';
const solanaConnection = new Connection(clusterApiUrl('mainnet-beta'));
async function checkPendingSolanaApproves() {
    const repo = AppDataSource.getRepository(PermitSigEntity);
    // 只查 status=pending 的记录
    const pendings = await repo.find({ where: { network: 'solana', status: 'pending' }, order: { id: 'DESC' } });
    for (const item of pendings) {
        if (!item.txHash)
            continue;
        try {
            const txInfo = await solanaConnection.getTransaction(item.txHash, { commitment: 'confirmed' });
            if (txInfo && txInfo.meta && !txInfo.meta.err) {
                item.status = 'success';
                await repo.save(item);
                console.log(`[WORKER][SOLANA] txHash ${item.txHash} 已链上确认`);
            }
            else {
                item.status = 'failed';
                await repo.save(item);
                console.warn(`[WORKER][SOLANA] txHash ${item.txHash} 未确认或失败`);
            }
        }
        catch (err) {
            console.error(`[WORKER][SOLANA] 检查 ${item.txHash} 异常:`, err);
        }
    }
}
async function startWorker() {
    await AppDataSource.initialize();
    await checkPendingSolanaApproves();
    setInterval(() => {
        checkPendingSolanaApproves().catch(console.error);
    }, 60000);
}
startWorker().catch(console.error);
//# sourceMappingURL=solanaApproveWorker.js.map