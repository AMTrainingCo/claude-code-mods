# claude-code-mods

Three Claude Code mods (function-hook plugins):

- `model-gatekeeper`: routes easy prompts to Haiku, keeps hard ones on the session model.
- `plan-build`: Opus plans, Sonnet builds, Opus reviews, via `/plan-build <task>`.
- `usage-dashboard`: a live usage pane and status-line summary (`/usage-dashboard`).

Each folder is a standalone plugin with `.claude-plugin/plugin.json`, `hooks/hooks.json` and `hooks/register.tsx`.

## Install

In a terminal Claude Code session, one line per mod:

```
/plugin install model-gatekeeper --marketplace AMTrainingCo/claude-code-mods
/plugin install plan-build --marketplace AMTrainingCo/claude-code-mods
/plugin install usage-dashboard --marketplace AMTrainingCo/claude-code-mods
```

From a shell: `claude plugin install <mod> --marketplace AMTrainingCo/claude-code-mods`.

This repository is private, so the machine installing must be able to read it on GitHub (for example `gh auth login` then `gh auth setup-git`).
