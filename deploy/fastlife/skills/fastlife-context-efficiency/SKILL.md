---
name: fastlife-context-efficiency
description: Use when working in large repositories or long sessions to reduce context and tool-output costs without losing correctness or privacy.
---

# FASTLIFE Context Efficiency

## Default strategy

- Search narrowly before reading whole files. Use symbol-aware navigation or an installed code-index MCP tool when it is actually connected; otherwise use the repository's native search and file tools.
- Read only the relevant ranges, then expand when surrounding context is needed.
- Prefer concise command output (diff --stat, targeted tests, bounded logs) while preserving exit codes and failure details.
- Reuse stable session IDs and project summaries when the DSH persistence layer is available. Verify the resumed session is the intended workspace before relying on its history.
- Keep a compact project handoff with current branch/commit, changed paths, test evidence, open blockers, and next step.

## Safe compression rules

- Never compress source code, commands, JSON/YAML/TOML, lockfiles, logs, test fixtures, secrets, or structured data.
- Do not send project memory or documentation to an external model for compression unless the user has explicitly approved that data transfer.
- If a user-approved natural-language note is compressed, preserve headings, links, paths, identifiers, dates, version numbers, requirements, and decisions exactly; keep a readable original backup and compare before replacing.
- Prefer summarizing into a separate derived note over overwriting source material.

## Token-saving integrations

- Token Savior MCP may be used only when its server is installed, connected, and its tools are visible in the current DSH session. Verify actual tool calls before claiming it improves navigation.
- Do not enable Bash rewriting, hooks, automatic memory writes, or cross-project indexing by default.
- Caveman-style compression is optional and must never be applied to code or security-sensitive files.
- Measure input/output tokens, latency, quality, and regression rate on the same task set before publishing savings. Vendor benchmark claims are not FASTLIFE measurements.
