import AppDataSource from '../src/ormconfig.js'
import { PermitSigEntity } from '../src/entities/PermitSig.js'

async function cleanup() {
  await AppDataSource.initialize();
  const repo = AppDataSource.getRepository(PermitSigEntity);
  const result = await repo
    .createQueryBuilder()
    .delete()
    .where('"createdAt" < NOW() - INTERVAL \'30 days\'')
    .execute();
  console.log(`Deleted ${result.affected} old permit2_signatures`);
  await AppDataSource.destroy();
  // 可选：清理后做一次 ANALYZE 优化统计
  await repo.manager.query('ANALYZE permit2_signatures');
}

cleanup().catch((err) => {
  console.error('Cleanup failed:', err);
  process.exit(1);
});
