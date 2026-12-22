#!/usr/bin/env node
'use strict'

const { describe, it } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const os = require('os')
const path = require('path')

const {
  readCanvasPrebuildMeta,
  configuredCanvasMirrors,
  DEFAULT_CANVAS_MIRRORS,
} = require('./ensure-native-deps.cjs')

describe('ensure-native-deps helpers', () => {
  it('should read napi/version from a canvas-like package.json', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-meta-'))
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({
        name: 'canvas',
        version: '3.1.2',
        binary: { napi_versions: [7] },
      }),
    )
    const meta = readCanvasPrebuildMeta(dir)
    assert.equal(meta.version, '3.1.2')
    assert.equal(meta.napiAbi, 7)
    assert.match(meta.assetName, /^canvas-v3\.1\.2-napi-v7-/)
    assert.equal(
      meta.githubAssetUrl,
      `https://github.com/Automattic/node-canvas/releases/download/v3.1.2/${meta.assetName}`,
    )
  })

  it('should prefer CANVAS_BINARY_HOST_MIRROR then default mirrors', () => {
    const prev = process.env.CANVAS_BINARY_HOST_MIRROR
    process.env.CANVAS_BINARY_HOST_MIRROR =
      'https://example.test/github.com/Automattic/node-canvas/releases/download/'
    try {
      const mirrors = configuredCanvasMirrors()
      assert.equal(
        mirrors[0],
        'https://example.test/github.com/Automattic/node-canvas/releases/download',
      )
      for (const m of DEFAULT_CANVAS_MIRRORS) {
        assert.ok(mirrors.includes(m))
      }
    } finally {
      if (prev === undefined) {
        delete process.env.CANVAS_BINARY_HOST_MIRROR
      } else {
        process.env.CANVAS_BINARY_HOST_MIRROR = prev
      }
    }
  })
})
