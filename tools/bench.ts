import { PIECES } from '../hooks/piece.ts'
import { dimFor, FPS, rendererFor } from '../hooks/splash.ts'

const FRAMES = 150
const SPEED = 0.3
const SIZES = { pane: { columns: 110, rows: 45 }, fullscreen: { columns: 250, rows: 65 } }

const decode = (cells: string) => new Uint32Array(Uint8Array.from(atob(cells), c => c.charCodeAt(0)).buffer)

const changedShare = (previous: string, next: string): number => {
  const [a, b] = [decode(previous), decode(next)]
  let changed = 0

  for (let i = 0; i < a.length; i += 3) {
    changed += a[i] !== b[i] || a[i + 1] !== b[i + 1] ? 1 : 0
  }

  return changed / (a.length / 3)
}

for (const [name, piece] of Object.entries(PIECES)) {
  for (const [site, area] of Object.entries(SIZES)) {
    for (const scheme of ['dark', 'light']) {
      const renderer = rendererFor(piece)
      const size = renderer.wallpaper(area.columns, area.rows)

      if (size === undefined) {
        continue
      }

      const dim = dimFor(scheme, 0.7)
      const frames: string[] = [renderer.cells(0, size, dim)]
      const startedAt = performance.now()

      for (let frame = 1; frame <= FRAMES; frame++) {
        frames.push(renderer.cells((frame / FPS) * SPEED, size, dim))
      }

      const perFrame = (performance.now() - startedAt) / FRAMES
      const changed = frames.slice(1).reduce((sum, cells, i) => sum + changedShare(frames[i] ?? cells, cells), 0) / FRAMES
      console.log(
        `${name.padEnd(9)} ${site.padEnd(10)} ${scheme.padEnd(5)} ${`${size.columns}x${size.rows}`.padEnd(7)} ` +
          `${perFrame.toFixed(2)} ms/frame  ${((perFrame * FPS) / 10).toFixed(1)}% of a core at ${FPS} fps  ` +
          `${(frames[0]?.length ?? 0) / 1024 | 0} KB/frame  ${(changed * 100).toFixed(1)}% cells changed`,
      )
    }
  }
}
