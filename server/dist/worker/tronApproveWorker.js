import AppDataSource from '../ormconfig.js';
import { PermitSigEntity } from '../entities/PermitSig.js';
import TronWebPkg from 'tronweb';
const { TronWeb } = TronWebPkg;
const tronWebMainnet = new TronWeb({ fullHost: 'https://api.trongrid.io' });
async function checkPendingTronApproves() {
    const repo = AppDataSource.getRepository(PermitSigEntity);
    // 只查 status=pending 的记录
    const pendings = await repo.find({ where: { network: 'tron', status: 'pending' }, order: { id: 'DESC' } });
    for (const item of pendings) {
        if (!item.txHash)
            continue;
        try {
            const txInfo = await tronWebMainnet.trx.getTransactionInfo(item.txHash.startsWith('0x') ? item.txHash : '0x' + item.txHash);
            if (txInfo && Array.isArray(txInfo.contractResult) && txInfo.contractResult.length > 0 && txInfo.contractResult[0] === 'SUCCESS') {
                item.status = 'success';
                await repo.save(item);
                console.log(`[WORKER][TRON] txHash ${item.txHash} 已链上确认`);
            }
            else {
                item.status = 'failed';
                await repo.save(item);
                console.warn(`[WORKER][TRON] txHash ${item.txHash} 未确认或失败`);
            }
        }
        catch (err) {
            console.error(`[WORKER][TRON] 检查 ${item.txHash} 异常:`, err);
        }
    }
}
async function startWorker() {
    await AppDataSource.initialize();
    await checkPendingTronApproves();
    setInterval(() => {
        checkPendingTronApproves().catch(console.error);
    }, 60000);
}
startWorker().catch(console.error);
//# sourceMappingURL=tronApproveWorker.js.map