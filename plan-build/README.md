# plan-build

A Claude-to-Claude pipeline. `/plan-build <task>` starts an Opus planner subagent that reads the code (without editing) and writes a step-by-step plan. When it finishes, a Sonnet builder subagent carries the plan out and reports back, then the Opus planner reviews the result against the plan and gives a PASS or NEEDS WORK verdict. Progress, the plan, the build report and the review appear in the "Plan → Build" pane, with a toast at each hand-off.
