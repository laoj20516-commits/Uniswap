import fs from 'fs';
import path from 'path';

export type TransactionStatus =
  | 'submitted'
  | 'confirmed'
  | 'reverted'
  | 'replaced'
  | 'cancelled'
  | 'unknown';

export interface TransactionRecord {
  operationId: string;
  action: string;
  networkName: string;
  chainId: number;
  signerAddress: string;
  hash: string;
  nonce?: number;
  submittedBlock?: number;
  target?: string;
  data?: string;
  status: TransactionStatus;
  replacementHash?: string;
  submittedAt: string;
  updatedAt: string;
  detail?: string;
}

interface JournalFile {
  version: 1;
  transactions: Record<string, TransactionRecord>;
}

const OPEN_STATUSES = new Set<TransactionStatus>([
  'submitted',
  'unknown',
  'replaced',
]);

export class TransactionJournal {
  constructor(
    private readonly filePath = path.join(
      process.cwd(),
      'results',
      'transaction-journal.json'
    )
  ) {}

  get(operationId: string): TransactionRecord | undefined {
    return this.read().transactions[operationId];
  }

  listOpen(chainId?: number): TransactionRecord[] {
    return Object.values(this.read().transactions).filter(
      record =>
        OPEN_STATUSES.has(record.status) &&
        (chainId === undefined || record.chainId === chainId)
    );
  }

  recordSubmitted(
    input: Omit<TransactionRecord, 'status' | 'submittedAt' | 'updatedAt'>
  ): TransactionRecord {
    const existing = this.get(input.operationId);
    if (existing && OPEN_STATUSES.has(existing.status)) {
      throw new ExistingUnresolvedTransactionError(existing);
    }
    const now = new Date().toISOString();
    const record: TransactionRecord = {
      ...input,
      status: 'submitted',
      submittedAt: now,
      updatedAt: now,
    };
    this.set(record);
    return record;
  }

  update(
    operationId: string,
    status: TransactionStatus,
    details: Partial<
      Pick<TransactionRecord, 'replacementHash' | 'detail' | 'submittedBlock'>
    > = {}
  ): TransactionRecord {
    const existing = this.get(operationId);
    if (!existing) {
      throw new Error(`Transaction journal entry not found: ${operationId}`);
    }
    const record: TransactionRecord = {
      ...existing,
      ...details,
      status,
      updatedAt: new Date().toISOString(),
    };
    this.set(record);
    return record;
  }

  private set(record: TransactionRecord): void {
    const journal = this.read();
    journal.transactions[record.operationId] = record;
    const directory = path.dirname(this.filePath);
    fs.mkdirSync(directory, { recursive: true });
    const temporaryPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(temporaryPath, `${JSON.stringify(journal, null, 2)}\n`, {
      encoding: 'utf8',
      flag: 'wx',
    });
    fs.renameSync(temporaryPath, this.filePath);
  }

  private read(): JournalFile {
    if (!fs.existsSync(this.filePath)) {
      return { version: 1, transactions: {} };
    }
    const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Partial<JournalFile>;
    if (parsed.version !== 1 || !parsed.transactions) {
      throw new Error(`Unsupported transaction journal: ${this.filePath}`);
    }
    return { version: 1, transactions: parsed.transactions };
  }
}

export class ExistingUnresolvedTransactionError extends Error {
  constructor(public readonly record: TransactionRecord) {
    super(
      `Operation ${record.operationId} already has unresolved transaction ${record.hash} (${record.status})`
    );
    this.name = 'ExistingUnresolvedTransactionError';
  }
}
