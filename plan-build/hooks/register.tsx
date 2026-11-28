import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Job, Stage } from '../types'

const PANE = 'plan-build'
const PLANNER_MODEL = 'opus'
const BUILDER_MODEL = 'sonnet'

const jobs = atom({ plugin: 'plan-build', key: 'jobs' } as const, [], {
  shape: 'jobs-1',
})

const plannerPrompt = (task: string) =>
  [
    'You are the PLANNER in a two-Claude team. Another Claude (the builder) will carry out your plan; it has not seen this conversation.',
    'Explore the codebase as needed but do NOT edit any files.',
    'Reply with a plan the builder can follow without guessing:',
    '1. Goal (one sentence) and what "done" looks like.',
    '2. Files to read and files to change, with paths.',
    '3. Numbered steps, each small and checkable.',
    '4. How to verify: the exact commands or tests to run.',
    '5. Risks and things NOT to touch.',
    '',
    `TASK: ${task}`,
  ].join('\n')

const builderPrompt = (task: string, plan: string) =>
  [
    'You are the BUILDER in a two-Claude team. A planner Claude wrote the plan below. Carry it out.',
    'Follow the steps in order, run the verification it names, and fix what fails.',
    'If a step is wrong or impossible, make the smallest sensible change and say so.',
    'End with a report: what you changed (files), what you ran and its result, and anything left undone.',
    '',
    `TASK: ${task}`,
    '',
    'PLAN:',
    plan,
  ].join('\n')

const reviewerPrompt = (task: string, plan: string, report: string) =>
  [
    'You are the PLANNER again, now reviewing the builder. Do NOT edit files.',
    'Check the actual code against the plan and the builder\'s report.',
    'Reply with VERDICT: PASS or VERDICT: NEEDS WORK, then a short list of any gaps or bugs, with paths.',
    '',
    `TASK: ${task}`,
    '',
    'PLAN:',
    plan,
    '',
    'BUILDER REPORT:',
    report,
  ].join('\n')

const STAGE_LABEL: Record<Stage, string> = {
  planning: `Planning (${PLANNER_MODEL})`,
  building: `Building (${BUILDER_MODEL})`,
  reviewing: `Reviewing (${PLANNER_MODEL})`,
  done: 'Done',
  failed: 'Failed',
}

function patch($: EngineInterface, id: number, fields: Partial<Job>) {
  return update($, jobs, list => list.map(j => (j.id === id ? { ...j, ...fields } : j)))
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'plan-build',
      description: 'Opus plans, Sonnet builds, Opus reviews: /plan-build <task>',
    })

    return next(e)
  })


  on('command.run', { command: 'plan-build' }, async ($, e) => {
    const task = e.args.trim()
    if (!task) {
      await $.ui.open({ id: PANE, title: 'Plan → Build' })
      return { text: 'Usage: /plan-build <what you want built>', isTextDisplayOnly: true }
    }

    const id = await $.clock.now()
    const spawned = await $.agent.spawn({
      prompt: plannerPrompt(task),
      subagentType: 'Plan',
      model: PLANNER_MODEL,
      description: 'plan-build: planner',
    })
    if (spawned.deny !== undefined || !spawned.agentId) {
      return { text: `Could not start the planner: ${spawned.deny ?? 'no agent id'}`, isTextDisplayOnly: true }
    }

    await update($, jobs, list =>
      [...list, { id, task, stage: 'planning', agentId: spawned.agentId } satisfies Job].slice(-10),
    )
    await $.ui.open({ id: PANE, title: 'Plan → Build' })

    return {
      text: `Planner started on: ${task}\nProgress is in the Plan → Build pane.`,
      isTextDisplayOnly: true,
    }
  })

  // Each agent's answer hands the job to the next Claude.
  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId === undefined) {
      return done
    }

    const job = (await read($, jobs)).find(
      j => j.agentId === e.agentId && (j.stage === 'planning' || j.stage === 'building' || j.stage === 'reviewing'),
    )
    if (!job) {
      return done
    }

    if (e.isAborted || !e.answer.trim()) {
      await patch($, job.id, { stage: 'failed', agentId: undefined, error: `${job.stage} stopped without an answer` })
      $.ui.toast('plan-build: a stage stopped without an answer')
      return done
    }

    if (job.stage === 'planning') {
      const plan = e.answer
      const builder = await $.agent.spawn({
        prompt: builderPrompt(job.task, plan),
        subagentType: 'general-purpose',
        model: BUILDER_MODEL,
        description: 'plan-build: builder',
      })
      await patch($, job.id, builder.deny !== undefined || !builder.agentId
        ? { stage: 'failed', plan, agentId: undefined, error: `builder refused: ${builder.deny ?? 'no id'}` }
        : { stage: 'building', plan, agentId: builder.agentId })
      $.ui.toast('plan-build: plan ready, builder started')
    } else if (job.stage === 'building') {
      const report = e.answer
      const reviewer = await $.agent.spawn({
        prompt: reviewerPrompt(job.task, job.plan ?? '', report),
        subagentType: 'Plan',
        model: PLANNER_MODEL,
        description: 'plan-build: reviewer',
      })
      await patch($, job.id, reviewer.deny !== undefined || !reviewer.agentId
        ? { stage: 'done', report, agentId: undefined, review: '(review could not start)' }
        : { stage: 'reviewing', report, agentId: reviewer.agentId })
      $.ui.toast('plan-build: build finished, review started')
    } else {
      await patch($, job.id, { stage: 'done', review: e.answer, agentId: undefined })
      const verdict = /VERDICT:\s*PASS/i.test(e.answer) ? 'PASS' : 'NEEDS WORK'
      $.ui.toast(`plan-build: review says ${verdict}`)
    }

    return done
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const list = await read($, jobs)
    const clip = (s: string | undefined, n: number) =>
      !s ? '' : s.length > n ? `${s.slice(0, n)}…` : s

    if (list.length === 0) {
      return (
        <Box flexDirection="column">
          <Text dimColor>No jobs yet.</Text>
          <Text dimColor>Run /plan-build &lt;task&gt; to start one.</Text>
        </Box>
      )
    }

    return (
      <Box flexDirection="column">
        {[...list].reverse().map(job => (
          <Box key={String(job.id)} flexDirection="column" marginBottom={1}>
            <Text bold>{clip(job.task, 80)}</Text>
            <Text color={job.stage === 'failed' ? 'red' : job.stage === 'done' ? 'green' : 'yellow'}>
              {STAGE_LABEL[job.stage]}
              {job.error ? ` — ${job.error}` : ''}
            </Text>
            {job.plan && <Text dimColor>Plan: {clip(job.plan, 400)}</Text>}
            {job.report && <Text dimColor>Build: {clip(job.report, 400)}</Text>}
            {job.review && <Text>Review: {clip(job.review, 400)}</Text>}
          </Box>
        ))}
      </Box>
    )
  })
}
