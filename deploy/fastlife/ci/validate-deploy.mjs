// FASTLIFE CODE — deploy configuration + secret hygiene check (zero deps).
// Verifies that what NORTHFLANK_DEPLOY.md tells the user to type matches the
// repository exactly (paths, port, health paths, branch, variables), that the
// Render blueprint still parses, and that no FASTLIFE file carries a secret.
// Usage: node deploy/fastlife/ci/validate-deploy.mjs   (exit 1 on any failure)
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const read = p => readFileSync(join(root, p), 'utf8')
let fails = 0, passes = 0
const ok = m => { passes++; console.log('PASS: ' + m) }
const ko = m => { fails++; console.log(`::error title=Deploy config::${m}`) }
const check = (cond, m) => (cond ? ok(m) : ko(m))

// 1. files the Northflank settings point to
for (const f of [
  'Dockerfile.fastlife', 'deploy/fastlife/start.sh', 'deploy/fastlife/proxy.mjs',
  'deploy/fastlife/fastlife.patch.yml', 'NORTHFLANK_DEPLOY.md', '.env.example', 'render.yaml',
  'deploy/fastlife/skills/fastlife-architect/SKILL.md',
  'deploy/fastlife/skills/fastlife-code-review/SKILL.md',
  'deploy/fastlife/skills/fastlife-context-efficiency/SKILL.md',
  'deploy/fastlife/skills/fastlife-debugger/SKILL.md',
  'deploy/fastlife/skills/fastlife-developer/SKILL.md',
  'deploy/fastlife/skills/fastlife-devops/SKILL.md',
  'deploy/fastlife/skills/fastlife-n8n-workflows/SKILL.md',
  'deploy/fastlife/skills/fastlife-orchestrator/SKILL.md',
  'deploy/fastlife/skills/fastlife-product-clarifier/SKILL.md',
  'deploy/fastlife/skills/fastlife-security/SKILL.md',
  'deploy/fastlife/skills/fastlife-skill-discovery/SKILL.md',
  'deploy/fastlife/skills/fastlife-systematic-debugging/SKILL.md',
  'deploy/fastlife/skills/fastlife-tdd/SKILL.md',
  'deploy/fastlife/skills/fastlife-tester/SKILL.md',
  'deploy/fastlife/skills/fastlife-ui/SKILL.md',
  'deploy/fastlife/skills/fastlife-verification-gate/SKILL.md',
  'deploy/fastlife/skills/fastlife-video/SKILL.md',
  'deploy/fastlife/skills/fastlife-webapp-testing/SKILL.md',
  'deploy/fastlife/video_mcp/server.py',
  'deploy/fastlife/video_mcp/video_tools.py',
  'deploy/fastlife/video_mcp/video-workflows.example.json',
  'deploy/fastlife/video_mcp/requirements.txt',
  'deploy/fastlife/video_mcp/tests/test_video_tools.py',
  'deploy/fastlife/video_mcp/README.md',
])
  check(existsSync(join(root, f)), `file exists: ${f}`)

const docker = read('Dockerfile.fastlife')
const port = (docker.match(/^EXPOSE\s+(\d+)/m) || [])[1]
check(port === '10000', `Dockerfile EXPOSE is 10000 (found ${port})`)
check(/^ENV .*PORT=10000/m.test(docker), 'Dockerfile sets PORT=10000 (Northflank does not inject PORT)')
check(/^USER fastlife/m.test(docker), 'image runs as the unprivileged user')
check(/CMD \["sh", "\/app\/deploy\/fastlife\/start.sh"\]/.test(docker), 'image starts deploy/fastlife/start.sh')
check(!/^\s*(ENV|ARG)\s+.*(DEEPSEEK_API_KEY|FASTLIFE_ACCESS_PASSWORD|GH_TOKEN|ARTEX_VIDEO_WORKER_TOKEN)\s*=/m.test(docker), 'no secret baked into the image (ENV/ARG)')

const proxy = read('deploy/fastlife/proxy.mjs')
check(proxy.includes("'/__fastlife/health'"), 'gateway serves /__fastlife/health (readiness)')
check(proxy.includes("'/__fastlife/live'"), 'gateway serves /__fastlife/live (liveness)')
check(/server\.listen\(PORT, '0\.0\.0\.0'/.test(proxy), 'gateway binds 0.0.0.0:$PORT')
const start = read('deploy/fastlife/start.sh')
check(start.includes('NF_HOSTS'), 'start.sh reads the Northflank domains (NF_HOSTS)')
check(start.includes('--trusted-host'), 'start.sh passes the public domain to DSH --trusted-host')
check(start.includes('--patch /app/deploy/fastlife/fastlife.patch.yml'), 'start.sh applies the FASTLIFE Agent Team defaults')
check(start.includes('video-workflows.example.json'), 'start.sh seeds the editable video workflow manifest')
check(docker.includes('python3-venv') && docker.includes('video_mcp/requirements.txt'), 'Dockerfile installs the isolated video MCP runtime')
const teamPatch = read('deploy/fastlife/fastlife.patch.yml')
check(teamPatch.includes('mcp-server-fastlife-video'), 'profile registers the optional FASTLIFE video MCP server')
check(teamPatch.includes('ARTEX_VIDEO_WORKER_URL') && teamPatch.includes('ARTEX_VIDEO_WORKER_TOKEN'), 'video MCP reads worker secrets from runtime environment')
check(teamPatch.includes('defaultEnabled: true'), 'new root Sessions enable Agent Teams by default')
check(teamPatch.includes('maxTasks: 256'), 'Agent Team task board has a bounded 256-task limit')

// 2. the guide matches the repository
const guide = read('NORTHFLANK_DEPLOY.md')
for (const [label, value] of [
  ['branch', 'fastlife-code'], ['Dockerfile path', '/Dockerfile.fastlife'], ['build context', '`/`'],
  ['port', '10000'], ['readiness path', '/__fastlife/health'], ['liveness path', '/__fastlife/live'],
  ['password variable', 'FASTLIFE_ACCESS_PASSWORD'], ['API key variable', 'DEEPSEEK_API_KEY'],
  ['repository', 'fastliffe-glitch/deepseek-harness'],
]) check(guide.includes(value), `NORTHFLANK_DEPLOY.md gives the exact ${label}: ${value}`)

// 3. .env.example has names only
const envEx = read('.env.example')
for (const line of envEx.split('\n')) {
  const m = line.match(/^(FASTLIFE_ACCESS_PASSWORD|DEEPSEEK_API_KEY|GEMINI_API_KEY|FASTLIFE_GEMINI_MODEL|FASTLIFE_USAGE_LOG|GH_TOKEN|FASTLIFE_GATE_SECRET|ARTEX_VIDEO_WORKER_URL|ARTEX_VIDEO_WORKER_TOKEN)=(.*)$/)
  if (m) check(m[2].trim() === '', `.env.example leaves ${m[1]} empty`)
}

// 4. Render blueprint still well-formed (kept for rollback, not used on Northflank)
const render = read('render.yaml')
check(/branch: fastlife-code/.test(render) && /dockerfilePath: \.\/Dockerfile\.fastlife/.test(render), 'render.yaml still points to fastlife-code / Dockerfile.fastlife')

// 5. workflow carries the switch the engine's own scripts/ci-workflow.spec.ts requires
check(/DSH_EXPERIMENTAL_TYPESCRIPT_COMPILER: \$\{\{ vars\.DSH_EXPERIMENTAL_TYPESCRIPT_COMPILER \}\}/.test(read('.github/workflows/fastlife-ci.yml')), 'fastlife-ci.yml carries the engine-required compiler switch')

// 6. secret scan over every FASTLIFE-added file
const files = []
const walk = d => { for (const n of readdirSync(join(root, d))) { const p = join(d, n); statSync(join(root, p)).isDirectory() ? walk(p) : files.push(p) } }
walk('deploy/fastlife'); walk('docs/fastlife')
files.push('Dockerfile.fastlife', 'render.yaml', '.env.example', 'NORTHFLANK_DEPLOY.md', '.github/workflows/fastlife-ci.yml', '.dockerignore')
const patterns = [
  [/sk-[A-Za-z0-9]{24,}/, 'DeepSeek/OpenAI-style API key'], [/gh[pousr]_[A-Za-z0-9]{30,}/, 'GitHub token'],
  [/github_pat_[A-Za-z0-9_]{40,}/, 'GitHub fine-grained token'], [/AKIA[0-9A-Z]{16}/, 'AWS key'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key'], [/nf-[a-z0-9]{8,}\.[A-Za-z0-9_-]{20,}/, 'Northflank API token'],
]
let hits = 0
for (const f of files) {
  if (!existsSync(join(root, f))) continue
  const text = read(f)
  for (const [re, what] of patterns) if (re.test(text)) { hits++; ko(`possible ${what} in ${f}`) }
}
if (!hits) ok(`no secret pattern in ${files.length} FASTLIFE files`)

console.log(`::notice title=Deploy config + secrets::passed=${passes} failures=${fails}`)
process.exit(fails ? 1 : 0)
