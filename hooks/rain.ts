import { rng } from './vendor/ascii-magic/lib/kit.js'
import { meta } from './vendor/ascii-magic/pieces/matrix-rain.js'
import { blendHex, canvasCells, canvasStore, DEFAULT_COLOR, putCell, tiledSizes, type Canvas, type Dim, type Renderer } from './splash'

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
const COPY_SHIFT = 31
const MAX_TILES = 4

type Drop = { x: number; speed: number; len: number; off: number; gap: number }

type Tile = { height: number; drops: Drop[]; slow: number; background: Uint16Array; backgroundKeys: Uint8Array; glyphs: Uint16Array; keys: Uint8Array }

const { cols, rows } = meta

const tileHeightFor = (windowRows: number): number => Math.max(rows, windowRows)

export const tileColumnAt = (column: number): number => (column + Math.floor(column / cols) * COPY_SHIFT) % cols

const makeDrops = (height: number): Drop[] => {
  const random = rng(SEED)
  const perColumn = Math.max(DROPS_PER_COLUMN, Math.round((DROPS_PER_COLUMN * height) / rows))
  const drops: Drop[] = []

  for (let x = 0; x < cols; x++) {
    for (let k = 0; k < perColumn; k++) {
      drops.push({ x, speed: 6 + random() * 14, len: 10 + Math.floor(random() * 20), off: random() * 200, gap: Math.floor(random() * 24) })
    }
  }

  return drops
}

const makeTile = (height: number): Tile => ({
  height,
  drops: makeDrops(height),
  slow: Number.NaN,
  background: new Uint16Array(cols * height),
  backgroundKeys: new Uint8Array(cols * height),
  glyphs: new Uint16Array(cols * height),
  keys: new Uint8Array(cols * height),
})

const glyphAt = (x: number, y: number, seed: number): number => {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)

  return GLYPH_CODES[((h ^ (h >>> 16)) >>> 0) % GLYPH_CODES.length] ?? 0
}

const paintBackground = (tile: Tile, slow: number) => {
  for (let y = 0; y < tile.height; y++) {
    for (let x = 0; x < cols; x++) {
      tile.background[x + y * cols] = glyphAt(x, y, slow + ((x * 7) % 5))
      tile.backgroundKeys[x + y * cols] = (x * 3 + y) % 4 === 0 ? ACCENT_KEY : BACKGROUND_KEY
    }
  }

  tile.slow = slow
}

const paintDrops = (tile: Tile, t: number) => {
  const { height, glyphs, keys } = tile
  const headSeed = Math.floor(t * HEAD_FLICKER)
  const trailSeed = Math.floor(t * TRAIL_FLICKER)

  for (const drop of tile.drops) {
    const head = Math.floor((t * drop.speed + drop.off) % (height + drop.len + drop.gap))

    for (let i = Math.max(0, head - height + 1); i < drop.len && head - i >= 0; i++) {
      const y = head - i
      const at = drop.x + y * cols
      glyphs[at] = glyphAt(drop.x, y, (i === 0 ? headSeed : trailSeed) + i)
      keys[at] = i === 0 ? HEAD_KEY : Math.max(ACCENT_KEY, Math.min(TRAIL_KEYS, Math.floor((1 - i / drop.len) * TRAIL_KEYS)))
    }
  }
}

export const rainRenderer = (): Renderer => {
  const tiles = new Map<number, Tile>()
  const colorTables = new WeakMap<Canvas, Uint32Array>()
  const canvasFor = canvasStore()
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
      const { words } = canvas
      const height = tileHeightFor(size.rows)
      const tile = tiles.get(height) ?? makeTile(height)

      if (!tiles.has(height) && tiles.size >= MAX_TILES) {
        tiles.clear()
      }

      tiles.set(height, tile)
      const slow = Math.floor(t * BACKGROUND_FLICKER)

      if (tile.slow !== slow) {
        paintBackground(tile, slow)
      }

      tile.glyphs.set(tile.background)
      tile.keys.set(tile.backgroundKeys)
      paintDrops(tile, t)
      const { glyphs, keys } = tile
      const sources = Uint8Array.from({ length: size.columns }, (_, column) => tileColumnAt(column))

      for (let row = 0; row < size.rows; row++) {
        const rowCell = row * size.columns
        const rowAt = row * cols

        for (let column = 0; column < size.columns; column++) {
          const at = rowAt + (sources[column] ?? 0)
          const glyph = glyphs[at] ?? 0
          const ink = colors[keys[at] ?? 0]
          const word = (rowCell + column) * 3

          if (words[word] !== glyph || words[word + 1] !== ink || words[word + 2] !== DEFAULT_COLOR) {
            putCell(canvas, rowCell + column, glyph, ink)
          }
        }
      }

      return canvasCells(canvas)
    },
  }
}
