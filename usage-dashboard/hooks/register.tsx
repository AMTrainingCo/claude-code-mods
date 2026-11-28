import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { ModelTotals } from '../types'

const PANE = 'usage-dashboard'

const byModel = atom({ plugin: 'usage-dashboard', key: 'byModel' } as const, [], {
  shape: 'by-model-1',
})
// Bumped after each model response so the pane redraws with fresh figures.
const tick = atom({ plugin: 'usage-dashboard', key: 'tick' } as const, 0)

const fmt = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}k` : String(n)

const short = (model: string) =>
  model.replace(/^claude-/, '').replace(/-\d{8}$/, '')

const until = (iso: string | undefined, now: number) => {
  if (!iso) return ''
  const mins = Math.max(0, Math.round((Date.parse(iso) - now) / 60000))
  return mins >= 60 ? `resets in ${Math.floor(mins / 60)}h ${mins % 60}m` : `resets in ${mins}m`
}

const label = (kind: string) =>
  kind === 'five_hour' ? '5-hour limit' : kind === 'seven_day' ? 'Weekly limit' : kind.replace(/_/g, ' ')

async function refreshStatus($: EngineInterface) {
  const u = await $.session.usage()
  const parts: string[] = []
  if (u.context.percent !== undefined) parts.push(`ctx ${u.context.percent}%`)
  const five = u.rateLimits.find(r => r.kind === 'five_hour')
  if (five) parts.push(`5h ${five.percentUsed}%`)
  if (u.cost) parts.push(`~$${u.cost.usd.toFixed(2)}`)
  $.ui.status(parts.length ? parts.join(' · ') : undefined)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'usage-dashboard',
      description: 'Open the usage dashboard pane',
    })
    void $.ui.open({ id: PANE, title: 'Usage' })
    void refreshStatus($)

    return next(e)
  })

  on('command.run', { command: 'usage-dashboard' }, async $ => {
    await $.ui.open({ id: PANE, title: 'Usage' })

    return { text: 'Usage dashboard opened.', isTextDisplayOnly: true }
  })

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    const u = e.usage
    if (u) {
      await update($, byModel, list => {
        const row = list.find(r => r.model === u.model) ?? {
          model: u.model, input: 0, output: 0, cacheRead: 0, turns: 0,
        }
        const merged: ModelTotals = {
          ...row,
          input: row.input + u.input_tokens + u.cache_creation_input_tokens,
          output: row.output + u.output_tokens,
          cacheRead: row.cacheRead + u.cache_read_input_tokens,
          turns: row.turns + 1,
        }
        return [...list.filter(r => r.model !== u.model), merged]
      })
    }
    await update($, tick, n => n + 1)
    await refreshStatus($)

    return done
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    await read($, tick)
    const u = await $.session.usage()
    const models = await read($, byModel)
    const now = await $.clock.now()
    const width = Math.max(10, Math.min(30, (e.viewport?.columns ?? 40) - 16))

    const bar = (pct: number) => {
      const p = Math.max(0, Math.min(100, pct))
      const filled = Math.round((p / 100) * width)
      const color = p >= 90 ? 'red' : p >= 70 ? 'yellow' : 'green'
      return (
        <Box>
          <Text color={color}>{'█'.repeat(filled)}</Text>
          <Text dimColor>{'░'.repeat(width - filled)}</Text>
          <Text> {p}%</Text>
        </Box>
      )
    }

    const minutes = Math.round((now - u.startedAt) / 60000)

    return (
      <Box flexDirection="column">
        <Text bold>Session</Text>
        <Text>
          Cost: {u.cost ? `~$${u.cost.usd.toFixed(2)}` : 'n/a'}{' '}
          <Text dimColor>(estimate{u.cost?.hasUnknownPrice ? ', some prices unknown' : ''})</Text>
        </Text>
        <Text dimColor>Running for {minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`}</Text>

        <Box marginTop={1} flexDirection="column">
          <Text bold>Context window</Text>
          {bar(u.context.percent ?? 0)}
          <Text dimColor>
            {fmt(u.context.tokens ?? 0)} of {fmt(u.context.window)} tokens
          </Text>
        </Box>

        <Box marginTop={1} flexDirection="column">
          <Text bold>Plan limits</Text>
          {u.rateLimits.length === 0 && <Text dimColor>No limit readings yet.</Text>}
          {u.rateLimits.map(r => (
            <Box key={r.kind} flexDirection="column">
              <Text>{label(r.kind)} <Text dimColor>{until(r.resetsAt, now)}</Text></Text>
              {bar(r.percentUsed)}
            </Box>
          ))}
        </Box>

        <Box marginTop={1} flexDirection="column">
          <Text bold>Tokens by model</Text>
          {models.length === 0 && <Text dimColor>Nothing counted yet.</Text>}
          {models.map(m => (
            <Text key={m.model}>
              {short(m.model)}: {fmt(m.input)} in · {fmt(m.output)} out · {fmt(m.cacheRead)} cached{' '}
              <Text dimColor>({m.turns} turns)</Text>
            </Text>
          ))}
        </Box>

        <Box marginTop={1}>
          <Button key="refresh" label="Refresh" onPress={() => update($, tick, n => n + 1)} />
        </Box>
      </Box>
    )
  })
}
