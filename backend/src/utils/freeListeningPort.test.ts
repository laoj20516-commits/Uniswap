import { afterEach, describe, expect, it } from '@jest/globals'

import { shouldAutoFreeStaleNodeOnPort } from './freeListeningPort.js'

describe('freeListeningPort', () => {
  const prevNodeEnv = process.env.NODE_ENV
  const prevAutoFree = process.env.BACKEND_AUTO_FREE_PORT

  afterEach(() => {
    if (prevNodeEnv === undefined) {
      delete process.env.NODE_ENV
    } else {
      process.env.NODE_ENV = prevNodeEnv
    }
    if (prevAutoFree === undefined) {
      delete process.env.BACKEND_AUTO_FREE_PORT
    } else {
      process.env.BACKEND_AUTO_FREE_PORT = prevAutoFree
    }
  })

  it('should auto-free in development by default', () => {
    process.env.NODE_ENV = 'development'
    delete process.env.BACKEND_AUTO_FREE_PORT
    expect(shouldAutoFreeStaleNodeOnPort()).toBe(true)
  })

  it('should not auto-free in production by default', () => {
    process.env.NODE_ENV = 'production'
    delete process.env.BACKEND_AUTO_FREE_PORT
    expect(shouldAutoFreeStaleNodeOnPort()).toBe(false)
  })

  it('should respect BACKEND_AUTO_FREE_PORT=false in development', () => {
    process.env.NODE_ENV = 'development'
    process.env.BACKEND_AUTO_FREE_PORT = 'false'
    expect(shouldAutoFreeStaleNodeOnPort()).toBe(false)
  })
})
