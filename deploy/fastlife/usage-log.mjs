#!/usr/bin/env node
/**
 * Preserve DSH headless JSONL output and record only provider-reported token
 * usage. Prompts, tool arguments, tool results and credentials are never logged
 * to FASTLIFE_USAGE_LOG.
 */
import { spawn } from 'node:child_process'
import { appendFile, mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'

const args = process.argv.slice(2)
const child = spawn('dsh', args, { stdio: ['inherit', 'pipe', 'inherit'] })
process.on('SIGINT', () => child.kill('SIGINT'))
process.on('SIGTERM', () => child.kill('SIGTERM'))
let spawnFailed = false
let buffer = ''
let sessionId
let inputTokens = 0
let outputTokens = 0
let cacheReadTokens = 0
let cacheWriteTokens = 0
let reasoningTokens = 0
let usageSteps = 0
let logQueue = Promise.resolve()

function addUsage(event) {
  const usage = event?.usage
  if (!usage || typeof usage !== 'object') return
  const fields = ['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'reasoningTokens']
  if (!fields.some((key) => Number.isFinite(usage[key]))) return
  inputTokens += Number.isFinite(usage.inputTokens) ? usage.inputTokens : 0
  outputTokens += Number.isFinite(usage.outputTokens) ? usage.outputTokens : 0
  cacheReadTokens += Number.isFinite(usage.cacheReadTokens) ? usage.cacheReadTokens : 0
  cacheWriteTokens += Number.isFinite(usage.cacheWriteTokens) ? usage.cacheWriteTokens : 0
  reasoningTokens += Number.isFinite(usage.reasoningTokens) ? usage.reasoningTokens : 0
  usageSteps += 1
  const record = {
    type: 'usage_step',
    recordedAt: new Date().toISOString(),
    ...(sessionId ? { sessionId } : {}),
    usage: Object.fromEntries(fields.filter((key) => Number.isFinite(usage[key])).map((key) => [key, usage[key]])),
  }
  const target = process.env.FASTLIFE_USAGE_LOG
  if (target) {
    logQueue = logQueue.then(async () => {
      await mkdir(dirname(target), { recursive: true, mode: 0o700 })
      await appendFile(target, JSON.stringify(record) + '\n', { mode: 0o600 })
    })
  }
}

function handleLine(line) {
  if (line.length === 0) return
  try {
    const event = JSON.parse(line)
    if (event.type === 'session' && typeof event.sessionId === 'string') sessionId = event.sessionId
    if (event.type === 'status' && event.phase === 'step_end') addUsage(event)
  } catch {
    // Preserve unknown/non-JSON lines exactly; DSH owns the output contract.
  }
  process.stdout.write(line + '\n')
}

child.stdout.setEncoding('utf8')
child.stdout.on('data', (chunk) => {
  buffer += chunk
  let newline
  while ((newline = buffer.indexOf('\n')) >= 0) {
    handleLine(buffer.slice(0, newline).replace(/\r$/, ''))
    buffer = buffer.slice(newline + 1)
  }
})
child.on('error', (error) => {
  spawnFailed = true
  process.stderr.write('[fastlife-gemini] unable to start DSH: ' + error.message + '\n')
})
child.on('close', async (code, signal) => {
  if (buffer.length > 0) handleLine(buffer.replace(/\r$/, ''))
  try {
    await logQueue
  } catch (error) {
    process.stderr.write('[fastlife-gemini] usage log write failed: ' + error.message + '\n')
    process.exitCode = 1
    return
  }
  if (usageSteps > 0) {
    process.stderr.write(
      '[fastlife-gemini] provider-reported tokens: '
      + 'input=' + inputTokens
      + ' output=' + outputTokens
      + ' cache_read=' + cacheReadTokens
      + ' cache_write=' + cacheWriteTokens
      + ' reasoning=' + reasoningTokens + '\n',
    )
  } else {
    process.stderr.write('[fastlife-gemini] token usage unavailable from provider stream\n')
  }
  if (spawnFailed) process.exitCode = 127
  else if (signal) process.exitCode = 128 + (signal === 'SIGINT' ? 2 : signal === 'SIGTERM' ? 15 : 1)
  else if (typeof code === 'number') process.exitCode = code
})
