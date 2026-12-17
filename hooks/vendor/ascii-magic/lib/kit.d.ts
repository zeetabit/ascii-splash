export const TAU: number
export const KEYS: string
export function clamp(v: number, a?: number, b?: number): number
export function rng(seed?: number): () => number
export function noise2(x: number, y: number, seed?: number): number
export function fbm(x: number, y: number, octaves?: number, seed?: number): number
