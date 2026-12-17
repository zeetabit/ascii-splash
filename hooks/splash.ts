export type Frame = { text: string; color: string; palette?: Record<string, string> }

export type PieceMeta = { cols: number; rows: number; fps: number; cell?: string; palette: Record<string, string> }

export type Piece = {
  meta: PieceMeta
  create: () => (t: number) => Frame | string
  keep?: Keep
  render?: () => Renderer
}

export const typedMeta = (meta: Omit<PieceMeta, 'palette'> & { palette: object }): PieceMeta => ({ ...meta, palette: meta.palette as Record<string, string> })

export type Keep = { top: number; bottom: number }

export type Crop = { x: number; y: number; width: number; height: number }

export type Size = { columns: number; rows: number; crop?: Crop }

export type Dim = { amount: number; toward: 0 | 255 }

export const FPS = 15

export const NO_DIM: Dim = { amount: 0, toward: 0 }

export const dimFor = (theme: unknown, amount: number): Dim => ({ amount, toward: String(theme).startsWith('light') ? 255 : 0 })

const MIN_COLUMNS = 24
const MIN_KEPT_WIDTH = 0.65
const DEFAULT_KEEP: Keep = { top: 0.175, bottom: 0.825 }
const DEFAULT_COLOR = 0x01000000
const UPPER_HALF = 0x2580
const LOWER_HALF = 0x2584
const SPACE = 0x20
const INK: Record<string, number> = { '▁': 0.14, '▂': 0.26, '▃': 0.38, '▄': 0.51, '▅': 0.64, '▆': 0.76, '▇': 0.88, '█': 1 }

type Rgb = readonly [number, number, number]

export const fitSize = (meta: Piece['meta'], columns: number, rows: number): Size | undefined => {
  const byWidth = Math.min(meta.cols, columns)
  const fitted = Math.round((byWidth * meta.rows) / meta.cols / 2) <= rows
    ? { columns: byWidth, rows: Math.round((byWidth * meta.rows) / meta.cols / 2) }
    : { columns: Math.round((rows * 2 * meta.cols) / meta.rows), rows }

  return fitted.columns >= MIN_COLUMNS && fitted.rows > 0 ? fitted : undefined
}

export const coverSize = (meta: Piece['meta'], columns: number, rows: number, keep = DEFAULT_KEEP): Size | undefined => {
  const aspect = columns / (rows * 2)
  const isWider = aspect >= meta.cols / meta.rows
  const kept = Math.ceil((keep.bottom - keep.top) * meta.rows)
  const width = isWider ? meta.cols : Math.min(meta.cols, Math.max(Math.round(meta.rows * aspect), Math.ceil(meta.cols * MIN_KEPT_WIDTH)))
  const height = isWider ? Math.min(meta.rows, Math.max(Math.round(meta.cols / aspect), kept)) : meta.rows
  const size = isWider
    ? { columns: Math.min(columns, Math.round((rows * 2 * width) / height)), rows }
    : { columns, rows: Math.min(rows, Math.round((columns * height) / width / 2)) }
  const centre = ((keep.top + keep.bottom) / 2) * meta.rows
  const y = Math.min(meta.rows - height, Math.max(0, Math.round(centre - height / 2)))

  return size.columns >= MIN_COLUMNS && size.rows > 0 ? { ...size, crop: { x: Math.floor((meta.cols - width) / 2), y, width, height } } : undefined
}

const toRgb = (hex: string): Rgb => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]

const NEWLINE = 0x0a
const BLANK_KEY = 0x20
const DEFAULT_INK = Math.min(1, 0.8 * 1.25)
const INK_BY_CODE = new Map(Object.entries(INK).map(([glyph, ink]) => [glyph.codePointAt(0) ?? 0, Math.min(1, ink * 1.25)]))

type Pixels = { width: number; height: number; firstWidth: number; rgb: Float64Array; inked: Uint8Array }

const paletteColors = new WeakMap<Record<string, string>, Map<number, Rgb>>()

const colorsOf = (palette: Record<string, string>): Map<number, Rgb> => {
  const cached = paletteColors.get(palette) ?? new Map(Object.entries(palette).filter(([key]) => [...key].length === 1).map(([key, hex]) => [key.codePointAt(0) ?? 0, toRgb(hex)]))
  paletteColors.set(palette, cached)

  return cached
}

const pointWidth = (point: number): number => (point > MAX_BMP ? 2 : 1)

let scratch: Pixels = { width: 0, height: 0, firstWidth: 0, rgb: new Float64Array(0), inked: new Uint8Array(0) }

const pixels = (frame: Frame, palette: Record<string, string>): Pixels => {
  const colors = colorsOf(palette)
  const { text, color } = frame
  let width = 0
  let height = 1
  let run = 0

  for (let i = 0; i < color.length; i++) {
    if (color.charCodeAt(i) === NEWLINE) {
      width = Math.max(width, run)
      height++
      run = 0
    } else {
      run++
    }
  }

  width = Math.max(width, run)
  const cells = width * height

  if (scratch.inked.length < cells) {
    scratch = { ...scratch, rgb: new Float64Array(cells * 3), inked: new Uint8Array(cells) }
  }

  const { rgb, inked } = scratch
  inked.fill(0, 0, cells)
  let firstWidth = 0
  let ti = 0
  let isTextRowOpen = true

  for (let ci = 0, y = 0, x = 0; ci <= color.length; ) {
    const point = ci < color.length ? (color.codePointAt(ci) ?? 0) : NEWLINE

    if (point === NEWLINE) {
      firstWidth = y === 0 ? x : firstWidth

      while (ti < text.length && text.charCodeAt(ti) !== NEWLINE) {
        ti++
      }

      ti++
      isTextRowOpen = ti <= text.length
      y++
      x = 0
      ci++
      continue
    }

    const glyph = isTextRowOpen && ti < text.length && text.charCodeAt(ti) !== NEWLINE ? (text.codePointAt(ti) ?? 0) : undefined
    ti += glyph === undefined ? 0 : pointWidth(glyph)
    const value = point === BLANK_KEY ? undefined : colors.get(point)

    if (value !== undefined) {
      const ink = glyph === undefined ? DEFAULT_INK : (INK_BY_CODE.get(glyph) ?? DEFAULT_INK)
      const at = y * width + x
      rgb[at * 3] = value[0] * ink
      rgb[at * 3 + 1] = value[1] * ink
      rgb[at * 3 + 2] = value[2] * ink
      inked[at] = 1
    }

    x++
    ci += pointWidth(point)
  }

  scratch = { ...scratch, width, height, firstWidth }

  return scratch
}

const average = (source: Pixels, dim: Dim, x0: number, x1: number, y0: number, y1: number): number => {
  const { width, height, rgb, inked: isInked } = source
  let r = 0
  let g = 0
  let b = 0
  let inked = 0
  const total = (y1 - y0) * (x1 - x0)

  for (let y = y0; y < y1 && y < height; y++) {
    for (let x = Math.max(0, x0); x < x1 && x < width; x++) {
      const at = y * width + x

      if (y >= 0 && isInked[at] === 1) {
        r += rgb[at * 3] ?? 0
        g += rgb[at * 3 + 1] ?? 0
        b += rgb[at * 3 + 2] ?? 0
        inked++
      }
    }
  }

  const blend = (sum: number) => Math.round((sum / inked) * (1 - dim.amount) + dim.toward * dim.amount)

  return inked * 2 < total ? DEFAULT_COLOR : (blend(r) << 16) | (blend(g) << 8) | blend(b)
}

const BASE64 = new TextEncoder().encode('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/')
const PAD = 0x3d
const ASCII = new TextDecoder()

const encode = (words: Uint32Array): string => {
  const bytes = new Uint8Array(words.buffer)
  const out = new Uint8Array(Math.ceil(bytes.length / 3) * 4)
  const whole = bytes.length - (bytes.length % 3)
  let at = 0

  for (let i = 0; i < whole; i += 3) {
    const n = ((bytes[i] ?? 0) << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
    out[at++] = BASE64[n >> 18] ?? PAD
    out[at++] = BASE64[(n >> 12) & 63] ?? PAD
    out[at++] = BASE64[(n >> 6) & 63] ?? PAD
    out[at++] = BASE64[n & 63] ?? PAD
  }

  if (whole < bytes.length) {
    const n = ((bytes[whole] ?? 0) << 16) | ((bytes[whole + 1] ?? 0) << 8)
    out[at++] = BASE64[n >> 18] ?? PAD
    out[at++] = BASE64[(n >> 12) & 63] ?? PAD
    out[at++] = whole + 1 < bytes.length ? (BASE64[(n >> 6) & 63] ?? PAD) : PAD
    out[at] = PAD
  }

  return ASCII.decode(out)
}

export const toCells = (drawn: Frame | string, meta: Piece['meta'], size: Size, dim = NO_DIM): string => {
  const frame = typeof drawn === 'string' ? { text: drawn, color: '' } : drawn
  const source = pixels(frame, frame.palette ?? meta.palette)
  const { x, y, width, height } = size.crop ?? { x: 0, y: 0, width: source.firstWidth, height: source.height }
  const words = new Uint32Array(size.columns * size.rows * 3)
  const span = (index: number, cells: number, offset: number, length: number): [number, number] => {
    const start = offset + Math.floor((index * length) / cells)

    return [start, Math.max(start + 1, offset + Math.floor(((index + 1) * length) / cells))]
  }

  for (let row = 0; row < size.rows; row++) {
    const top = span(row * 2, size.rows * 2, y, height)
    const bottom = span(row * 2 + 1, size.rows * 2, y, height)

    for (let column = 0; column < size.columns; column++) {
      const [x0, x1] = span(column, size.columns, x, width)
      const upper = average(source, dim, x0, x1, ...top)
      const lower = average(source, dim, x0, x1, ...bottom)
      const cell = upper === DEFAULT_COLOR && lower === DEFAULT_COLOR
        ? [SPACE, DEFAULT_COLOR, DEFAULT_COLOR]
        : upper === DEFAULT_COLOR
          ? [LOWER_HALF, lower, DEFAULT_COLOR]
          : [UPPER_HALF, upper, lower]
      words.set(cell, (row * size.columns + column) * 3)
    }
  }

  return encode(words)
}

export type Renderer = {
  fps: number
  isTiled: boolean
  wallpaper: (columns: number, rows: number) => Size | undefined
  band: (columns: number, rows: number) => Size | undefined
  cells: (t: number, size: Size, dim: Dim) => string
}

export const TILE_PHASE = { x: 7.31, y: 3.17 }
const MAX_BMP = 0xffff

const DARK_TINT_CHROMA = 96
const DARK_LIGHTNESS = 128

const tintDark = (rgb: Rgb): Rgb => {
  const [max, min] = [Math.max(...rgb), Math.min(...rgb)]
  const chroma = max - min

  if (max >= DARK_LIGHTNESS || chroma === 0 || chroma >= DARK_TINT_CHROMA) {
    return rgb
  }

  const [r, g, b] = rgb.map(value => Math.min(255, min + ((value - min) * DARK_TINT_CHROMA) / chroma))

  return [r ?? 0, g ?? 0, b ?? 0]
}

const flipLightness = ([r, g, b]: Rgb): Rgb => {
  const shift = 255 - Math.max(r, g, b) - Math.min(r, g, b)

  return tintDark([r + shift, g + shift, b + shift])
}

export const blendHex = (hex: string, dim: Dim): number => {
  const rgb = dim.toward === 255 ? flipLightness(toRgb(hex)) : toRgb(hex)
  const [r, g, b] = rgb.map(value => Math.round(value * (1 - dim.amount) + dim.toward * dim.amount))

  return ((r ?? 0) << 16) | ((g ?? 0) << 8) | (b ?? 0)
}

const isDrawable = (point: number): boolean => point > SPACE && point <= MAX_BMP && (point < 0xd800 || point > 0xdfff)

const pictureRenderer = (piece: Piece): Renderer => {
  const draw = piece.create()

  return {
    fps: piece.meta.fps,
    isTiled: false,
    wallpaper: (columns, rows) => coverSize(piece.meta, columns, rows, piece.keep),
    band: (columns, rows) => fitSize(piece.meta, columns, rows),
    cells: (t, size, dim) => toCells(draw(t), piece.meta, size, dim),
  }
}

const CELL_BYTES = 12
const CELL_CHARS = 16
const MAX_CANVASES = 4

export type Canvas = { words: Uint32Array; out: Uint8Array; colors: Map<object, Map<string, number>> }

const encodeCell = (words: Uint32Array, out: Uint8Array, cell: number) => {
  const bytes = new Uint8Array(words.buffer, cell * CELL_BYTES, CELL_BYTES)
  let at = cell * CELL_CHARS

  for (let i = 0; i < CELL_BYTES; i += 3) {
    const n = ((bytes[i] ?? 0) << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
    out[at++] = BASE64[n >> 18] ?? PAD
    out[at++] = BASE64[(n >> 12) & 63] ?? PAD
    out[at++] = BASE64[(n >> 6) & 63] ?? PAD
    out[at++] = BASE64[n & 63] ?? PAD
  }
}

export const canvasStore = () => {
  const canvases = new Map<string, Canvas>()

  return (size: Size, dim: Dim): Canvas => {
    const key = `${size.columns}x${size.rows}:${dim.amount}:${dim.toward}`
    const cells = size.columns * size.rows
    const canvas = canvases.get(key) ?? { words: new Uint32Array(cells * 3).fill(0xffffffff), out: new Uint8Array(cells * CELL_CHARS), colors: new Map() }
    canvases.delete(key)
    canvases.set(key, canvas)

    if (canvases.size > MAX_CANVASES) {
      canvases.delete(canvases.keys().next().value ?? '')
    }

    return canvas
  }
}

export const putCell = (canvas: Canvas, cell: number, point: number, color: number | undefined) => {
  const isInked = color !== undefined && isDrawable(point)
  const glyph = isInked ? point : SPACE
  const ink = isInked ? color : DEFAULT_COLOR
  const { words, out } = canvas
  const at = cell * 3

  if (words[at] !== glyph || words[at + 1] !== ink || words[at + 2] !== DEFAULT_COLOR) {
    words[at] = glyph
    words[at + 1] = ink
    words[at + 2] = DEFAULT_COLOR
    encodeCell(words, out, cell)
  }
}

export const canvasCells = (canvas: Canvas): string => ASCII.decode(canvas.out)

export const tiledSizes = (meta: Piece['meta']): Pick<Renderer, 'wallpaper' | 'band'> => ({
  wallpaper: (columns, rows) => (columns >= MIN_COLUMNS && rows > 0 ? { columns, rows } : undefined),
  band: (columns, rows) => (columns >= MIN_COLUMNS && rows > 0 ? { columns, rows: Math.min(meta.rows, rows) } : undefined),
})

const glyphRenderer = (piece: Piece): Renderer => {
  const { meta } = piece
  const draws = new Map<string, (t: number) => Frame | string>()
  const canvasFor = canvasStore()
  const colorsOf = (canvas: Canvas, palette: Record<string, string>, dim: Dim) => {
    const cached = canvas.colors.get(palette) ?? new Map<string, number>()
    canvas.colors.set(palette, cached)

    return (key: string) => {
      const hex = key === ' ' ? undefined : palette[key]
      const color = hex === undefined ? undefined : (cached.get(key) ?? blendHex(hex, dim))

      if (color !== undefined) {
        cached.set(key, color)
      }

      return color
    }
  }

  return {
    fps: meta.fps,
    isTiled: true,
    ...tiledSizes(meta),
    cells: (t, size, dim) => {
      const canvas = canvasFor(size, dim)

      for (let y = 0; y * meta.rows < size.rows; y++) {
        for (let x = 0; x * meta.cols < size.columns; x++) {
          const key = `${x}:${y}`
          const draw = draws.get(key) ?? piece.create()
          draws.set(key, draw)
          const drawn = draw(t + x * TILE_PHASE.x + y * TILE_PHASE.y)
          const { text, color } = typeof drawn === 'string' ? { text: drawn, color: '' } : drawn
          const colorOf = colorsOf(canvas, (typeof drawn === 'string' ? undefined : drawn.palette) ?? meta.palette, dim)
          const lines = Math.min(meta.rows, size.rows - y * meta.rows)
          const columns = Math.min(meta.cols, size.columns - x * meta.cols)
          const isFixed = text.length === meta.rows * (meta.cols + 1) - 1 && color.length === text.length
          const glyphs = isFixed ? [] : text.split('\n').map(row => [...row])
          const keys = isFixed ? [] : color.split('\n').map(row => [...row])

          for (let line = 0; line < lines; line++) {
            const rowCell = (y * meta.rows + line) * size.columns + x * meta.cols
            const rowAt = line * (meta.cols + 1)

            for (let local = 0; local < columns; local++) {
              const point = isFixed ? text.charCodeAt(rowAt + local) : (glyphs[line]?.[local]?.codePointAt(0) ?? SPACE)
              const colorKey = isFixed ? color.charAt(rowAt + local) : (keys[line]?.[local] ?? ' ')
              putCell(canvas, rowCell + local, point, colorOf(colorKey))
            }
          }
        }
      }

      return canvasCells(canvas)
    },
  }
}

export const rendererFor = (piece: Piece): Renderer => piece.render?.() ?? (piece.meta.cell === 'square' ? pictureRenderer(piece) : glyphRenderer(piece))

const NO_DARK_STYLE = 'does not exist'

type Run = { exitCode: number; stdout: string; stderr: string } | undefined

type Scheme = 'light' | 'dark' | undefined

export type AppearanceProbe = { command: string[]; scheme: (run: Run) => Scheme }

export const schemeFromMacAppearance = (run: Run): Scheme =>
  run === undefined
    ? undefined
    : run.exitCode === 0 && run.stdout.trim() === 'Dark'
      ? 'dark'
      : run.exitCode !== 0 && run.stderr.includes(NO_DARK_STYLE)
        ? 'light'
        : undefined

const GNOME_LIGHT_SCHEMES = ['default', 'prefer-light']

export const schemeFromGnomeColorScheme = (run: Run): Scheme => {
  const value = run?.exitCode === 0 ? run.stdout.trim().replace(/^'|'$/g, '') : undefined

  return value === 'prefer-dark' ? 'dark' : value !== undefined && GNOME_LIGHT_SCHEMES.includes(value) ? 'light' : undefined
}

const WINDOWS_LIGHT_APPS = /AppsUseLightTheme\s+REG_DWORD\s+0x([0-9a-f]+)/i

export const schemeFromWindowsTheme = (run: Run): Scheme => {
  const match = run?.exitCode === 0 ? WINDOWS_LIGHT_APPS.exec(run.stdout) : null

  return match === null ? undefined : parseInt(match[1] ?? '', 16) === 0 ? 'dark' : 'light'
}

const WINDOWS_THEME_QUERY = ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', '/v', 'AppsUseLightTheme']

export const APPEARANCE_PROBES: Readonly<Record<string, AppearanceProbe>> = {
  macos: { command: ['/usr/bin/defaults', 'read', '-g', 'AppleInterfaceStyle'], scheme: schemeFromMacAppearance },
  linux: { command: ['gsettings', 'get', 'org.gnome.desktop.interface', 'color-scheme'], scheme: schemeFromGnomeColorScheme },
  windows: { command: ['reg', ...WINDOWS_THEME_QUERY], scheme: schemeFromWindowsTheme },
  wsl: { command: ['reg.exe', ...WINDOWS_THEME_QUERY], scheme: schemeFromWindowsTheme },
}
