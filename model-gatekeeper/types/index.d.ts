export type Tier = 'cheap' | 'strong'
export type Route = { tier: Tier; reason: string; preview: string }
export type Mode = 'auto' | 'off'
export type Tally = { cheap: number; strong: number }

declare module 'claude-code' {
  interface PluginState {
    'model-gatekeeper': { mode: Mode; last: Route | null; tally: Tally }
  }
}
