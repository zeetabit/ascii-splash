import { pickPiece } from '../hooks/piece.ts'
import { NO_DIM, rendererFor } from '../hooks/splash.ts'

const [file = '/tmp/ascii-splash-icon.html', time = '6'] = Deno.args
const SIDE = 1024
const GRID = 32
const CELL = SIDE / GRID
const DEFAULT_COLOR = 0x01000000
const PROMPT = [
  'XX..............',
  '.XX.............',
  '..XX............',
  '...XX...........',
  '....XX..........',
  '...XX...........',
  '..XX............',
  '.XX......XXXXXXX',
  'XX.......XXXXXXX',
]
const PROMPT_LEFT = (GRID - PROMPT[0].length) / 2
const PROMPT_TOP = Math.floor((GRID - PROMPT.length) / 2)
const PANEL = { left: PROMPT_LEFT - 3, top: PROMPT_TOP - 3, width: PROMPT[0].length + 6, height: PROMPT.length + 6 }

const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`

const words = new Uint32Array(Uint8Array.from(atob(rendererFor(pickPiece('matrix', 0)).cells(Number(time), { columns: GRID, rows: GRID }, NO_DIM)), c => c.charCodeAt(0)).buffer)

const glyphs = Array.from({ length: GRID * GRID }, (_, cell) => {
  const [point, ink] = [words[cell * 3], words[cell * 3 + 1]]

  if (point === undefined || ink === undefined || ink === DEFAULT_COLOR || point === 0x20) {
    return ''
  }

  const [x, y] = [cell % GRID, Math.floor(cell / GRID)]

  return `<span style="left:${x * CELL}px;top:${y * CELL}px;color:${hex(ink)}">${String.fromCodePoint(point)}</span>`
}).join('')

const pixels = PROMPT.flatMap((row, y) =>
  [...row].map((mark, x) => (mark === 'X' ? `<i style="left:${(PROMPT_LEFT + x) * CELL}px;top:${(PROMPT_TOP + y) * CELL}px"></i>` : '')),
).join('')

const html = `<!doctype html>
<meta charset="utf-8">
<style>
  html, body { margin: 0; width: ${SIDE}px; height: ${SIDE}px; overflow: hidden; background: #050a06 }
  #art { position: relative; width: ${SIDE}px; height: ${SIDE}px }
  span { position: absolute; width: ${CELL}px; height: ${CELL}px; line-height: ${CELL}px; text-align: center; font: 600 ${CELL * 0.82}px 'Hiragino Sans', Menlo, monospace }
  #panel { position: absolute; left: ${PANEL.left * CELL}px; top: ${PANEL.top * CELL}px; width: ${PANEL.width * CELL}px; height: ${PANEL.height * CELL}px; background: rgba(3, 8, 4, 0.9); border-radius: ${CELL}px; box-shadow: 0 0 ${CELL * 2}px ${CELL}px rgba(3, 8, 4, 0.85) }
  i { position: absolute; width: ${CELL - 4}px; height: ${CELL - 4}px; margin: 2px; background: #eafff0; box-shadow: 0 0 ${CELL * 0.6}px #3dff7a }
</style>
<div id="art">${glyphs}<div id="panel"></div>${pixels}</div>
`

await Deno.writeTextFile(file, html)
console.log(file)
