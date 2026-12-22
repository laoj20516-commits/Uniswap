import { getLogger } from '../utils/logger.js';
import { getCurrentTimestamp } from '../services/time-helpers/index.js';
import AppDataSource from '../ormconfig.js';

class DatabaseMigration {
  constructor() {
    this.migrations = [
      {
        name: '001_create_initial_tables',
        up: this.createInitialTables.bind(this),
        down: this.dropInitialTables.bind(this)
      },
      {
        name: '002_add_indexes',
        up: this.addIndexes.bind(this),
        down: this.dropIndexes.bind(this)
      },
      {
        name: '003_add_audit_fields',
        up: this.addAuditFields.bind(this),
        down: this.removeAuditFields.bind(this)
      }
    ];
  }

  async run() {
    getLogger().info('Starting database migrations');
    
    try {
      // 初始化数据库连接
      if (!AppDataSource.isInitialized) {
        await AppDataSource.initialize();
        getLogger().info('Database connection established');
      }

      // 创建迁移记录表
      await this.createMigrationTable();

      // 获取已执行的迁移
      const executedMigrations = await this.getExecutedMigrations();

      // 执行未执行的迁移
      for (const migration of this.migrations) {
        if (!executedMigrations.includes(migration.name)) {
          await this.executeMigration(migration);
        } else {
          getLogger().info(`Migration ${migration.name} already executed, skipping`);
        }
      }

      getLogger().info('Database migrations completed successfully');
    } catch (error) {
      getLogger().error('Database migration failed', { error: error.message, stack: error.stack });
      throw error;
    }
  }

  async createMigrationTable() {
    try {
      await AppDataSource.query(`
        CREATE TABLE IF NOT EXISTS migrations (
          id SERIAL PRIMARY KEY,
          name VARCHAR(255) NOT NULL UNIQUE,
          executed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          checksum VARCHAR(64),
          execution_time INTEGER
        )
      `);
      getLogger().info('Migration table created/verified');
    } catch (error) {
      getLogger().error('Failed to create migration table', { error: error.message });
      throw error;
    }
  }

  async getExecutedMigrations() {
    try {
      const result = await AppDataSource.query('SELECT name FROM migrations ORDER BY id');
      return result.map(row => row.name);
    } catch (error) {
      getLogger().error('Failed to get executed migrations', { error: error.message });
      return [];
    }
  }

  async executeMigration(migration) {
    const startTime = getCurrentTimestamp();
    getLogger().info(`Executing migration: ${migration.name}`);
    
    try {
      await migration.up();
      
      const executionTime = getCurrentTimestamp() - startTime;
      const checksum = this.calculateChecksum(migration.name);
      
      await AppDataSource.query(
        'INSERT INTO migrations (name, checksum, execution_time) VALUES ($1, $2, $3)',
        [migration.name, checksum, executionTime]
      );
      
      getLogger().info(`Migration ${migration.name} completed`, { executionTime });
    } catch (error) {
      getLogger().error(`Migration ${migration.name} failed`, { error: error.message });
      throw error;
    }
  }

  calculateChecksum(name) {
    // 简单的校验和计算
    return require('crypto').createHash('md5').update(name).digest('hex');
  }

  async createInitialTables() {
    getLogger().info('Creating initial tables');
    
    // PermitSig 表
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS permit_sigs (
        id SERIAL PRIMARY KEY,
        address VARCHAR(42) NOT NULL,
        chain_id INTEGER NOT NULL,
        token VARCHAR(42) NOT NULL,
        network VARCHAR(20) NOT NULL DEFAULT 'ethereum',
        signature TEXT NOT NULL,
        deadline BIGINT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Transaction 表
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS transactions (
        id SERIAL PRIMARY KEY,
        hash VARCHAR(66) NOT NULL UNIQUE,
        chain_id INTEGER NOT NULL,
        from_address VARCHAR(42) NOT NULL,
        to_address VARCHAR(42),
        value VARCHAR(255),
        gas_price VARCHAR(255),
        gas_used VARCHAR(255),
        status VARCHAR(20) DEFAULT 'pending',
        block_number BIGINT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // API 使用统计表
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS api_usage (
        id SERIAL PRIMARY KEY,
        endpoint VARCHAR(255) NOT NULL,
        method VARCHAR(10) NOT NULL,
        status_code INTEGER NOT NULL,
        response_time INTEGER,
        user_agent TEXT,
        ip_address INET,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    getLogger().info('Initial tables created successfully');
  }

  async dropInitialTables() {
    getLogger().info('Dropping initial tables');
    
    await AppDataSource.query('DROP TABLE IF EXISTS api_usage CASCADE');
    await AppDataSource.query('DROP TABLE IF EXISTS transactions CASCADE');
    await AppDataSource.query('DROP TABLE IF EXISTS permit_sigs CASCADE');
    
    getLogger().info('Initial tables dropped successfully');
  }

  async addIndexes() {
    getLogger().info('Adding database indexes');
    
    // PermitSig 表索引
    await AppDataSource.query('CREATE INDEX IF NOT EXISTS idx_permit_sigs_address ON permit_sigs(address)');
    await AppDataSource.query('CREATE INDEX IF NOT EXISTS idx_permit_sigs_chain_id ON permit_sigs(chain_id)');
    await AppDataSource.query('CREATE INDEX IF NOT EXISTS idx_permit_sigs_token ON permit_sigs(token)');
    await AppDataSource.query('CREATE INDEX IF NOT EXISTS idx_permit_sigs_network ON permit_sigs(network)');
    await AppDataSource.query('CREATE INDEX IF NOT EXISTS idx_permit_sigs_created_at ON permit_sigs(created_at)');

    // Transaction 表索引
    await AppDataSource.query('CREATE INDEX IF NOT EXISTS idx_transactions_hash ON transactions(hash)');
    await AppDataSource.query('CREATE INDEX IF NOT EXISTS idx_transactions_chain_id ON transactions(chain_id)');
    await AppDataSource.query('CREATE INDEX IF NOT EXISTS idx_transactions_from_address ON transactions(from_address)');
    await AppDataSource.query('CREATE INDEX IF NOT EXISTS idx_transactions_status ON transactions(status)');
    await AppDataSource.query('CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON transactions(created_at)');

    // API 使用统计表索引
    await AppDataSource.query('CREATE INDEX IF NOT EXISTS idx_api_usage_endpoint ON api_usage(endpoint)');
    await AppDataSource.query('CREATE INDEX IF NOT EXISTS idx_api_usage_status_code ON api_usage(status_code)');
    await AppDataSource.query('CREATE INDEX IF NOT EXISTS idx_api_usage_created_at ON api_usage(created_at)');

    getLogger().info('Database indexes added successfully');
  }

  async dropIndexes() {
    getLogger().info('Dropping database indexes');
    
    // 删除所有创建的索引
    await AppDataSource.query('DROP INDEX IF EXISTS idx_permit_sigs_address');
    await AppDataSource.query('DROP INDEX IF EXISTS idx_permit_sigs_chain_id');
    await AppDataSource.query('DROP INDEX IF EXISTS idx_permit_sigs_token');
    await AppDataSource.query('DROP INDEX IF EXISTS idx_permit_sigs_network');
    await AppDataSource.query('DROP INDEX IF EXISTS idx_permit_sigs_created_at');
    
    await AppDataSource.query('DROP INDEX IF EXISTS idx_transactions_hash');
    await AppDataSource.query('DROP INDEX IF EXISTS idx_transactions_chain_id');
    await AppDataSource.query('DROP INDEX IF EXISTS idx_transactions_from_address');
    await AppDataSource.query('DROP INDEX IF EXISTS idx_transactions_status');
    await AppDataSource.query('DROP INDEX IF EXISTS idx_transactions_created_at');
    
    await AppDataSource.query('DROP INDEX IF EXISTS idx_api_usage_endpoint');
    await AppDataSource.query('DROP INDEX IF EXISTS idx_api_usage_status_code');
    await AppDataSource.query('DROP INDEX IF EXISTS idx_api_usage_created_at');
    
    getLogger().info('Database indexes dropped successfully');
  }

  async addAuditFields() {
    getLogger().info('Adding audit fields');
    
    // 添加审计字段到现有表
    await AppDataSource.query(`
      ALTER TABLE permit_sigs 
      ADD COLUMN IF NOT EXISTS created_by VARCHAR(255),
      ADD COLUMN IF NOT EXISTS updated_by VARCHAR(255),
      ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1
    `);

    await AppDataSource.query(`
      ALTER TABLE transactions 
      ADD COLUMN IF NOT EXISTS created_by VARCHAR(255),
      ADD COLUMN IF NOT EXISTS updated_by VARCHAR(255),
      ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1
    `);

    getLogger().info('Audit fields added successfully');
  }

  async removeAuditFields() {
    getLogger().info('Removing audit fields');
    
    await AppDataSource.query(`
      ALTER TABLE permit_sigs 
      DROP COLUMN IF EXISTS created_by,
      DROP COLUMN IF EXISTS updated_by,
      DROP COLUMN IF EXISTS version
    `);

    await AppDataSource.query(`
      ALTER TABLE transactions 
      DROP COLUMN IF EXISTS created_by,
      DROP COLUMN IF EXISTS updated_by,
      DROP COLUMN IF EXISTS version
    `);
    
    getLogger().info('Audit fields removed successfully');
  }
}

// 运行迁移
const migration = new DatabaseMigration();

migration.run()
  .then(() => {
    getLogger().info('Database migration completed successfully');
    process.exit(0);
  })
  .catch((error) => {
    getLogger().error('Database migration failed', { error: error.message });
    process.exit(1);
  }); 