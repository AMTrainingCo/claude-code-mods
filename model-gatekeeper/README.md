# model-gatekeeper

Routes each prompt you type in Claude Code. Short, simple asks (questions, renames, git commands, formatting, "what is X") run on Haiku; anything with code blocks, long specs, or words like implement, refactor, debug, design or review stays on your session's model. Subagents are never rerouted.

- Start a prompt with `!cheap` or `!strong` to choose by hand.
- `/gatekeeper on|off|status` toggles it and shows how many turns went each way.
- The status line shows `gatekeeper: haiku` while a cheap turn runs.
