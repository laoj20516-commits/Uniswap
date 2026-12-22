import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { backupDirectory, compareManifests, directoryManifest } from '../src/ops/directoryBackup.js'

describe('directoryBackup', () => {
  let root: string
  let source: string

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'syncnode-backup-'))
    source = join(root, 'db')
    mkdirSync(join(source, 'base', '1'), { recursive: true })
    writeFileSync(join(source, 'PG_VERSION'), '16\n')
    writeFileSync(join(source, 'base', '1', '1259'), Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]))
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('should copy and prove every file by its SHA-256', () => {
    const manifest = backupDirectory(source, join(root, 'copy'))
    expect(manifest.files).toBe(2)
    expect(manifest.bytes).toBe(11)
    expect(manifest.entries.map((entry) => entry.path)).toEqual(['PG_VERSION', 'base/1/1259'])
    expect(directoryManifest(join(root, 'copy')).digest).toBe(manifest.digest)
  })

  it('should detect a copy with the same file count and total size but other content', () => {
    backupDirectory(source, join(root, 'copy'))
    writeFileSync(join(root, 'copy', 'base', '1', '1259'), Buffer.from([8, 7, 6, 5, 4, 3, 2, 1]))
    const original = directoryManifest(source)
    const tampered = directoryManifest(join(root, 'copy'))
    expect(tampered.files).toBe(original.files)
    expect(tampered.bytes).toBe(original.bytes)
    expect(compareManifests(original, tampered)).toEqual(['CONTENT:base/1/1259'])
    expect(tampered.digest).not.toBe(original.digest)
  })

  it('should report missing and extra files', () => {
    backupDirectory(source, join(root, 'copy'))
    rmSync(join(root, 'copy', 'PG_VERSION'))
    writeFileSync(join(root, 'copy', 'stray'), 'x')
    expect(compareManifests(directoryManifest(source), directoryManifest(join(root, 'copy')))).toEqual(['MISSING:PG_VERSION', 'EXTRA:stray'])
  })

  it('should refuse the backup when the source changes while it is copied', () => {
    const copyThenWrite = (from: string, to: string): void => {
      cpSync(from, to, { recursive: true })
      writeFileSync(join(from, 'base', '1', '1259'), Buffer.from([0, 0, 0, 0, 0, 0, 0, 0]))
    }
    expect(() => backupDirectory(source, join(root, 'copy'), copyThenWrite)).toThrow('BACKUP_SOURCE_CHANGED')
  })

  it('should refuse a copy whose content differs from the source', () => {
    const corruptCopy = (from: string, to: string): void => {
      cpSync(from, to, { recursive: true })
      writeFileSync(join(to, 'PG_VERSION'), '17\n')
    }
    expect(() => backupDirectory(source, join(root, 'copy'), corruptCopy)).toThrow('BACKUP_MISMATCH:CONTENT:PG_VERSION')
  })

  it('should refuse an existing destination', () => {
    mkdirSync(join(root, 'copy'))
    expect(() => backupDirectory(source, join(root, 'copy'))).toThrow('BACKUP_EXISTS')
  })
})
