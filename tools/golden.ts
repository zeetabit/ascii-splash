import { PIECES } from '../hooks/piece.ts'
import { dimFor, rendererFor } from '../hooks/splash.ts'

const [mode, file = '/tmp/ascii-splash-golden.json'] = Deno.args
const AREAS = [{ columns: 100, rows: 40 }, { columns: 250, rows: 65 }, { columns: 37, rows: 9 }]
const DIMS = [dimFor('dark', 0), dimFor('dark', 0.7), dimFor('light', 0), dimFor('light', 0.7), dimFor('dark', 0.5)]
const TIMES = [0, 0.31, 4.7, 19.9]

const frames: { name: string; cells: string }[] = []

for (const [name, piece] of Object.entries(PIECES)) {
  const renderer = rendererFor(piece)

  for (const area of AREAS) {
    for (const size of [renderer.wallpaper(area.columns, area.rows), renderer.band(area.columns, area.rows)]) {
      for (const dim of DIMS) {
        for (const t of TIMES) {
          if (size !== undefined) {
            frames.push({ name, cells: renderer.cells(t, size, dim) })
          }
        }
      }
    }
  }
}

if (mode === 'record') {
  Deno.writeTextFileSync(file, JSON.stringify(frames))
  console.log(`recorded ${frames.length} frames to ${file}`)
} else if (mode === 'check') {
  const golden: { name: string; cells: string }[] = JSON.parse(Deno.readTextFileSync(file))
  const different = golden.filter((frame, i) => frame.cells !== frames[i]?.cells)
  const isSame = different.length === 0 && golden.length === frames.length
  console.log(isSame ? `identical: ${frames.length} frames` : `DIFFERENT: ${different.length} of ${golden.length} frames (${[...new Set(different.map(frame => frame.name))].join(', ')})`)
  Deno.exit(isSame ? 0 : 1)
} else {
  console.error('usage: golden.ts record|check [file]')
  Deno.exit(2)
}
