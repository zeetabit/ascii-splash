import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

import type { SplashShown } from '../types'
import { pickPiece } from './piece'
import { APPEARANCE_PROBES, dimFor, FPS, rendererFor, type AppearanceProbe, type Renderer, type Size } from './splash'

const KEY = 'splash'
const SPEED = 0.3
const BAND_HEIGHT_SHARE = 0.6
const PROMPT_ROWS = 6
const HEADER_ROWS = 10
const WALLPAPER_DIM = 0.5
const BACKGROUND_DIM = 0.7
const BACKGROUND_FPS = 8
const MISSED_FRAMES_BEFORE_DROP = BACKGROUND_FPS * 5
const APPEARANCE_POLL_MS = 10000
const FULLSCREEN_OFFER_KEY = 'fullscreenOffer'
const NEVER_OFFER = 'never'
const TURN_ON_FULLSCREEN = 'Turn on fullscreen (recommended by mod)'
const SWITCH_COMMAND = '/tui fullscreen'
const NOT_NOW = 'Not now'
const NEVER_ASK = "Don't ask again"
const FULLSCREEN_QUESTION = "Show the splash as a full-window background? It needs Claude Code's fullscreen interface, and the session restarts to switch."
const PRESS_ENTER = 'Press Enter to run /tui fullscreen.'
const SWITCH_BY_HAND = 'Run /tui fullscreen to show the splash as a full-window background.'

const isShown = atom({ plugin: 'ascii-splash', key: 'isShown' } as const, false as SplashShown)
const focus = { plugin: 'engine', key: 'focus' } as const

type Mount = { size: Size; dimAmount: number; isWelcome: boolean; missed: number }

const mounts = new Map<string, Mount>()
let renderer: Renderer = rendererFor(pickPiece('matrix', 0))
let theme: unknown
let systemScheme: 'light' | 'dark' | undefined
let appearanceProbe: AppearanceProbe | undefined
let appearanceTimer: Timer | undefined
let startedAt = 0
let timer: Timer | undefined
let timerFps = 0
let isFocused = true
let pausesWhenUnfocused = true
let isFullscreenOffered = false
let showsAlways = false
let sessionDim = BACKGROUND_DIM

const BRIGHTNESS = /^(\d+)%$/

const dimFromBrightness = (value: unknown): number => {
  const percent = Number(BRIGHTNESS.exec(String(value))?.[1] ?? NaN)

  return percent >= 0 && percent <= 100 ? 1 - percent / 100 : BACKGROUND_DIM
}

const isPaused = (): boolean => pausesWhenUnfocused && !isFocused

async function elapsed($: EngineInterface): Promise<number> {
  return (((await $.clock.now()) - startedAt) / 1000) * SPEED
}

function schedule($: EngineInterface) {
  const shown = [...mounts.values()]
  const cap = shown.some(mount => mount.isWelcome) ? FPS : BACKGROUND_FPS
  const fps = shown.length === 0 || isPaused() ? 0 : Math.min(cap, renderer.fps)

  if (fps === timerFps) {
    return
  }

  timer?.cancel()
  timer = fps === 0 ? undefined : $.clock.every(1000 / fps, () => void paint($).catch(() => undefined))
  timerFps = fps
}

function show($: EngineInterface, requestId: string, mount: Omit<Mount, 'missed'>) {
  mounts.set(requestId, { ...mount, missed: 0 })
  schedule($)
}

function hide($: EngineInterface, requestId: string) {
  mounts.delete(requestId)
  schedule($)
}

function hideWelcome($: EngineInterface) {
  for (const [requestId, mount] of mounts) {
    if (mount.isWelcome) {
      mounts.delete(requestId)
    }
  }

  schedule($)
}

async function paint($: EngineInterface) {
  const t = await elapsed($)

  for (const [requestId, mount] of mounts) {
    const { size, dimAmount, isWelcome } = mount
    const cells = renderer.cells(t, size, dimFor(scheme(), dimAmount))
    const { deny } = await $.ui.blit({ requestId, key: KEY, columns: size.columns, rows: size.rows, cells })
    mount.missed = deny === undefined ? 0 : mount.missed + 1

    if (!isWelcome && mount.missed >= MISSED_FRAMES_BEFORE_DROP) {
      mounts.delete(requestId)
    }
  }

  schedule($)
}

const scheme = (): unknown => systemScheme ?? theme

async function readTheme($: EngineInterface) {
  theme = (await $.config.list()).find(row => row.key === 'theme')?.value
}

async function readAppearance($: EngineInterface): Promise<boolean> {
  const previous = systemScheme
  systemScheme = appearanceProbe?.scheme(await $.process.run(appearanceProbe.command).catch(() => undefined))

  return systemScheme !== previous
}

function followAppearance($: EngineInterface) {
  appearanceTimer?.cancel()
  appearanceTimer = $.clock.every(APPEARANCE_POLL_MS, async () => {
    if (mounts.size > 0 && !isPaused() &&(await readAppearance($).catch(() => false))) {
      $.ui.invalidate('ui.render')
    }
  })
}

async function offerFullscreen($: EngineInterface) {
  if ((await $.store.get(FULLSCREEN_OFFER_KEY)) === NEVER_OFFER) {
    return
  }

  const answer = await $.ui.ask(FULLSCREEN_QUESTION, { header: 'Splash', options: [TURN_ON_FULLSCREEN, NOT_NOW, NEVER_ASK] })

  if (answer === NEVER_ASK) {
    await $.store.set(FULLSCREEN_OFFER_KEY, NEVER_OFFER)

    return
  }

  if (answer !== TURN_ON_FULLSCREEN) {
    return
  }

  const { isFilled } = await $.prompt.fill({ text: SWITCH_COMMAND }).catch(() => ({ isFilled: false }))
  $.ui.toast(isFilled ? PRESS_ENTER : SWITCH_BY_HAND)
}

export const register: Register = (on, options) => {
  renderer = rendererFor(pickPiece(options.splash, Math.random()))
  pausesWhenUnfocused = options.pauseWhenUnfocused !== false
  showsAlways = options.show === 'always'
  sessionDim = dimFromBrightness(options.backgroundBrightness)

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    hideWelcome($)
    await readTheme($).catch(() => undefined)
    appearanceProbe = APPEARANCE_PROBES[String((await $.session.info().catch(() => undefined))?.platform)]
    await readAppearance($).catch(() => undefined)
    followAppearance($)
    isFocused = (await $.state.get(focus).catch(() => undefined))?.value !== 'blurred'
    const isFresh = (await $.session.turns()) === 0
    await update($, isShown, () => isFresh)
    startedAt = await $.clock.now()

    return started
  })

  on('prompt.submit', async ($, e, next) => {
    if (await read($, isShown)) {
      hideWelcome($)
      await update($, isShown, () => false)
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  on('config.set', { key: 'theme' }, async ($, e, next) => {
    const result = await next(e)
    theme = e.value
    $.ui.invalidate('ui.render')

    return result
  }).catch(($, e, next) => next(e))

  on('state.set', { plugin: 'engine', key: 'focus' }, async ($, e, next) => {
    const result = await next(e)
    isFocused = e.value !== 'blurred'
    schedule($)

    if (isFocused) {
      await paint($).catch(() => undefined)
    }

    return result
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'Underlay' }, async ($, e, next) => {
    const requestId = e.requestId ?? 'site:underlay'
    const { columns, rows } = e.props
    const area = renderer.isTiled ? { top: 0, rows } : { top: HEADER_ROWS, rows: rows - HEADER_ROWS - PROMPT_ROWS }
    const isWelcome = await read($, isShown)
    const size = e.surface === 'terminal' && (isWelcome || showsAlways) ? renderer.wallpaper(columns, area.rows) : undefined

    if (size === undefined || e.surface !== 'terminal') {
      hide($, requestId)

      return next(e)
    }

    const dimAmount = !isWelcome ? sessionDim : renderer.isTiled ? BACKGROUND_DIM : WALLPAPER_DIM
    const dim = dimFor(scheme(), dimAmount)
    show($, requestId, { size, dimAmount, isWelcome })
    const { Box, Raster } = $.ui.resolve(e)

    return (
      <Box position="absolute" top={area.top + area.rows - size.rows} left={Math.floor((columns - size.columns) / 2)}>
        <Raster key={KEY} columns={size.columns} rows={size.rows} cells={renderer.cells(await elapsed($), size, dim)} />
      </Box>
    )
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const requestId = e.requestId ?? 'site:above-prompt'
    const isMainScreen = e.surface === 'terminal' && e.viewport !== undefined && e.viewport.isFullscreen !== true

    if (isMainScreen && !isFullscreenOffered && (await read($, isShown))) {
      isFullscreenOffered = true
      $.clock.after(0, () => void offerFullscreen($).catch(() => undefined))
    }

    const size = isMainScreen && !e.props.hasSurvey && !e.props.isCollapsed && (await read($, isShown))
      ? renderer.band(e.props.bodyColumns, Math.min(e.props.maxRows, Math.floor((e.viewport?.rows ?? 0) * BAND_HEIGHT_SHARE)))
      : undefined

    if (size === undefined || e.surface !== 'terminal') {
      hide($, requestId)

      return next(e)
    }

    const dim = dimFor(scheme(), 0)
    show($, requestId, { size, dimAmount: 0, isWelcome: true })
    const { Raster } = $.ui.resolve(e)

    return <Raster key={KEY} columns={size.columns} rows={size.rows} cells={renderer.cells(await elapsed($), size, dim)} />
  })
}
