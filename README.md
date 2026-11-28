# claude-code-mods

Three Claude Code mods (function-hook plugins):

- `model-gatekeeper`: routes easy prompts to Haiku, keeps hard ones on the session model.
- `plan-build`: Opus plans, Sonnet builds, Opus reviews, via `/plan-build <task>`.
- `usage-dashboard`: a live usage pane and status-line summary (`/usage-dashboard`).

Each folder is a standalone plugin with `.claude-plugin/plugin.json`, `hooks/hooks.json` and `hooks/register.tsx`.
