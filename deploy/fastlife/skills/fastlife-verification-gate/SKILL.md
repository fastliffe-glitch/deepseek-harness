---
name: fastlife-verification-gate
description: Use before claiming a task is complete, a bug is fixed, tests pass, a deployment is healthy, or a feature is operational.
---

# FASTLIFE Verification Gate

No completion claim without fresh evidence.

For every claim, identify and run the command or source that proves it, read the full relevant output, and check its exit status.

| Claim | Minimum evidence |
|---|---|
| File added or changed | Git diff / GitHub file read on the target branch |
| Test passes | Fresh test command, exit 0, failures counted |
| Build succeeds | Full build command, exit 0 |
| Type-safe | Project typecheck, exit 0 |
| MCP works | Server starts and a real tool call returns an expected result |
| Gemini works | Real request using server-side secret, response and usage metadata checked |
| Site is deployed | Deployment provider reports success and live health endpoint responds |
| Feature is complete | Acceptance criteria checked individually against implementation and evidence |

Never substitute a README, a config file, a green unrelated test, an agent's self-report, or a previous run for the required evidence.

Use four distinct labels: IMPLEMENTED, TESTED, LIVE-VALIDATED, DEPLOYED. A feature may have one status without the others. If a check cannot run in the current environment, say NOT RUN and identify the missing capability or credential.
