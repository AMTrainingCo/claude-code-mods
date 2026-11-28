import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Route, Tier } from '../types'

// The model easy turns go to. An alias or a full id.
const CHEAP_MODEL = 'haiku'

const mode = atom({ plugin: 'model-gatekeeper', key: 'mode' } as const, 'auto')
const last = atom({ plugin: 'model-gatekeeper', key: 'last' } as const, null)
const tally = atom({ plugin: 'model-gatekeeper', key: 'tally' } as const, {
  cheap: 0,
  strong: 0,
})

// Words that signal real engineering work: these stay on the strong model.
const HARD =
  /\b(implement|refactor|architect|design|debug|investigate|migrat|optimi[sz]e|performance|security|vulnerab|race condition|deadlock|concurren|algorithm|build (a|an|the|me)|write (a|an|the) (feature|module|service|test suite)|end[- ]to[- ]end|across (the )?(repo|codebase)|root cause|why (does|is|did|won't|doesn't)|plan|review|audit|deploy|database schema)\b/i

// Small, well-bounded asks that a cheap model handles fine.
const EASY =
  /^(what('s| is| does)|where is|which|list|show|print|run|rename|fix (the |a )?typo|format|lint|explain (this|what)|summari[sz]e|translate|convert|add (a )?comment|bump|update the version|git (status|log|diff|add|commit|push|pull)|commit|how do i|define|count|sort|yes|no|ok|thanks|continue|go ahead)\b/i

export function classify(text: string): { tier: Tier; reason: string; text: string } {
  const trimmed = text.trim()

  // Manual overrides: start a prompt with !cheap or !strong.
  const forced = /^!(cheap|strong)\s*/i.exec(trimmed)
  if (forced) {
    return {
      tier: (forced[1] ?? 'strong').toLowerCase() as Tier,
      reason: 'forced by prefix',
      text: trimmed.slice(forced[0].length),
    }
  }

  if (trimmed.includes('```') || trimmed.split('\n').length > 8) {
    return { tier: 'strong', reason: 'contains code or a long spec', text }
  }
  if (trimmed.length > 400) {
    return { tier: 'strong', reason: 'long prompt', text }
  }
  if (HARD.test(trimmed)) {
    return { tier: 'strong', reason: 'mentions complex work', text }
  }
  if (EASY.test(trimmed) || trimmed.length < 60) {
    return { tier: 'cheap', reason: 'short, simple ask', text }
  }

  return { tier: 'strong', reason: 'not clearly simple', text }
}

export const register: Register = on => {
  // The tier the next main-loop turn will run on, and each running turn's tier.
  let pending: Tier | undefined
  const turns = new Map<string, Tier>()

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'gatekeeper',
      description: 'Model gatekeeper: /gatekeeper on | off | status',
    })

    return next(e)
  })

  on('command.run', { command: 'gatekeeper' }, async ($, e) => {
    const arg = e.args.trim().toLowerCase()
    if (arg === 'on' || arg === 'off') {
      await update($, mode, () => (arg === 'on' ? 'auto' : 'off'))
      $.ui.status(undefined)
    }
    const now = await read($, mode)
    const counts = await read($, tally)
    const route = await read($, last)

    return {
      text:
        `Gatekeeper is ${now === 'auto' ? 'on' : 'off'}. ` +
        `Easy turns go to ${CHEAP_MODEL}. ` +
        `This session: ${counts.cheap} cheap, ${counts.strong} strong.` +
        (route ? ` Last: ${route.tier} (${route.reason}).` : '') +
        ` Start a prompt with !cheap or !strong to choose by hand.`,
      isTextDisplayOnly: true,
    }
  })

  on('prompt.submit', async ($, e, next) => {
    if (e.command || e.isMeta || (await read($, mode)) === 'off') {
      pending = undefined
      return next(e)
    }

    const route = classify(e.text)
    pending = route.tier
    await update($, last, () => ({
      tier: route.tier,
      reason: route.reason,
      preview: route.text.slice(0, 60),
    } satisfies Route))
    await update($, tally, t => ({ ...t, [route.tier]: t[route.tier] + 1 }))

    return next(route.text === e.text ? e : { ...e, text: route.text })
  }).catch(($, e, next) => next(e)) // never block a prompt over a routing error

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined && pending) {
      turns.set(e.turnId, pending)
      $.ui.status(
        pending === 'cheap' ? `gatekeeper: ${CHEAP_MODEL}` : undefined,
      )
      pending = undefined
    }

    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    const isCheap = e.agentId === undefined && turns.get(e.turnId) === 'cheap'

    return yield* next(isCheap ? { ...e, model: CHEAP_MODEL } : e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      turns.delete(e.turnId)
    }

    return next(e)
  })
}
