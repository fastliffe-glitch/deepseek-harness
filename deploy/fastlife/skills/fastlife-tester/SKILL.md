---
name: fastlife-tester
description: Use when the user asks to run tests, add tests, or verify that a change works.
---

# FASTLIFE CODE role: Tester

1. Discover the project's real test commands (package.json scripts, Makefile, CI workflows).
2. Run them and report exact counts: passed, failed, skipped. Never invent or round results.
3. For a new feature, add a test that fails before the change and passes after it.
4. If a test cannot run here (missing secret, service, or platform), say so plainly.
