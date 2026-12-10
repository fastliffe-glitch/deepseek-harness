// Turns a vitest JUnit report into GitHub annotations so exact counts are
// readable from the public check-runs API. Exit code mirrors failures.
import { readFileSync, existsSync } from 'node:fs'
const [file, label] = process.argv.slice(2)
if (!existsSync(file)) { console.log(`::error title=${label}::no JUnit report produced (run crashed or timed out)`); process.exit(1) }
const xml = readFileSync(file, 'utf8')
const cases = [...xml.matchAll(/<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g)]
let failed = [], skipped = 0
for (const [, attrs, , body = ''] of cases) {
  if (/<(failure|error)\b/.test(body)) failed.push((attrs.match(/classname="([^"]*)"/)?.[1] || '') + ' > ' + (attrs.match(/\sname="([^"]*)"/)?.[1] || ''))
  else if (/<skipped\b/.test(body)) skipped++
}
const total = cases.length, passed = total - failed.length - skipped
const line = `${label}: total=${total} passed=${passed} failed=${failed.length} skipped=${skipped}`
console.log(`::notice title=${label}::${line}`)
for (const f of failed.slice(0, 40)) console.log(`::error title=${label} failed::${f.replace(/[\r\n]+/g, ' ').slice(0, 400)}`)
process.exit(failed.length ? 1 : 0)
