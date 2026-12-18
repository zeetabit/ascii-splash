import type { ConfigRow, SessionInfo } from 'claude-code'
import { expect, mock, test, type TestBody } from 'claude-code/testing'

import { pickPiece, PIECES } from './piece'
import { FILM_GLYPHS, tileColumnAt } from './rain'
import { coverSize, dimFor, fitSize, FPS, NO_DIM, rendererFor, schemeFromGnomeColorScheme, schemeFromMacAppearance, schemeFromWindowsTheme, toCells, type Piece } from './splash'
import * as vendoredRain from './vendor/ascii-magic/pieces/matrix-rain.js'
import * as vendoredSnowfall from './vendor/ascii-magic/pieces/snowfall.js'

const META = { cols: 192, rows: 108, fps: 15, cell: 'square', palette: { a: '#ff0000', b: '#0000ff' } }

const ACROPOLIS = { options: { splash: 'acropolis' } } as const

const start = async ($: Parameters<TestBody>[0], on: Parameters<TestBody>[1], turns: number) => {
  on('session.turns', () => ({ value: turns }))
  on('clock.now', () => ({ value: 1_000 }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
}

const band = (bodyColumns: number, rows = 60) =>
  ({
    plugin: 'ascii-splash',
    component: 'AbovePrompt',
    surface: 'terminal',
    viewport: { columns: bodyColumns, rows },
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: rows, bodyColumns, scroll: { offset: 0, bodyRows: rows }, view: {} },
  }) as const

test('the art fills the band width at the scene aspect, capped by height and the scene size', () => {
  expect(fitSize(META, 96, 40)).toEqual({ columns: 96, rows: 27 })
  expect(fitSize(META, 96, 20)).toEqual({ columns: 71, rows: 20 })
  expect(fitSize(META, 400, 200)).toEqual({ columns: 192, rows: 54 })
  expect(fitSize(META, 20, 40)).toBeUndefined()
})

const FRAME = { text: '██\n██\n  \n  ', color: 'ab\nab\n  \n  ' }

const decode = (cells: string) => [...new Uint32Array(Uint8Array.from(atob(cells), c => c.charCodeAt(0)).buffer)]

test('an empty cell keeps the terminal background, an inked one averages its pixels', () => {
  expect(decode(toCells(FRAME, { ...META, cols: 2, rows: 4 }, { columns: 1, rows: 2 }))).toEqual([0x2580, 0x800080, 0x800080, 0x20, 0x01000000, 0x01000000])
})

test('a dark theme dims toward black, a light one toward white, and the background stays the terminal own', () => {
  const dimmed = (theme: string) => decode(toCells(FRAME, { ...META, cols: 2, rows: 4 }, { columns: 1, rows: 2 }, dimFor(theme, 0.5)))

  expect(dimmed('dark')).toEqual([0x2580, 0x400040, 0x400040, 0x20, 0x01000000, 0x01000000])
  expect(dimmed('auto')).toEqual(dimmed('dark'))
  expect(dimmed('light-daltonized')).toEqual([0x2580, 0xbf80bf, 0xbf80bf, 0x20, 0x01000000, 0x01000000])
})

test('a fresh session shows the art sized to the band and follows a resize', ACROPOLIS, async ($, on) => {
  await start($, on, 0)

  const wide = await $.ui.mount(band(96))
  expect((await wide.find({ type: 'Raster' }))?.props).toMatchObject({ columns: 96, rows: 27 })
  await wide.unmount()

  const narrow = await $.ui.mount(band(64))
  expect((await narrow.find({ type: 'Raster' }))?.props).toMatchObject({ columns: 64, rows: 18 })
  await narrow.unmount()
})

test('the first prompt removes the art', async ($, on) => {
  on('prompt.submit', (_, e) => ({ text: e.text }))
  await start($, on, 0)
  await $.prompt.submit({ text: 'hi', wait: false, origin: { kind: 'composer' } })

  const ui = await $.ui.mount(band(96))
  expect(await ui.find({ type: 'Raster' })).toBeUndefined()
  await ui.unmount()
})

test('a resumed session with prompts shows no art', async ($, on) => {
  await start($, on, 3)

  const ui = await $.ui.mount(band(96))
  expect(await ui.find({ type: 'Raster' })).toBeUndefined()
  await ui.unmount()
})

const TIMED_FRAMES = [1.6, 1.7, 1.8, 1.9, 2]

const medianFrameMs = (draw: (t: number) => string): number => {
  draw(1.5)
  const times = TIMED_FRAMES.map(t => {
    const startedAt = Date.now()
    draw(t)

    return Date.now() - startedAt
  }).sort((a, b) => a - b)

  return times[Math.floor(times.length / 2)] ?? Number.POSITIVE_INFINITY
}

test('every vendored piece draws a band and a wide wallpaper within the frame budget once warm', () => {
  for (const piece of Object.values(PIECES)) {
    const renderer = rendererFor(piece)

    for (const size of [renderer.band(96, 40), renderer.wallpaper(250, 40)]) {
      expect(size).toBeDefined()

      if (size !== undefined) {
        expect(renderer.cells(1.5, size, NO_DIM).length).toBeGreaterThan(0)
        expect(medianFrameMs(t => renderer.cells(t, size, NO_DIM))).toBeLessThan(1000 / FPS)
      }
    }
  }
})

const GLYPHS: Piece = { meta: { cols: 2, rows: 1, fps: 10, palette: { a: '#00ff00' } }, create: () => () => ({ text: 'A ', color: 'a ' }) }

test('a glyph piece keeps its characters in their colours and tiles to fill the width', () => {
  const renderer = rendererFor(GLYPHS)

  expect(renderer.band(30, 5)).toEqual({ columns: 30, rows: 1 })
  expect(renderer.wallpaper(30, 5)).toEqual({ columns: 30, rows: 5 })
  expect(decode(renderer.cells(0, { columns: 3, rows: 1 }, NO_DIM))).toEqual([0x41, 0x00ff00, 0x01000000, 0x20, 0x01000000, 0x01000000, 0x41, 0x00ff00, 0x01000000])
  expect(decode(renderer.cells(0, { columns: 1, rows: 1 }, dimFor('dark', 0.5)))).toEqual([0x41, 0x008000, 0x01000000])
})

test('on a light theme a glyph piece flips its lightness, so pale glyphs go dark and dark ones go pale, keeping the hue', () => {
  const pale: Piece = { meta: { cols: 2, rows: 1, fps: 10, palette: { a: '#ccffcc', b: '#003300' } }, create: () => () => ({ text: 'AB', color: 'ab' }) }
  const cells = decode(rendererFor(pale).cells(0, { columns: 2, rows: 1 }, dimFor('light', 0)))

  expect(cells).toEqual([0x41, 0x006000, 0x01000000, 0x42, 0xccffcc, 0x01000000])
  expect(decode(rendererFor(pale).cells(0, { columns: 1, rows: 1 }, dimFor('light', 0.5)))).toEqual([0x41, 0x80b080, 0x01000000])
})

test('on a light theme the near-white rain head turns a clear dark green, and a grey stays grey', () => {
  const heads: Piece = { meta: { cols: 2, rows: 1, fps: 10, palette: { e: '#f2fff4', g: '#cccccc' } }, create: () => () => ({ text: 'AB', color: 'eg' }) }

  expect(decode(rendererFor(heads).cells(0, { columns: 2, rows: 1 }, dimFor('light', 0)))).toEqual([0x41, 0x00600f, 0x01000000, 0x42, 0x333333, 0x01000000])
})

test('the digital rain draws only the film glyphs: katakana, digits and a few symbols', () => {
  const renderer = rendererFor(pickPiece('matrix', 0))
  const drawn = [0, 0.7, 3.1, 12.4].flatMap(t => decode(renderer.cells(t, { columns: 100, rows: 40 }, NO_DIM)).filter((_, index) => index % 3 === 0))
  const glyphs = new Set(drawn.map(point => String.fromCharCode(point)).join('').replace(/\s/g, ''))

  expect(glyphs.size).toBeGreaterThan(30)
  expect([...glyphs].filter(glyph => !FILM_GLYPHS.includes(glyph))).toEqual([])
})

test('the splash option picks its piece, and random rolls between them', () => {
  expect(pickPiece('acropolis', 0)).toBe(PIECES.acropolis)
  expect(pickPiece('random', 0)).toBe(PIECES.matrix)
  expect(pickPiece('aurora', 0)).toBe(PIECES.aurora)
  expect(pickPiece('random', 0.99)).toBe(PIECES.snowfall)
})

test('the digital rain is the default, fills the band, and in fullscreen is the whole window background at 30% brightness', async ($, on) => {
  await start($, on, 0)

  const above = await $.ui.mount(band(96))
  expect((await above.find({ type: 'Raster' }))?.props).toMatchObject({ columns: 96, rows: 30 })
  await above.unmount()

  const wallpaper = await $.ui.mount(underlay(200, 50))
  const art = await wallpaper.find({ type: 'Raster' })
  expect(art?.props).toMatchObject({ columns: 200, rows: 50 })
  expect(art?.props.cells).toBe(rendererFor(pickPiece('matrix', 0)).cells(0, { columns: 200, rows: 50 }, dimFor('dark', 0.7)))
  await wallpaper.unmount()
})

const underlay = (columns: number, rows: number) =>
  ({
    plugin: 'ascii-splash',
    component: 'Underlay',
    requestId: 'site:underlay',
    surface: 'terminal',
    viewport: { columns, rows, isFullscreen: true },
    props: { columns, rows, isWorking: false, view: {} },
  }) as const

test('in fullscreen the art covers the window between the startup text and the prompt, and the band stays empty', ACROPOLIS, async ($, on) => {
  await start($, on, 0)

  const large = await $.ui.mount(underlay(200, 50))
  expect((await large.find({ type: 'Raster' }))?.props).toMatchObject({ columns: 161, rows: 34 })
  await large.unmount()

  const small = await $.ui.mount(underlay(120, 40))
  expect((await small.find({ type: 'Raster' }))?.props).toMatchObject({ columns: 114, rows: 24 })
  await small.unmount()

  const fullscreenBand = await $.ui.mount({ ...band(96), viewport: { columns: 96, rows: 60, isFullscreen: true } })
  expect(await fullscreenBand.find({ type: 'Raster' })).toBeUndefined()
  await fullscreenBand.unmount()
})

test('a cover crop never cuts into the keep band, and narrows the art instead', () => {
  expect(coverSize(META, 200, 44)).toEqual({ columns: 200, rows: 44, crop: { x: 0, y: 12, width: 192, height: 84 } })
  expect(coverSize(META, 60, 40)).toEqual({ columns: 60, rows: 26, crop: { x: 33, y: 0, width: 125, height: 108 } })
  expect(coverSize(META, 270, 30, { top: 0.25, bottom: 1 })).toEqual({ columns: 142, rows: 30, crop: { x: 0, y: 27, width: 192, height: 81 } })
  expect(coverSize(META, 20, 40)).toBeUndefined()
})

test('switching the theme to light mid-session repaints the wallpaper washed toward white', ACROPOLIS, async ($, on) => {
  on('config.list', () => ({ value: [] }))
  on('config.set', (_, e) => ({ value: e.value }))
  await start($, on, 0)

  const dark = await $.ui.mount(underlay(200, 50))
  const darkCells = (await dark.find({ type: 'Raster' }))?.props.cells
  await dark.unmount()

  await $.config.set({ key: 'theme', value: 'light', previous: 'dark', provider: { plugin: 'engine', tier: 'core' }, origin: { kind: 'composer' } })
  const light = await $.ui.mount(underlay(200, 50))
  const lightCells = (await light.find({ type: 'Raster' }))?.props.cells
  await light.unmount()

  expect(typeof darkCells).toBe('string')
  expect(lightCells).not.toEqual(darkCells)
})

const RUN = { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false }
const LIGHT_MAC = { ...RUN, exitCode: 1, stderr: 'The domain/default pair of (kCFPreferencesAnyApplication, AppleInterfaceStyle) does not exist' }

test('the macOS appearance reads dark from its Dark style, light from its absence, and nothing from a failed run', () => {
  expect(schemeFromMacAppearance({ ...RUN, stdout: 'Dark\n' })).toBe('dark')
  expect(schemeFromMacAppearance(LIGHT_MAC)).toBe('light')
  expect(schemeFromMacAppearance({ ...RUN, exitCode: 127, stderr: 'not found' })).toBeUndefined()
  expect(schemeFromMacAppearance(undefined)).toBeUndefined()
})

test('the Ubuntu colour scheme reads dark from prefer-dark, light from default and prefer-light, and nothing from a missing key', () => {
  expect(schemeFromGnomeColorScheme({ ...RUN, stdout: "'prefer-dark'\n" })).toBe('dark')
  expect(schemeFromGnomeColorScheme({ ...RUN, stdout: "'default'\n" })).toBe('light')
  expect(schemeFromGnomeColorScheme({ ...RUN, stdout: "'prefer-light'\n" })).toBe('light')
  expect(schemeFromGnomeColorScheme({ ...RUN, exitCode: 1, stderr: 'No such key “color-scheme”' })).toBeUndefined()
  expect(schemeFromGnomeColorScheme(undefined)).toBeUndefined()
})

const WINDOWS_THEME = (value: string) =>
  ({ ...RUN, stdout: `\r\nHKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize\r\n    AppsUseLightTheme    REG_DWORD    ${value}\r\n\r\n` })

test('the Windows app mode reads dark from 0x0, light from 0x1, and nothing from a missing value', () => {
  expect(schemeFromWindowsTheme(WINDOWS_THEME('0x0'))).toBe('dark')
  expect(schemeFromWindowsTheme(WINDOWS_THEME('0x1'))).toBe('light')
  expect(schemeFromWindowsTheme({ ...RUN, exitCode: 1, stderr: 'ERROR: The system was unable to find the specified registry key or value.' })).toBeUndefined()
  expect(schemeFromWindowsTheme(undefined)).toBeUndefined()
})

type Platform = NonNullable<SessionInfo['platform']>

const onPlatform = (on: Parameters<TestBody>[1], platform: Platform) => on('session.info', () => ({ value: { transcriptPath: '/tmp/session.jsonl', platform } }))

const DARK_THEME: ConfigRow = { key: 'theme', label: 'Theme', kind: 'choice', value: 'dark', provider: { plugin: 'engine', tier: 'core' }, isLocked: false }

const welcomeOn = async ($: Parameters<TestBody>[0], on: Parameters<TestBody>[1], platform: Platform, answer: typeof RUN) => {
  const commands: string[] = []
  onPlatform(on, platform)
  on('config.list', () => ({ value: [DARK_THEME] }))
  on('process.run', (_, e) => {
    commands.push(e.argv.join(' '))

    return { value: answer }
  })
  await start($, on, 0)
  const welcome = await $.ui.mount(underlay(200, 50))
  const cells = (await welcome.find({ type: 'Raster' }))?.props.cells
  await welcome.unmount()

  return { commands, cells }
}

const lightWelcome = rendererFor(pickPiece('matrix', 0)).cells(0, { columns: 200, rows: 50 }, dimFor('light', 0.7))

test('on Ubuntu the welcome background follows the GNOME colour scheme', async ($, on) => {
  const { commands, cells } = await welcomeOn($, on, 'linux', { ...RUN, stdout: "'default'\n" })

  expect(commands).toEqual(['gsettings get org.gnome.desktop.interface color-scheme'])
  expect(cells).toBe(lightWelcome)
})

test('on Windows the welcome background follows the app mode', async ($, on) => {
  const { commands, cells } = await welcomeOn($, on, 'windows', WINDOWS_THEME('0x1'))

  expect(commands).toEqual(['reg query HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize /v AppsUseLightTheme'])
  expect(cells).toBe(lightWelcome)
})

test('under WSL the welcome background follows the Windows app mode through reg.exe', async ($, on) => {
  const { commands, cells } = await welcomeOn($, on, 'wsl', WINDOWS_THEME('0x1'))

  expect(commands).toEqual(['reg.exe query HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize /v AppsUseLightTheme'])
  expect(cells).toBe(lightWelcome)
})

test('on an unknown platform no system query runs and the welcome background follows Claude\'s theme', async ($, on) => {
  const { commands, cells } = await welcomeOn($, on, 'unknown', WINDOWS_THEME('0x1'))

  expect(commands).toEqual([])
  expect(cells).toBe(rendererFor(pickPiece('matrix', 0)).cells(0, { columns: 200, rows: 50 }, dimFor('dark', 0.7)))
})

test('with macOS in light mode and a dark Claude theme, the welcome background goes light', async ($, on) => {
  const { commands, cells } = await welcomeOn($, on, 'macos', LIGHT_MAC)

  expect(commands).toEqual(['/usr/bin/defaults read -g AppleInterfaceStyle'])
  expect(cells).toBe(lightWelcome)
})

const inkChannels = (cells: string) =>
  decode(cells)
    .filter((_, index) => index % 3 === 1)
    .filter(color => color !== 0x01000000)
    .flatMap(color => [(color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff])

test('when Claude\'s theme turns light while the welcome background shows, its next frames fade toward white without a redraw', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000 })
  const blits: string[] = []
  on('session.turns', () => ({ value: 0 }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('config.list', () => ({ value: [DARK_THEME] }))
  on('config.set', (_, e) => ({ value: e.value }))
  on('ui.blit', (_, e) => {
    blits.push('cells' in e ? e.cells : '')

    return { value: {} }
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const welcome = await $.ui.mount(underlay(100, 10))

  await clock.advance(500)
  const dark = inkChannels(blits.at(-1) ?? '')
  await $.config.set({ key: 'theme', value: 'light', previous: 'dark', provider: { plugin: 'engine', tier: 'core' }, origin: { kind: 'composer' } })
  await clock.advance(500)
  const light = inkChannels(blits.at(-1) ?? '')
  await welcome.unmount()

  expect(dark.length).toBeGreaterThan(0)
  expect(Math.max(...dark)).toBeLessThanOrEqual(77)
  expect(light.length).toBeGreaterThan(0)
  expect(Math.min(...light)).toBeGreaterThanOrEqual(178)
})

const blitsWithFocus = async ($: Parameters<TestBody>[0], on: Parameters<TestBody>[1], focus: string) => {
  const clock = mock.clock(on, { now: 1_000 })
  let blits = 0
  on('session.turns', () => ({ value: 0 }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('config.list', () => ({ value: [] }))
  on('state.get', { plugin: 'engine', key: 'focus' }, () => ({ value: { value: focus, version: 1 } }))
  on('ui.blit', () => {
    blits++

    return { value: {} }
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const welcome = await $.ui.mount(underlay(100, 10))
  await clock.advance(2_000)
  await welcome.unmount()

  return blits
}

test('while the terminal is blurred the background sends no frames', async ($, on) => {
  expect(await blitsWithFocus($, on, 'blurred')).toBe(0)
})

test('with pausing turned off, the background animates while the terminal is blurred', { options: { pauseWhenUnfocused: false } }, async ($, on) => {
  expect(await blitsWithFocus($, on, 'blurred')).toBeGreaterThanOrEqual(20)
})

test('while the terminal is focused, or does not report focus, the background animates', async ($, on) => {
  expect(await blitsWithFocus($, on, 'unknown')).toBeGreaterThanOrEqual(20)
})

const VENDORED_GLYPHS = '01ZXCVBNMASDFGHJKLQWERTYUIOP<>=+*:;|/\\[]{}#$%&7395'

const vendoredFilmRain: Piece = {
  meta: vendoredRain.meta,
  create: () => {
    const draw = vendoredRain.default()

    return t => {
      const drawn = draw(t)
      const frame = typeof drawn === 'string' ? { text: drawn, color: '' } : drawn
      const text = [...frame.text].map(glyph => [...FILM_GLYPHS][VENDORED_GLYPHS.indexOf(glyph)] ?? glyph).join('')

      return { ...frame, text }
    }
  },
}

const RAIN_TIMES = [0, 0.31, 1.7, 4.7, 19.9]
const RAIN_DIMS = [NO_DIM, dimFor('dark', 0.7), dimFor('light', 0.7)]

const rainMismatches = (piece: Piece, tile: ReturnType<typeof rendererFor>, sizes: { columns: number; rows: number }[]) => {
  const ours = rendererFor(piece)

  return sizes.flatMap(size =>
    RAIN_DIMS.flatMap(dim =>
      RAIN_TIMES.filter(t => {
        const drawn = decode(ours.cells(t, size, dim))
        const tileCells = decode(tile.cells(t, { columns: vendoredRain.meta.cols, rows: Math.max(vendoredRain.meta.rows, size.rows) }, dim))

        return Array.from({ length: size.columns * size.rows }, (_, cell) => cell).some(cell => {
          const source = (Math.floor(cell / size.columns) * vendoredRain.meta.cols + tileColumnAt(cell % size.columns)) * 3

          return [0, 1, 2].some(word => drawn[cell * 3 + word] !== tileCells[source + word])
        })
      }).map(t => `${size.columns}x${size.rows} ${dim.toward}/${dim.amount} t=${t}`),
    ),
  )
}

test('in a window no taller than the vendored rain, every column of ours is a column of the vendored rain with the film glyphs', { timeoutMs: 30_000 }, () => {
  const vendored = rendererFor(vendoredFilmRain)
  const sizes = [{ columns: vendoredRain.meta.cols, rows: vendoredRain.meta.rows }, { columns: 250, rows: 30 }, { columns: 37, rows: 9 }]

  expect(rainMismatches(pickPiece('matrix', 0), vendored, sizes)).toEqual([])
})

test('a taller window draws one window-high tile of rain and repeats it sideways, each copy with its columns shifted', { timeoutMs: 30_000 }, () => {
  const tiles = rendererFor(pickPiece('matrix', 0))
  const sizes = [{ columns: 250, rows: 65 }, { columns: 100, rows: 40 }]

  expect(rainMismatches(pickPiece('matrix', 0), tiles, sizes)).toEqual([])
})

test('a taller window gets more drops per column, so the rain is no sparser than in the vendored height', () => {
  const ours = rendererFor(pickPiece('matrix', 0))
  const lit = (size: { columns: number; rows: number }) => {
    const words = decode(ours.cells(19.9, size, NO_DIM))
    const bright = Array.from({ length: size.columns * size.rows }, (_, cell) => words[cell * 3 + 1] ?? 0).filter(color => ((color >> 8) & 0xff) > 0x60)

    return bright.length / (size.columns * size.rows)
  }

  expect(lit({ columns: 84, rows: 65 })).toBeGreaterThan(lit({ columns: 84, rows: 30 }) * 0.7)
})

test('our snowfall draws exactly what the vendored piece draws, at any size, dimming and time', { timeoutMs: 30_000 }, () => {
  const [ours, vendored] = [rendererFor(pickPiece('snowfall', 0)), rendererFor({ meta: vendoredSnowfall.meta, create: vendoredSnowfall.default })]
  const sizes = [{ columns: 100, rows: 40 }, { columns: 250, rows: 65 }, { columns: 37, rows: 9 }]
  const dims = [NO_DIM, dimFor('dark', 0.7), dimFor('light', 0.7)]
  const mismatches = sizes.flatMap(size =>
    dims.flatMap(dim => [0, 0.31, 1.7, 4.7, 19.9, 33.3].filter(t => ours.cells(t, size, dim) !== vendored.cells(t, size, dim)).map(t => `${size.columns}x${size.rows} ${dim.toward}/${dim.amount} t=${t}`)),
  )

  expect(mismatches).toEqual([])
})

const offerOnMainScreen = async ($: Parameters<TestBody>[0], on: Parameters<TestBody>[1], answer: string, options: { stored?: unknown; isFullscreen?: boolean; isBoxUnavailable?: boolean } = {}) => {
  const clock = mock.clock(on, { now: 1_000 })
  const asked: string[] = []
  const sets: unknown[] = []
  const toasts: string[] = []
  const filled: string[] = []
  const stored = new Map<string, unknown>(options.stored === undefined ? [] : [['fullscreenOffer', options.stored]])
  on('session.turns', () => ({ value: 0 }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('config.list', () => ({ value: [] }))
  on('config.set', (_, e) => {
    sets.push({ key: e.key, value: e.value })

    return { value: e.value }
  })
  on('store.get', (_, e) => ({ value: stored.get(e.key) }))
  on('store.set', (_, e) => {
    stored.set(e.key, e.value)

    return { value: undefined }
  })
  on('ui.toast', (_, e) => {
    toasts.push(e.text)

    return { value: undefined }
  })
  on('prompt.fill', (_, e) => {
    filled.push(e.text)

    return { isFilled: options.isBoxUnavailable !== true }
  })
  on('tool.call', { tool: 'AskUserQuestion' }, (_, e) => {
    const question = String((e as { questions?: { question: string }[] }).questions?.[0]?.question)
    asked.push(question)

    return { result: { questions: [], answers: { [question]: answer } } }
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...band(96), viewport: { columns: 96, rows: 60, isFullscreen: options.isFullscreen === true } })
  await clock.advance(10)
  await ui.unmount()

  return { asked, sets, toasts, stored, filled }
}

test('on the main screen the splash offers the fullscreen interface once, and turning it on writes /tui fullscreen into the prompt box, Enter to run', async ($, on) => {
  const { asked, sets, filled, toasts } = await offerOnMainScreen($, on, 'Turn on fullscreen (recommended by mod)')

  expect(asked).toHaveLength(1)
  expect(asked[0]).toContain('full-window background')
  expect(filled).toEqual(['/tui fullscreen'])
  expect(toasts).toEqual(['Press Enter to run /tui fullscreen.'])
  expect(sets).toEqual([])
})

test('when the prompt box cannot take the command, the toast says to run /tui fullscreen', async ($, on) => {
  const { toasts } = await offerOnMainScreen($, on, 'Turn on fullscreen (recommended by mod)', { isBoxUnavailable: true })

  expect(toasts).toEqual(['Run /tui fullscreen to show the splash as a full-window background.'])
})

test('not now changes nothing and remembers nothing', async ($, on) => {
  const { sets, stored, toasts, filled } = await offerOnMainScreen($, on, 'Not now')

  expect(sets).toEqual([])
  expect(toasts).toEqual([])
  expect(filled).toEqual([])
  expect(stored.get('fullscreenOffer')).toBeUndefined()
})

test('don\'t ask again is remembered and changes nothing', async ($, on) => {
  const { sets, stored } = await offerOnMainScreen($, on, "Don't ask again")

  expect(stored.get('fullscreenOffer')).toBe('never')
  expect(sets).toEqual([])
})

test('a person who said don\'t ask again is not asked', async ($, on) => {
  const { asked } = await offerOnMainScreen($, on, 'Turn on fullscreen (recommended by mod)', { stored: 'never' })

  expect(asked).toEqual([])
})

test('in fullscreen the splash asks nothing about the interface', async ($, on) => {
  const { asked } = await offerOnMainScreen($, on, 'Turn on fullscreen (recommended by mod)', { isFullscreen: true })

  expect(asked).toEqual([])
})

const ALWAYS = { options: { show: 'always' } } as const

const afterFirstPrompt = async ($: Parameters<TestBody>[0], on: Parameters<TestBody>[1]) => {
  on('prompt.submit', (_, e) => ({ text: e.text }))
  await start($, on, 0)
  await $.prompt.submit({ text: 'hi', wait: false, origin: { kind: 'composer' } })
}

const underlayCells = async ($: Parameters<TestBody>[0]) => {
  const ui = await $.ui.mount(underlay(200, 50))
  const cells = (await ui.find({ type: 'Raster' }))?.props.cells
  await ui.unmount()

  return cells
}

const matrixAt = (dimAmount: number) => rendererFor(pickPiece('matrix', 0)).cells(0, { columns: 200, rows: 50 }, dimFor('dark', dimAmount))

test('by default the fullscreen background goes at the first prompt', async ($, on) => {
  await afterFirstPrompt($, on)

  expect(await underlayCells($)).toBeUndefined()
})

test('with show set to always, the fullscreen background stays after the first prompt at 30% brightness', ALWAYS, async ($, on) => {
  await afterFirstPrompt($, on)

  expect(await underlayCells($)).toBe(matrixAt(0.7))
})

test('with show set to always, a painted scene dims from its welcome wallpaper to the session brightness', { options: { show: 'always', splash: 'acropolis' } }, async ($, on) => {
  on('prompt.submit', (_, e) => ({ text: e.text }))
  await start($, on, 0)
  const acropolis = rendererFor(pickPiece('acropolis', 0))
  const size = acropolis.wallpaper(200, 50 - 10 - 6)

  if (size === undefined) {
    throw new Error('the acropolis scene has no wallpaper size for 200x34')
  }

  const welcome = await $.ui.mount(underlay(200, 50))
  expect((await welcome.find({ type: 'Raster' }))?.props.cells).toBe(acropolis.cells(0, size, dimFor('dark', 0.5)))
  await welcome.unmount()

  await $.prompt.submit({ text: 'hi', wait: false, origin: { kind: 'composer' } })
  const session = await $.ui.mount(underlay(200, 50))
  expect((await session.find({ type: 'Raster' }))?.props.cells).toBe(acropolis.cells(0, size, dimFor('dark', 0.7)))
  await session.unmount()
})

test('the background brightness setting sets how bright the background is after the first prompt', { options: { show: 'always', backgroundBrightness: '10%' } }, async ($, on) => {
  await afterFirstPrompt($, on)

  expect(await underlayCells($)).toBe(matrixAt(0.9))
})

test('with show set to always, a resumed session with prompts gets the background', ALWAYS, async ($, on) => {
  await start($, on, 3)

  expect(await underlayCells($)).toBe(matrixAt(0.7))
})

test('with show set to always, the band above the prompt on the normal screen still goes at the first prompt', ALWAYS, async ($, on) => {
  await afterFirstPrompt($, on)

  const ui = await $.ui.mount(band(96))
  expect(await ui.find({ type: 'Raster' })).toBeUndefined()
  await ui.unmount()
})

const sessionBackgroundBlits = async ($: Parameters<TestBody>[0], on: Parameters<TestBody>[1], focus: string) => {
  const clock = mock.clock(on, { now: 1_000 })
  let blits = 0
  on('session.turns', () => ({ value: 0 }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('config.list', () => ({ value: [] }))
  on('state.get', { plugin: 'engine', key: 'focus' }, () => ({ value: { value: focus, version: 1 } }))
  on('ui.blit', () => {
    blits++

    return { value: {} }
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.prompt.submit({ text: 'hi', wait: false, origin: { kind: 'composer' } })
  const background = await $.ui.mount(underlay(200, 50))
  expect(await background.find({ type: 'Raster' })).toBeDefined()
  await clock.advance(2_000)
  await background.unmount()

  return blits
}

test('with show set to always, the session background sends no frames while the terminal is blurred', ALWAYS, async ($, on) => {
  expect(await sessionBackgroundBlits($, on, 'blurred')).toBe(0)
})

test('with show set to always, the session background animates at 8 frames a second while the terminal is focused', ALWAYS, async ($, on) => {
  const blits = await sessionBackgroundBlits($, on, 'focused')

  expect(blits).toBeGreaterThanOrEqual(15)
  expect(blits).toBeLessThanOrEqual(17)
})

test('the welcome background animates at 15 frames a second', async ($, on) => {
  const blits = await blitsWithFocus($, on, 'focused')

  expect(blits).toBeGreaterThanOrEqual(29)
  expect(blits).toBeLessThanOrEqual(31)
})
