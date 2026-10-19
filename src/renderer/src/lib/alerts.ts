/** Taskbar overlay image (Windows): red circle with the pending count. */
export function renderBadge(count: number): string | null {
  if (count <= 0) return null
  const size = 32
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#e5383b'
  ctx.beginPath()
  ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2)
  ctx.fill()
  const label = count > 9 ? '9+' : String(count)
  ctx.fillStyle = '#ffffff'
  ctx.font = `bold ${label.length > 1 ? 17 : 22}px "Segoe UI", system-ui, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, size / 2, size / 2 + 1)
  return canvas.toDataURL('image/png')
}

let audio: AudioContext | null = null

/** Short two-note chime, synthesized so no asset is needed. */
export function playChime(): void {
  try {
    audio ??= new AudioContext()
    const ctx = audio
    if (ctx.state === 'suspended') void ctx.resume()
    const start = ctx.currentTime
    for (const [freq, offset] of [
      [880, 0],
      [1320, 0.14]
    ] as const) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.0001, start + offset)
      gain.gain.exponentialRampToValueAtTime(0.25, start + offset + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.35)
      osc.connect(gain).connect(ctx.destination)
      osc.start(start + offset)
      osc.stop(start + offset + 0.4)
    }
  } catch {
    // audio unavailable; visual alerts still work
  }
}
