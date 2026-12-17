const DEFAULT_COLOR = 0x01000000
const SPACE = 0x20
const UPPER_HALF = 0x2580
const FULL_BLOCK = 0x2588
const LOWER_EIGHTHS = { first: 0x2581, last: 0x2587 }
const SHADES: Readonly<Record<number, number>> = { 0x2591: 0.25, 0x2592: 0.5, 0x2593: 0.75 }

export type Grid = { columns: number; width: number; height: number; left?: number; top?: number }

export const FONT = "Menlo, 'Hiragino Sans', monospace"

const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`

export const cellsToHtml = (cells: string, grid: Grid): string => {
  const words = new Uint32Array(Uint8Array.from(atob(cells), c => c.charCodeAt(0)).buffer)
  const [left, top] = [grid.left ?? 0, grid.top ?? 0]
  const parts: string[] = []

  for (let cell = 0; cell * 3 < words.length; cell++) {
    const [point = SPACE, ink = DEFAULT_COLOR, paper = DEFAULT_COLOR] = words.subarray(cell * 3, cell * 3 + 3)
    const x = left + (cell % grid.columns) * grid.width
    const y = top + Math.floor(cell / grid.columns) * grid.height
    const box = `left:${x}px;top:${y}px;width:${grid.width}px;height:${grid.height}px`

    const back = paper === DEFAULT_COLOR ? 'transparent' : hex(paper)
    const shade = SHADES[point]

    if (point === UPPER_HALF) {
      parts.push(`<b style="${box};background:linear-gradient(${hex(ink)} 50%, ${back} 50%)"></b>`)
    } else if (point === FULL_BLOCK) {
      parts.push(`<b style="${box};background:${hex(ink)}"></b>`)
    } else if (point >= LOWER_EIGHTHS.first && point <= LOWER_EIGHTHS.last) {
      const filled = ((point - LOWER_EIGHTHS.first + 1) / 8) * 100
      parts.push(`<b style="${box};background:linear-gradient(${back} ${100 - filled}%, ${hex(ink)} ${100 - filled}%)"></b>`)
    } else if (shade !== undefined) {
      parts.push(`<b style="${box};background:${back}"><b style="position:absolute;inset:0;background:${hex(ink)};opacity:${shade}"></b></b>`)
    } else if (point !== SPACE && ink !== DEFAULT_COLOR) {
      parts.push(`<span style="${box};line-height:${grid.height}px;color:${hex(ink)};background:${back}">${String.fromCodePoint(point)}</span>`)
    }
  }

  return parts.join('')
}
