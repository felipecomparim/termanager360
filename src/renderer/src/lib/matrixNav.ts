export type Direction = 'left' | 'right' | 'up' | 'down'

export interface GridShape {
  cols: number
  rows: number
}

/** Near-square grid, filled row by row. */
export function gridShape(count: number): GridShape {
  if (count <= 0) return { cols: 1, rows: 1 }
  const cols = Math.ceil(Math.sqrt(count))
  return { cols, rows: Math.ceil(count / cols) }
}

/** Index of the tile reached from `index` when moving in `direction`; no wrap-around. */
export function moveInGrid(count: number, index: number, direction: Direction): number {
  if (count <= 0) return -1
  if (index < 0 || index >= count) return 0
  const { cols } = gridShape(count)
  const row = Math.floor(index / cols)
  const col = index % cols
  const lastRow = Math.floor((count - 1) / cols)

  switch (direction) {
    case 'left':
      return col > 0 ? index - 1 : index
    case 'right':
      return col < cols - 1 && index + 1 < count ? index + 1 : index
    case 'up':
      return row > 0 ? index - cols : index
    case 'down':
      if (row >= lastRow) return index
      // The last row may be shorter: land on its last tile.
      return Math.min(index + cols, count - 1)
  }
}

/** Next/previous in list order, wrapping around (Ctrl+Tab / Ctrl+Shift+Tab). */
export function cycle(count: number, index: number, step: 1 | -1): number {
  if (count <= 0) return -1
  return (((index + step) % count) + count) % count
}
