export type ModelTotals = { model: string; input: number; output: number; cacheRead: number; turns: number }

declare module 'claude-code' {
  interface PluginState {
    'usage-dashboard': { byModel: Shaped<ModelTotals[]>; tick: number }
  }
}
