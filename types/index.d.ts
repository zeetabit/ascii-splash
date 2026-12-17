export type SplashShown = boolean

declare module 'claude-code' {
  interface PluginState {
    'ascii-splash': { isShown: SplashShown }
  }
}
