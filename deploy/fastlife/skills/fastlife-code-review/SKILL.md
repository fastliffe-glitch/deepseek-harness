---
name: fastlife-code-review
description: Use to review a branch, pull request, or substantial change against both repository standards and the originating specification.
---

# FASTLIFE Two-Axis Code Review

1. Pin the exact base commit/ref and inspect the complete diff, including untracked/new files.
2. Locate the originating request, approved design, and acceptance criteria. If none exists, state that the specification axis is limited.
3. Review the change on two independent axes:
   - **Specification:** every requirement is implemented; no scope is silently omitted or invented; edge cases and failure behavior are covered.
   - **Engineering standards:** correctness, maintainability, naming, duplication, data boundaries, error handling, security, performance, accessibility, and repository conventions.
4. Use independent DSH child agents for the two axes only when they are actually available. Otherwise perform separate passes and do not claim parallel review.
5. Prioritize findings by severity: blocker, high, medium, low. Each finding must include file/line, concrete failure scenario, impact, and evidence.
6. Check tests and CI evidence separately. A clean diff review is not proof that tests pass.
7. Do not edit the reviewed branch during review unless the user has asked for fixes. Report unresolved questions and residual risk.
