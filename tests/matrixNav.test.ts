import { describe, expect, it } from 'vitest'
import { cycle, gridShape, moveInGrid } from '../src/renderer/src/lib/matrixNav'

describe('gridShape', () => {
  it.each([
    [1, 1, 1],
    [2, 2, 1],
    [3, 2, 2],
    [4, 2, 2],
    [5, 3, 2],
    [6, 3, 2],
    [7, 3, 3],
    [10, 4, 3]
  ])('%i terminals -> %ix%i', (n, cols, rows) => {
    expect(gridShape(n)).toEqual({ cols, rows })
  })
})

describe('moveInGrid with 5 tiles (3 cols: [0 1 2] / [3 4])', () => {
  it('moves horizontally without wrapping', () => {
    expect(moveInGrid(5, 0, 'right')).toBe(1)
    expect(moveInGrid(5, 2, 'right')).toBe(2)
    expect(moveInGrid(5, 3, 'left')).toBe(3)
    expect(moveInGrid(5, 4, 'right')).toBe(4)
  })

  it('moves vertically', () => {
    expect(moveInGrid(5, 0, 'down')).toBe(3)
    expect(moveInGrid(5, 4, 'up')).toBe(1)
    expect(moveInGrid(5, 0, 'up')).toBe(0)
    expect(moveInGrid(5, 3, 'down')).toBe(3)
  })

  it('lands on the last tile when the row below is shorter', () => {
    expect(moveInGrid(5, 2, 'down')).toBe(4)
  })
})

describe('cycle', () => {
  it('wraps both ways', () => {
    expect(cycle(3, 2, 1)).toBe(0)
    expect(cycle(3, 0, -1)).toBe(2)
  })
})
