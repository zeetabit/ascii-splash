import { rng } from './vendor/ascii-magic/lib/kit.js'
import * as vendored from './vendor/ascii-magic/pieces/matrix-rain.js'
import { blendHex, canvasCells, canvasStore, putCell, TILE_PHASE, tiledSizes, typedMeta, type Canvas, type Dim, type Renderer } from './splash'

const meta = typedMeta(vendored.meta)

export const FILM_GLYPHS = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔ0123456789:=*+Z'

const GLYPH_CODES = Uint16Array.from([...FILM_GLYPHS], glyph => glyph.charCodeAt(0))
const PALETTE_KEYS = '0123456789abcde'
const SEED = 42
const DROPS_PER_COLUMN = 2
const BACKGROUND_KEY = 1
const ACCENT_KEY = 2
const TRAIL_KEYS = 13
const HEAD_KEY = 14
const BACKGROUND_FLICKER = 2
const TRAIL_FLICKER = 3
const HEAD_FLICKER = 14

type Drop = { x: number; speed: number; len: number; off: number; gap: number }

type Layer = { slow: number; glyphs: Uint16Array; keys: Uint8Array }

const { cols, rows } = meta

const makeDrops = (): Drop[] => {
  const random = rng(SEED)
  const drops: Drop[] = []

  for (let x = 0; x < cols; x++) {
    for (let k = 0; k < DROPS_PER_COLUMN; k++) {
      drops.push({ x, speed: 6 + random() * 14, len: 10 + Math.floor(random() * 20), off: random() * 200, gap: Math.floor(random() * 24) })
    }
  }

  return drops
}

const glyphAt = (x: number, y: number, seed: number): number => {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)

  return GLYPH_CODES[((h ^ (h >>> 16)) >>> 0) % GLYPH_CODES.length] ?? 0
}

const paintBackground = (layer: Layer, slow: number) => {
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      layer.glyphs[x + y * cols] = glyphAt(x, y, slow + ((x * 7) % 5))
      layer.keys[x + y * cols] = (x * 3 + y) % 4 === 0 ? ACCENT_KEY : BACKGROUND_KEY
    }
  }

  layer.slow = slow
}

const paintDrops = (drops: readonly Drop[], t: number, glyphs: Uint16Array, keys: Uint8Array) => {
  const headSeed = Math.floor(t * HEAD_FLICKER)
  const trailSeed = Math.floor(t * TRAIL_FLICKER)

  for (const drop of drops) {
    const head = Math.floor((t * drop.speed + drop.off) % (rows + drop.len + drop.gap))

    for (let i = Math.max(0, head - rows + 1); i < drop.len && head - i >= 0; i++) {
      const y = head - i
      const at = drop.x + y * cols
      glyphs[at] = glyphAt(drop.x, y, (i === 0 ? headSeed : trailSeed) + i)
      keys[at] = i === 0 ? HEAD_KEY : Math.max(ACCENT_KEY, Math.min(TRAIL_KEYS, Math.floor((1 - i / drop.len) * TRAIL_KEYS)))
    }
  }
}

export const rainRenderer = (): Renderer => {
  const drops = makeDrops()
  const layers = new Map<string, Layer>()
  const colorTables = new WeakMap<Canvas, Uint32Array>()
  const canvasFor = canvasStore()
  const glyphs = new Uint16Array(cols * rows)
  const keys = new Uint8Array(cols * rows)
  const colorsFor = (canvas: Canvas, dim: Dim) => {
    const table = colorTables.get(canvas) ?? Uint32Array.from(PALETTE_KEYS, key => blendHex(meta.palette[key] ?? '#000000', dim))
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
          const slow = Math.floor(tileT * BACKGROUND_FLICKER)
          const key = `${x}:${y}`
          const layer = layers.get(key) ?? { slow: Number.NaN, glyphs: new Uint16Array(cols * rows), keys: new Uint8Array(cols * rows) }
          layers.set(key, layer)

          if (layer.slow !== slow) {
            paintBackground(layer, slow)
          }

          glyphs.set(layer.glyphs)
          keys.set(layer.keys)
          paintDrops(drops, tileT, glyphs, keys)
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
