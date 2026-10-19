import { describe, expect, it } from 'vitest'
import { commandFor, type KeyInput } from '../src/renderer/src/lib/keys'

const key = (overrides: Partial<KeyInput>): KeyInput => ({
  key: '', code: '', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...overrides
})

describe('platform keyboard shortcuts', () => {
  it.each(['KeyT', 'KeyD', 'KeyR', 'KeyF'])('uses Command for %s on macOS', code => {
    expect(commandFor(key({ code, metaKey: true, shiftKey: true }), 'darwin')).not.toBeNull()
    expect(commandFor(key({ code, ctrlKey: true, shiftKey: true }), 'darwin')).toBeNull()
    expect(commandFor(key({ code, ctrlKey: true, shiftKey: true }), 'win32')).not.toBeNull()
  })

  it('preserves Control-C for terminal interrupts', () => {
    expect(commandFor(key({ key: 'c', code: 'KeyC', ctrlKey: true }), 'darwin')).toBeNull()
  })

  it('uses Control-Tab on macOS because Command-Tab belongs to the OS', () => {
    expect(commandFor(key({ key: 'Tab', ctrlKey: true }), 'darwin')).toEqual({ type: 'cycle', step: 1 })
    expect(commandFor(key({ key: 'Tab', metaKey: true }), 'darwin')).toBeNull()
  })
})
