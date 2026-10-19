import { describe, expect, it } from 'vitest'
import { duplicateName } from '../src/renderer/src/state/store'

describe('duplicateName', () => {
  it('appends 2 to a name without a number', () => {
    expect(duplicateName('Claude', ['Claude'])).toBe('Claude 2')
  })

  it('increments a trailing number', () => {
    expect(duplicateName('Git Bash 1', ['Git Bash 1'])).toBe('Git Bash 2')
  })

  it('skips names already taken', () => {
    expect(duplicateName('Codex', ['Codex', 'Codex 2', 'Codex 3'])).toBe('Codex 4')
    expect(duplicateName('PowerShell 1', ['PowerShell 1', 'PowerShell 2'])).toBe('PowerShell 3')
  })
})
