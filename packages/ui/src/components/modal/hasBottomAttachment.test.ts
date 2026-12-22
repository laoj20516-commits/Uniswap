import { createElement, Fragment, type ReactNode } from 'react'
import { hasBottomAttachment } from 'ui/src/components/modal/hasBottomAttachment'

describe('hasBottomAttachment (WALL-5146)', () => {
  describe('non-renderable ReactNode values route to the default branch', () => {
    it.each<[string, ReactNode]>([
      ['null', null],
      ['undefined', undefined],
      ['false (from cond && node)', false],
      ['true', true],
    ])('should return false for %s', (_label, input) => {
      expect(hasBottomAttachment(input)).toBe(false)
    })
  })

  describe('renderable ReactNode values route to the attachment branch', () => {
    it('should return true for a non-empty string', () => {
      expect(hasBottomAttachment('attachment')).toBe(true)
    })
    it('should return true for an empty string (still a renderable text node)', () => {
      expect(hasBottomAttachment('')).toBe(true)
    })
    it('should return true for a positive number', () => {
      expect(hasBottomAttachment(42)).toBe(true)
    })
    it('should return true for zero (renders as "0")', () => {
      expect(hasBottomAttachment(0)).toBe(true)
    })
    it('should return true for a React element', () => {
      expect(hasBottomAttachment(createElement('div'))).toBe(true)
    })
    it('should return true for a React fragment', () => {
      expect(hasBottomAttachment(createElement(Fragment, null, createElement('span')))).toBe(true)
    })
    it('should return true for an array of nodes', () => {
      expect(hasBottomAttachment([createElement('div'), createElement('span')])).toBe(true)
    })
  })

  it('should treat the common `cond && node` pattern as no attachment when the gate is false', () => {
    const canClaim = false
    const attachment = canClaim && createElement('div')
    expect(hasBottomAttachment(attachment as ReactNode)).toBe(false)
  })

  it('should treat the same pattern as attachment present when the gate is true', () => {
    const canClaim = true
    const attachment = canClaim && createElement('div')
    expect(hasBottomAttachment(attachment as ReactNode)).toBe(true)
  })
})
