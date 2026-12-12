---
name: fastlife-tdd
description: Use before implementing a feature, bug fix, refactor, or behavior change when a test can express the expected behavior.
---

# FASTLIFE TDD — Red, Green, Refactor

1. Inspect the repository's existing test framework, conventions, and nearest related tests before editing.
2. Define one observable behavior and write the smallest meaningful regression test first.
3. Run that test before implementation. Confirm it fails for the intended reason; a syntax error or broken fixture is not a valid RED result.
4. Implement the smallest change that makes the test pass. Do not add speculative abstractions or unrelated cleanup.
5. Run the focused test again and confirm GREEN. Then run the relevant package suite and required typecheck/lint/build for the touched surface.
6. Refactor only after GREEN, keeping tests green.
7. For config-only or generated changes where a conventional unit test is unsuitable, define an equivalent validation (schema parse, config dump, smoke test) before changing the file.
8. Record exact commands, exit codes, and test counts. If the environment cannot run a check, mark it NOT RUN and explain why.

Do not delete existing tests merely because they fail. Do not claim a test passed unless its fresh output was observed.
