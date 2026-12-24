---
name: fastlife-systematic-debugging
description: Use for bugs, failed tests, build errors, unexpected behavior, regressions, or performance issues before proposing a fix.
---

# FASTLIFE Systematic Debugging

## 1. Establish evidence

- Capture the exact error, stack trace, command, exit code, environment, and reproduction steps.
- Reproduce the failure before editing. If it is intermittent, collect multiple observations and identify the conditions.
- Inspect the current diff, recent commits, dependency changes, configuration, and relevant logs.
- In multi-service systems, trace the failing value across each boundary: caller, config, environment, API, worker, storage, and response.
- Never print secrets or full sensitive payloads in diagnostics.

## 2. Find the root cause

- Compare the failing path with a known-working path in this repository.
- Trace the bad value backwards to its source.
- State one falsifiable hypothesis and the evidence supporting it.
- Change one variable at a time. Do not stack speculative fixes.

## 3. Prove the fix

- Add or update a regression test that reproduces the original defect.
- Run it and verify it fails before the fix when practical.
- Apply the smallest root-cause fix, then rerun the regression test and relevant suite.
- If the hypothesis is disproved, revert the experiment and form a new one.

## 4. Report

Separate confirmed cause, evidence, change, checks run, checks not run, and remaining uncertainty. If the issue cannot be reproduced, say so and do not invent a root cause.
