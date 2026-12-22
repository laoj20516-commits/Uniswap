import { expect } from 'chai';
import { chainViolations, ContractLayout, prefixViolations, StorageEntry } from '../scripts/lib/storageLayoutRules';

const entry = (label: string, slot: string, type = 't_address', offset = 0): StorageEntry => ({ label, slot, offset, type });
const layout = (...storage: StorageEntry[]): ContractLayout => ({ storage, types: {} });

describe('storage layout rules', () => {
  describe('prefixViolations', () => {
    it('should accept an empty predecessor and an append-only successor', () => {
      expect(prefixViolations('DataNode', layout(), 'SyncEngineV2', layout(entry('ops', '0')))).to.deep.equal([]);
      expect(
        prefixViolations('SyncEngineV2', layout(entry('ops', '0')), 'V4', layout(entry('ops', '0'), entry('cap', '1', 't_uint256'))),
      ).to.deep.equal([]);
    });

    it('should flag a variable inserted before existing storage', () => {
      const violations = prefixViolations(
        'SyncEngineV2',
        layout(entry('ops', '0')),
        'Bad',
        layout(entry('cap', '0', 't_uint256'), entry('ops', '1')),
      );
      expect(violations).to.have.length(1);
      expect(violations[0]).to.contain('ops@slot0');
    });

    it('should flag a removed variable and a changed type', () => {
      expect(prefixViolations('SyncEngineV2', layout(entry('ops', '0')), 'Bad', layout())).to.have.length(1);
      expect(
        prefixViolations('SyncEngineV2', layout(entry('ops', '0')), 'Bad', layout(entry('ops', '0', 't_uint256'))),
      ).to.have.length(1);
    });
  });

  describe('chainViolations', () => {
    it('should accept a line where each contract directly inherits its predecessor', () => {
      expect(
        chainViolations([
          { name: 'EmptyLogic', directBases: ['Initializable', 'OwnableUpgradeable'] },
          { name: 'DataNode', directBases: ['EmptyLogic'] },
          { name: 'SyncEngineV2', directBases: ['DataNode', 'ReentrancyGuard', 'PausableUpgradeable'] },
          { name: 'SyncEngineV3', directBases: ['SyncEngineV2'] },
        ]),
      ).to.deep.equal([]);
    });

    it('should flag a step that forks off the line', () => {
      const violations = chainViolations([
        { name: 'EmptyLogic', directBases: ['Initializable', 'OwnableUpgradeable'] },
        { name: 'DataNode', directBases: ['Initializable', 'OwnableUpgradeable'] },
      ]);
      expect(violations).to.have.length(1);
      expect(violations[0]).to.contain('DataNode must directly inherit EmptyLogic');
    });
  });
});
