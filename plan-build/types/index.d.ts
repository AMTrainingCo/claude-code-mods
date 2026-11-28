export type Stage = 'planning' | 'building' | 'reviewing' | 'done' | 'failed'
export type Job = {
  id: number
  task: string
  stage: Stage
  agentId?: string
  plan?: string
  report?: string
  review?: string
  error?: string
}

declare module 'claude-code' {
  interface PluginState {
    'plan-build': { jobs: Shaped<Job[]> }
  }
}
