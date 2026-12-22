import { expect } from 'chai';
import { ZeroAddress } from 'ethers';
import {
  classifyNodeImplementation,
  describeCanaryState,
  resolveEffectiveUpgradeTarget,
} from '../scripts/ops/canary-target';

describe('canary upgrade target resolution', function () {
  const template = '0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9';
  const canary = '0x5FbDB2315678afecb367f032d93F642f64180aa3';
  const node = '0xCafac3dD18aC6c6e92c921884f9E4176737C052c';

  it('uses implementationTemplate when override is zero', function () {
    expect(resolveEffectiveUpgradeTarget(template, ZeroAddress)).to.equal(
      template
    );
    expect(resolveEffectiveUpgradeTarget(template, '')).to.equal(template);
  });

  it('prefers proxyUpgradeTarget when set', function () {
    expect(resolveEffectiveUpgradeTarget(template, canary)).to.equal(canary);
  });

  it('describes canary state for operators', function () {
    const clear = describeCanaryState({
      node,
      implementationTemplate: template,
      proxyUpgradeTarget: ZeroAddress,
      currentImplementation: template,
    });
    expect(clear.hasCanaryOverride).to.equal(false);
    expect(clear.effectiveTarget).to.equal(template);
    expect(clear.currentMatchesEffective).to.equal(true);

    const overridden = describeCanaryState({
      node,
      implementationTemplate: template,
      proxyUpgradeTarget: canary,
      currentImplementation: template,
    });
    expect(overridden.hasCanaryOverride).to.equal(true);
    expect(overridden.effectiveTarget).to.equal(canary);
    expect(overridden.currentMatchesEffective).to.equal(false);
  });

  describe('classifyNodeImplementation', function () {
    const codeHash = `0x${'ab'.repeat(32)}`;
    const base = {
      liveImplementation: template,
      effectiveTarget: template,
      factoryRecordedImplementation: template,
      approved: true,
      approvedCodeHash: codeHash,
      liveCodeHash: codeHash,
    };

    it('should report fleet when the live implementation is the upgrade target', function () {
      expect(classifyNodeImplementation(base)).to.deep.equal({ status: 'fleet', ok: true });
    });

    it('should accept an approved canary node after the override is cleared', function () {
      expect(
        classifyNodeImplementation({
          ...base,
          liveImplementation: canary,
          factoryRecordedImplementation: canary.toLowerCase(),
        })
      ).to.deep.equal({ status: 'canary', ok: true });
    });

    it('should fail when the proxy was upgraded outside the Factory', function () {
      expect(
        classifyNodeImplementation({ ...base, liveImplementation: canary })
      ).to.deep.equal({ status: 'untracked', ok: false });
    });

    it('should fail when the live implementation is not approved', function () {
      expect(
        classifyNodeImplementation({ ...base, approved: false })
      ).to.deep.equal({ status: 'unapproved', ok: false });
    });

    it('should fail when the code hash changed since approval', function () {
      expect(
        classifyNodeImplementation({ ...base, liveCodeHash: `0x${'cd'.repeat(32)}` })
      ).to.deep.equal({ status: 'codehash-mismatch', ok: false });
    });
  });
});
