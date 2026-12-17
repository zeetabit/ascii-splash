import { rainRenderer } from './rain'
import type { Piece } from './splash'
import * as acropolis from './vendor/ascii-magic/pieces/acropolis-hill-dusk.js'
import * as aurora from './vendor/ascii-magic/pieces/aurora-cabin-snowfall.js'
import * as matrix from './vendor/ascii-magic/pieces/matrix-rain.js'
import * as snowfall from './vendor/ascii-magic/pieces/snowfall.js'
import { snowRenderer } from './snow'

const MATRIX: Piece = { meta: matrix.meta, create: matrix.default, render: rainRenderer }

export const PIECES: Readonly<Record<string, Piece>> = {
  matrix: MATRIX,
  acropolis: { meta: acropolis.meta, create: acropolis.default, keep: { top: 0.25, bottom: 1 } },
  aurora: { meta: aurora.meta, create: aurora.default, keep: { top: 0.1, bottom: 0.85 } },
  snowfall: { meta: snowfall.meta, create: snowfall.default, render: snowRenderer },
}

export const pickPiece = (choice: unknown, roll: number): Piece => {
  const names = Object.keys(PIECES)
  const name = typeof choice === 'string' && choice in PIECES ? choice : names[Math.floor(roll * names.length)]

  return PIECES[name ?? ''] ?? MATRIX
}
