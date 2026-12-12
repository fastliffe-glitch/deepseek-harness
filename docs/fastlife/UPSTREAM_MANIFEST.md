# FASTLIFE CODE — Upstream provenance manifest

Review date: 2026-12-12. Upstream refs below are immutable commit SHAs observed during this review.

| Upstream | Commit | License observed | Reviewed source paths | FASTLIFE decision |
|---|---|---|---|---|
| obra/superpowers | `522986dabe61efd8bee711a6ffe30df679cf6195` | MIT | `skills/brainstorming/SKILL.md`, `skills/test-driven-development/SKILL.md`, `skills/systematic-debugging/SKILL.md`, `skills/verification-before-completion/SKILL.md` | Original DSH-native adaptations: Product Clarifier, TDD, systematic debugging, verification gate. No upstream scripts/runtime copied. |
| mattpocock/skills | `8497ce434abe59d36dc159ef47d46b4f84912c4f` | MIT | `skills/productivity/grill-me/SKILL.md`, `skills/engineering/tdd/SKILL.md`, `skills/engineering/code-review/SKILL.md` | Clarification, TDD and two-axis code-review methods adapted into native FASTLIFE skills. Matt's grill-me invokes a Claude-specific Skill tool; that invocation is not copied. |
| vercel-labs/skills | `d6a9216cb6f70efaec9906aa923dd4a3d4b1f5a3` | MIT | `skills/find-skills/SKILL.md`, `package.json` | Discovery/review workflow adapted. CLI package `skills@1.10.1` requires Node >=22.20.0; it is not installed into production because runtime `npx` would add an unpinned supply-chain step. |
| anthropics/skills | `c82f95bc9d46711013adb11f692bcd915f559ce0` | Per-skill licensing; `skills/webapp-testing/LICENSE.txt` is Apache-2.0 | `skills/webapp-testing/SKILL.md`, `skills/webapp-testing/LICENSE.txt` | Web-app test procedure adapted to native DSH; browser automation is only claimed when an actual browser tool/framework is installed. No repository-wide license assumption. |
| JuliusBrussee/caveman | `c5fea1e0b4f1a619f1c92f0ca5faa78d746bff97` | Apache-2.0 root license (repository also contains separately licensed components) | `skills/caveman-compress/SKILL.md`, `skills/caveman-evidence-review/SKILL.md` | Safe context-efficiency principles adapted. Upstream compression sends document text to a configured model provider; FASTLIFE forbids sending project data for compression without explicit approval. No proxy/binaries copied. |
| Mibayy/token-savior | `9d407c5827e7ad3ffdd76f2bd939ff972e2d2e12` | MIT | `README.md`, `pyproject.toml` | MCP server is a candidate, not installed. `token-savior-recall 4.24.0` requires Python >=3.11 and dependencies including MCP, PyYAML, tree-sitter language grammars, and watchfiles. No claimed token savings: upstream README itself labels headline results unverified and describes a withdrawn benchmark flaw. |
| czlonkowski/n8n-mcp | `e3e70ba11af4621674179a659451806da9801739` | MIT | `README.md`, `package.json`, `docs/CLAUDE_CODE_SETUP.md`, `data/skills/n8n-workflow-patterns/SKILL.md` | n8n workflow design skill adapted. Server package `n8n-mcp 2.107.0` requires Node `^22.23.4 || ^24.22.1 || >=26.12.1`; API management needs an n8n instance and API key. Server and target instance are not connected. |

## Adaptation and license note

FASTLIFE skill files were written as original, concise instructions for DSH and are not verbatim copies of upstream SKILL.md files. Upstream sources are credited above. If future commits vendor upstream source or copy substantial expressive text/code, include the applicable upstream license and notices alongside those exact files before merging.

## Runtime integration status

- DSH native skills: added under `deploy/fastlife/skills/`; `Dockerfile.fastlife` copies this entire directory to `/home/fastlife/.agents/skills/` at image build.
- Skills CLI: not installed; discovery procedure adapted.
- Caveman runtime/proxy: not installed; only safe principles adapted.
- Token Savior MCP: packaged in a dedicated Docker Python venv; disabled by default. MCP stdio smoke test is in container CI but has not run.
- n8n-MCP: packaged globally in Docker; disabled by default. Documentation/validation mode can run without an n8n instance; management tools require a user-configured instance and API key.
- Browser testing: skill added; no browser framework was installed by this change.
- Gemini V2: DSH-native provider profile, headless launcher, and usage logger added; offline contract tests are in CI, but no GitHub Actions run, live Gemini request, or deployment is yet confirmed.

No upstream repository was cloned wholesale, no paid account or n8n instance was created, and no secret was added to the repository.
