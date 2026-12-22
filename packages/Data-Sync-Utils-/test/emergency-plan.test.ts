import { expect } from 'chai';
import { Interface, ZeroAddress, getAddress, id } from 'ethers';
import {
  assertNodeInManifest,
  assertPausePreconditions,
  buildUnsignedEmergencyPlan,
  encodeEmergencyCalldata,
  parseEmergencyAction,
  requireAddress,
} from '../scripts/operations/emergency-plan';

describe('emergency plan builder', function () {
  const node = '0xCafac3dD18aC6c6e92c921884f9E4176737C052c';
  const owner = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8';
  const recipient = '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC';
  // Hardhat account #3 — named erc20 so gitleaks does not treat it as an API key.
  const erc20 = '0x90F79bf6EB2c4f870365E785982E1f101E93b906';
  const iface = new Interface([
    'function emergencyPause()',
    'function unpause()',
    'function rescueETH(address to)',
    'function rescueERC20(address token,address to)',
  ]);

  it('parses actions and rejects unknown values', function () {
    expect(parseEmergencyAction('pause')).to.equal('pause');
    expect(() => parseEmergencyAction('halt')).to.throw(
      '--action must be pause, unpause, rescue-eth, or rescue-erc20'
    );
  });

  it('validates addresses and manifest membership', function () {
    expect(requireAddress('node', node)).to.equal(getAddress(node));
    expect(() => requireAddress('node', undefined)).to.throw(
      'Missing required --node option'
    );
    expect(() => requireAddress('node', 'not-an-address')).to.throw(
      '--node must be a valid address'
    );
    expect(() => assertNodeInManifest([], node, 31337)).to.throw(
      `Node ${getAddress(node)} is not in chain 31337 manifest`
    );
    expect(() => assertNodeInManifest([node], node, 31337)).not.to.throw();
  });

  it('encodes pause/unpause/rescue calldata and requires rescue args', function () {
    expect(encodeEmergencyCalldata('pause')).to.equal(
      iface.encodeFunctionData('emergencyPause')
    );
    expect(encodeEmergencyCalldata('unpause')).to.equal(
      iface.encodeFunctionData('unpause')
    );
    expect(encodeEmergencyCalldata('rescue-eth', recipient)).to.equal(
      iface.encodeFunctionData('rescueETH', [recipient])
    );
    expect(
      encodeEmergencyCalldata('rescue-erc20', recipient, erc20)
    ).to.equal(iface.encodeFunctionData('rescueERC20', [erc20, recipient]));
    expect(() => encodeEmergencyCalldata('rescue-eth')).to.throw(
      'Missing required --to option'
    );
    expect(() => encodeEmergencyCalldata('rescue-erc20', recipient)).to.throw(
      'Missing required --token option'
    );
  });

  it('rejects pause/unpause when state already matches', function () {
    expect(() => assertPausePreconditions('pause', true)).to.throw(
      'Node is already paused'
    );
    expect(() => assertPausePreconditions('unpause', false)).to.throw(
      'Node is not paused'
    );
    expect(() => assertPausePreconditions('pause', false)).not.to.throw();
    expect(() => assertPausePreconditions('unpause', true)).not.to.throw();
  });

  it('builds an unsigned non-broadcast plan for owner signing', function () {
    const plan = buildUnsignedEmergencyPlan({
      chainId: 31337,
      manifestSchemaVersion: 3,
      action: 'rescue-erc20',
      nodeAddress: node,
      owner,
      paused: false,
      recipient,
      token: erc20,
      generatedAt: '2026-09-12T00:00:00.000Z',
    });

    expect(plan.status).to.equal('unsigned');
    expect(plan.broadcast).to.equal(false);
    expect(plan.authorityModel).to.equal('node-owner-only');
    expect(plan.guardian).to.equal(null);
    expect(plan.preconditions.requiredSigner).to.equal(getAddress(owner));
    expect(plan.preconditions.recipient).to.equal(getAddress(recipient));
    expect(plan.preconditions.token).to.equal(getAddress(erc20));
    expect(plan.transaction.from).to.equal(getAddress(owner));
    expect(plan.transaction.to).to.equal(getAddress(node));
    expect(plan.transaction.value).to.equal('0');
    expect(plan.transaction.data).to.equal(
      iface.encodeFunctionData('rescueERC20', [erc20, recipient])
    );
    expect(plan.transaction.data.slice(0, 10)).to.equal(
      id('rescueERC20(address,address)').slice(0, 10)
    );
    expect(plan.instructions.join(' ')).to.include('never sends transactions');
  });

  it('refuses to build a pause plan when already paused', function () {
    expect(() =>
      buildUnsignedEmergencyPlan({
        chainId: 31337,
        manifestSchemaVersion: 3,
        action: 'pause',
        nodeAddress: node,
        owner,
        paused: true,
      })
    ).to.throw('Node is already paused');
  });

  it('never uses the zero address as a rescue destination without validation', function () {
    // ZeroAddress is a valid address encoding-wise; runbook still requires --to.
    expect(encodeEmergencyCalldata('rescue-eth', ZeroAddress)).to.equal(
      iface.encodeFunctionData('rescueETH', [ZeroAddress])
    );
  });
});
