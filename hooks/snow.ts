import { clamp, fbm, KEYS, noise2, rng, TAU } from './vendor/ascii-magic/lib/kit.js'
import * as vendored from './vendor/ascii-magic/pieces/snowfall.js'
import { blendHex, canvasCells, canvasStore, putCell, TILE_PHASE, tiledSizes, typedMeta, type Canvas, type Dim, type Renderer } from './splash'

const meta = typedMeta(vendored.meta)

const SKY = 0
const MTN = 12
const PINE = 18
const SNOW = 22
const FLAKE = 30
const SEED = 23
const PINE_COUNT = 16
const PILE_PERIOD = 40
const SHADES = '░▒▓'
const LOW = ' ▁▂▃▄▅▆▇█'
const UNSET = 0

const code = (glyph: string): number => glyph.charCodeAt(0)

const [FULL, DARK, PEAK, SNOWCAP, LEFT, RIGHT, SPARKLE] = ['█', '▓', '▲', '▀', '/', '\\', '*'].map(code) as [number, number, number, number, number, number, number]

type Flake = { x: number; y: number; phase: number; speed: number; glyph: number }

type Layer = { fall: number; sway: number; key: number; flakes: Flake[] }

type Scene = { glyphs: Uint16Array; keys: Uint8Array; pileNoise: Float64Array; base: Float64Array; pileShape: Float64Array; layers: Layer[] }

const { cols, rows } = meta

const makeScene = (): Scene => {
  const random = rng(SEED)
  const glyphs = new Uint16Array(cols * rows)
  const keys = new Uint8Array(cols * rows)
  const put = (x: number, y: number, glyph: number, key: number) => {
    if (x >= 0 && y >= 0 && x < cols && y < rows) {
      glyphs[x + y * cols] = glyph
      keys[x + y * cols] = key
    }
  }
  const ridge = Array.from({ length: cols }, (_, x) => 10 + Math.floor(fbm(x * 0.03, 1, 4, 3) * 9))
  const pines = Array.from({ length: PINE_COUNT }, (_, i) => ({ x: Math.floor(((i + 0.5) * cols) / PINE_COUNT + (random() - 0.5) * 4), h: 5 + Math.floor(random() * 7) }))
  const layers = [
    { n: 140, fall: 2.2, sway: 0.6, glyphs: '·.', key: FLAKE },
    { n: 70, fall: 4.5, sway: 1.4, glyphs: '•*', key: FLAKE + 1 },
    { n: 32, fall: 8, sway: 2.4, glyphs: '●*', key: FLAKE + 2 },
  ].map(({ n, fall, sway, glyphs: pair, key }) => ({
    fall,
    sway,
    key,
    flakes: Array.from({ length: n }, () => {
      const [x, y, phase, speed] = [random() * cols, random() * (rows + 2), random() * TAU, 0.5 + random()]

      return { x, y, phase, speed, glyph: code(pair[Math.sin(phase * 7) > 0.3 ? 1 : 0] ?? ' ') }
    }),
  }))

  for (let x = 0; x < cols; x++) {
    for (let y = ridge[x] ?? rows; y < rows; y++) {
      const isCap = y - (ridge[x] ?? 0) < 2 + noise2(x * 0.3, 1) * 2
      put(x, y, isCap ? FULL : DARK, MTN + (isCap ? 5 : Math.min(4, Math.floor(noise2(x * 0.2, y * 0.4, 2) * 4))))
    }
  }

  const ground = rows - 4

  for (const pine of pines) {
    for (let k = 0; k < pine.h + 1; k++) {
      const y = ground - pine.h + k
      const half = Math.floor(k * 0.6 - (k % 3) * 0.4)

      for (let dx = -half; dx <= half; dx++) {
        const isEdge = dx === -half || dx === half
        const isSnowy = isEdge && k % 3 === 2
        const glyph = k === 0 ? PEAK : isSnowy ? SNOWCAP : isEdge ? (dx < 0 ? LEFT : RIGHT) : DARK
        put(pine.x + dx, y, glyph, isSnowy ? SNOW + 6 : PINE + Math.min(3, 1 + (dx > 0 ? 1 : 0) + (k % 3 === 0 ? 1 : 0)))
      }
    }
  }

  return {
    glyphs,
    keys,
    pileNoise: Float64Array.from({ length: cols * rows }, (_, at) => noise2((at % cols) * 0.4, Math.floor(at / cols) * 0.9, 5)),
    base: Float64Array.from({ length: cols }, (_, x) => 3.2 + fbm(x * 0.05, 7, 3, 2) * 3),
    pileShape: Float64Array.from({ length: cols }, (_, x) => 1 + 3 * fbm(x * 0.07, 3, 3, 4)),
    layers,
  }
}

const paintSky = (scene: Scene, t: number, glyphs: Uint16Array, keys: Uint8Array) => {
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const at = x + y * cols

      if (scene.glyphs[at] !== UNSET) {
        glyphs[at] = scene.glyphs[at] ?? UNSET
        keys[at] = scene.keys[at] ?? UNSET
        continue
      }

      const v = clamp(0.2 + (y / rows) * 0.55 + (fbm(x * 0.03 + t * 0.03, y * 0.12, 3, 1) - 0.5) * 0.7)
      glyphs[at] = SHADES.charCodeAt(Math.min(2, Math.floor(v * 3.2)))
      keys[at] = SKY + Math.min(11, Math.floor(v * 12))
    }
  }
}

const paintPiles = (scene: Scene, t: number, heights: Float64Array, glyphs: Uint16Array, keys: Uint8Array) => {
  const pile = 0.5 - 0.5 * Math.cos((TAU * t) / PILE_PERIOD)
  const sparkle = Math.floor(t * 3)

  for (let x = 0; x < cols; x++) {
    const height = (scene.base[x] ?? 0) + pile * (scene.pileShape[x] ?? 0)
    heights[x] = height
    const top = rows - height
    const surface = Math.floor(top)

    for (let y = surface + 1; y < rows; y++) {
      const at = x + y * cols
      const v = clamp(0.95 - (y - top) * 0.1 + ((scene.pileNoise[at] ?? 0) - 0.5) * 0.4)
      glyphs[at] = v > 0.5 ? FULL : DARK
      keys[at] = SNOW + Math.min(7, Math.floor(v * 8))
    }

    if (surface >= 0 && surface < rows) {
      glyphs[x + surface * cols] = LOW.charCodeAt(Math.max(1, Math.min(8, Math.round((1 - (top - surface)) * 8))))
      keys[x + surface * cols] = SNOW + 7
    }

    if (noise2(x * 1.3, sparkle, 9) > 0.86 && surface + 1 >= 0 && surface + 1 < rows) {
      glyphs[x + (surface + 1) * cols] = SPARKLE
      keys[x + (surface + 1) * cols] = FLAKE + 2
    }
  }
}

const paintFlakes = (scene: Scene, t: number, heights: Float64Array, glyphs: Uint16Array, keys: Uint8Array) => {
  for (const layer of scene.layers) {
    for (const flake of layer.flakes) {
      const y = ((flake.y + t * layer.fall * flake.speed) % (rows + 2)) - 1
      const drift = (flake.x + t * 1.2 * flake.speed + Math.sin(t * 0.9 * flake.speed + flake.phase) * layer.sway) % cols
      const x = Math.floor(drift < 0 ? drift + cols : drift)
      const row = Math.floor(y)

      if (y >= rows - (heights[x] ?? 0) - 0.3 || row < 0 || row >= rows || x < 0 || x >= cols) {
        continue
      }

      glyphs[x + row * cols] = flake.glyph
      keys[x + row * cols] = layer.key
    }
  }
}

export const snowRenderer = (): Renderer => {
  const scene = makeScene()
  const colorTables = new WeakMap<Canvas, Uint32Array>()
  const canvasFor = canvasStore()
  const glyphs = new Uint16Array(cols * rows)
  const keys = new Uint8Array(cols * rows)
  const heights = new Float64Array(cols)
  const paletteKeys = Object.keys(meta.palette)
  const colorsFor = (canvas: Canvas, dim: Dim) => {
    const table = colorTables.get(canvas) ?? Uint32Array.from(paletteKeys, (_, i) => blendHex(meta.palette[KEYS[i] ?? ''] ?? '#000000', dim))
    colorTables.set(canvas, table)

    return table
  }

  return {
    fps: meta.fps,
    isTiled: true,
    ...tiledSizes(meta),
    cells: (t, size, dim) => {
      const canvas = canvasFor(size, dim)
      const colors = colorsFor(canvas, dim)

      for (let y = 0; y * rows < size.rows; y++) {
        for (let x = 0; x * cols < size.columns; x++) {
          const tileT = t + x * TILE_PHASE.x + y * TILE_PHASE.y
          paintSky(scene, tileT, glyphs, keys)
          paintPiles(scene, tileT, heights, glyphs, keys)
          paintFlakes(scene, tileT, heights, glyphs, keys)
          const lines = Math.min(rows, size.rows - y * rows)
          const columns = Math.min(cols, size.columns - x * cols)

          for (let line = 0; line < lines; line++) {
            const rowCell = (y * rows + line) * size.columns + x * cols

            for (let local = 0; local < columns; local++) {
              const at = local + line * cols
              putCell(canvas, rowCell + local, glyphs[at] ?? 0, colors[keys[at] ?? 0])
            }
          }
        }
      }

      return canvasCells(canvas)
    },
  }
}
