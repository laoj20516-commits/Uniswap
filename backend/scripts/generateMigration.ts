import AppDataSource from '../src/ormconfig.js'

async function generateMigration() {
  await AppDataSource.initialize();
  // TypeORM CLI 通常用于 migration:generate，但可用 schema:log 预览 SQL
  const sqlMem = await AppDataSource.driver.createSchemaBuilder().log();
  console.log(
    'Migration SQL Preview:\n' + sqlMem.upQueries.map((q: { query: string }) => q.query).join(';\n'),
  )
  await AppDataSource.destroy();
}

generateMigration().catch((err) => {
  console.error('Migration generation failed:', err);
  process.exit(1);
});
