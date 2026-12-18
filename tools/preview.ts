import { pickPiece } from '../hooks/piece.ts'
import { NO_DIM, rendererFor, type Size } from '../hooks/splash.ts'
import { cellsToHtml, FONT } from './cells.ts'

const [file = 'docs/preview.gif', chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'] = Deno.args
const SCENES = ['matrix', 'snowfall', 'aurora', 'acropolis']
const COLUMNS = 120
const ROWS = 34
const CELL = { width: 8, height: 16 }
const PAGE = { width: COLUMNS * CELL.width, height: ROWS * CELL.height }
const GIF = { width: 960, height: 540 }
const FPS = 12
const SECONDS_PER_SCENE = 2.5
const SPEED = 0.3

const run = async (command: string, args: string[], output?: string) => {
  const { code, stderr } = await new Deno.Command(command, { args, stdout: 'null', stderr: 'piped' }).output()
  const isWritten = output !== undefined && (await Deno.stat(output).catch(() => undefined))?.size

  if (code !== 0 && !isWritten) {
    throw new Error(`${command} failed: ${new TextDecoder().decode(stderr)}`)
  }
}

const page = (art: string, label: string) => `<!doctype html>
<meta charset="utf-8">
<style>
  html, body { margin: 0; width: ${PAGE.width}px; height: ${PAGE.height}px; overflow: hidden; background: #0b0d10 }
  span, b { position: absolute }
  span { text-align: center; font: 600 ${CELL.height * 0.8}px ${FONT} }
  label { position: absolute; right: 16px; bottom: 14px; padding: 4px 12px; border-radius: 12px; background: rgba(11, 13, 16, 0.85); color: #e8ece8; font: 600 15px Menlo, monospace }
</style>
${art}<label>ascii-splash · ${label}</label>
`

const frames = await Deno.makeTempDir({ prefix: 'ascii-splash-preview-' })
let index = 0

for (const scene of SCENES) {
  const renderer = rendererFor(pickPiece(scene, 0))
  const size: Size = renderer.wallpaper(COLUMNS, ROWS) ?? { columns: COLUMNS, rows: ROWS }
  const grid = {
    columns: size.columns,
    ...CELL,
    left: Math.floor((COLUMNS - size.columns) / 2) * CELL.width,
    top: Math.floor((ROWS - size.rows) / 2) * CELL.height,
  }

  for (let frame = 0; frame < FPS * SECONDS_PER_SCENE; frame++) {
    const name = `${frames}/frame-${String(index++).padStart(3, '0')}`
    await Deno.writeTextFile(`${name}.html`, page(cellsToHtml(renderer.cells((frame / FPS) * SPEED, size, NO_DIM), grid), scene))
    await run(chrome, ['--headless', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${frames}/profile`, `--window-size=${PAGE.width},${PAGE.height}`, `--screenshot=${name}.png`, `file://${name}.html`], `${name}.png`)
  }
}

const crop = `crop=${GIF.width}:${GIF.height}:0:${(PAGE.height - GIF.height) / 2}`
const palette = 'split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle'
await run('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', `${frames}/frame-%03d.png`, '-vf', `${crop},${palette}`, '-loop', '0', file])
await Deno.remove(frames, { recursive: true })
console.log(file)
