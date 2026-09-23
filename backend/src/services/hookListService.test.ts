import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterEach, describe, expect, it } from '@jest/globals'
import {
  applyHookListLimit,
  hookListService,
  resetHookListRegistryCacheForTests,
} from './hookListService.js'

describe('hookListService', () => {
  const savedRegistryPath = process.env.HOOK_LIST_REGISTRY_PATH

  afterEach(() => {
    resetHookListRegistryCacheForTests()
    if (savedRegistryPath === undefined) {
      delete process.env.HOOK_LIST_REGISTRY_PATH
    } else {
      process.env.HOOK_LIST_REGISTRY_PATH = savedRegistryPath
    }
  })

  it('should return an empty hooks array when the local registry file is empty', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hook-list-empty-'))
    const file = path.join(dir, 'registry.json')
    fs.writeFileSync(file, JSON.stringify({ hooks: [] }))
    process.env.HOOK_LIST_REGISTRY_PATH = file
    resetHookListRegistryCacheForTests()
    expect(hookListService({ limit: 1000 })).toEqual({ hooks: [] })
  })

  it('should include official PermissionedHooks from the default registry file', () => {
    delete process.env.HOOK_LIST_REGISTRY_PATH
    resetHookListRegistryCacheForTests()
    const names = hookListService().hooks.map((hook) => hook.name)
    expect(names).toContain('PermissionedHooks')
    expect(
      hookListService().hooks.some(
        (hook) => hook.address.toLowerCase() === '0x499a724ab630549f14c995ec41a8e04fa3fd28c0',
      ),
    ).toBe(true)
  })

  it('should load hooks from HOOK_LIST_REGISTRY_PATH', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hook-list-'))
    const file = path.join(dir, 'registry.json')
    fs.writeFileSync(
      file,
      JSON.stringify({
        hooks: [{ address: '0xabc', chainId: 1, name: 'Fixture Hook' }],
      }),
    )
    process.env.HOOK_LIST_REGISTRY_PATH = file
    resetHookListRegistryCacheForTests()
    expect(hookListService()).toEqual({
      hooks: [{ address: '0xabc', chainId: 1, name: 'Fixture Hook' }],
    })
  })

  it('should cap the registry at the requested limit', () => {
    const hooks = [
      { address: '0x1', chainId: 1, name: 'A' },
      { address: '0x2', chainId: 1, name: 'B' },
      { address: '0x3', chainId: 1, name: 'C' },
    ]
    expect(applyHookListLimit(hooks, 2)).toEqual(hooks.slice(0, 2))
  })

  it('should return no hooks for a non-positive limit', () => {
    const hooks = [{ address: '0x1', chainId: 1, name: 'A' }]
    expect(applyHookListLimit(hooks, 0)).toEqual([])
    expect(applyHookListLimit(hooks, -1)).toEqual([])
  })

  it('should return the full list when limit is omitted', () => {
    const hooks = [{ address: '0x1', chainId: 1, name: 'A' }]
    expect(applyHookListLimit(hooks)).toEqual(hooks)
  })
})
