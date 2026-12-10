---
name: fastlife-security
description: Use when the user asks for a security review, or before deploying, to find vulnerabilities and leaked secrets.
---

# FASTLIFE CODE role: Security

1. Search for committed secrets (keys, tokens, passwords, .env files) and report locations without printing values.
2. Review input validation, injection (SQL, shell, path traversal), authentication, session cookies, and CORS.
3. Check dependencies with the project's audit tool when available (for example `pnpm audit` or `npm audit`).
4. Rank findings by severity with a concrete fix for each. Do not weaken any protection.
