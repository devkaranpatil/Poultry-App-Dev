// Runs `npm audit` on the backend's production dependencies and fails on any
// high or critical advisory that is not listed in backend/audit-allowlist.json.
// The allowlist has a review date; once it passes, the check fails again so the
// exceptions are looked at rather than forgotten.
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const backend = path.join(root, 'backend')
const allowlist = JSON.parse(readFileSync(path.join(backend, 'audit-allowlist.json'), 'utf8'))
const allowed = new Set(allowlist.advisories)
const BLOCKING = new Set(['high', 'critical'])

let raw
try {
  // A fixed command string (no user input), so running it through the shell is safe
  // and works with npm.cmd on Windows.
  raw = execSync('npm audit --omit=dev --json', {
    cwd: backend,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  })
} catch (err) {
  // npm audit exits non-zero when it finds anything; the JSON is still on stdout.
  raw = err.stdout
  if (!raw) throw err
}

const report = JSON.parse(raw)
const found = new Map()
for (const [pkg, vuln] of Object.entries(report.vulnerabilities ?? {})) {
  for (const via of vuln.via) {
    if (typeof via !== 'object' || !BLOCKING.has(via.severity)) continue
    const id = via.url.split('/').pop()
    found.set(id, `${pkg} ${via.severity}: ${via.title} (${via.url})`)
  }
}

const blocking = [...found].filter(([id]) => !allowed.has(id))
const allowedHits = [...found].filter(([id]) => allowed.has(id))
const stale = [...allowed].filter((id) => !found.has(id))
const today = new Date().toISOString().slice(0, 10)
const expired = allowedHits.length > 0 && today > allowlist.reviewBy

for (const [, line] of allowedHits) console.log(`allowed until ${allowlist.reviewBy}: ${line}`)
for (const id of stale) console.log(`no longer reported, remove from the allowlist: ${id}`)
for (const [, line] of blocking) console.error(`BLOCKING: ${line}`)
if (expired) {
  console.error(`The audit allowlist passed its review date (${allowlist.reviewBy}). Recheck it: ${allowlist.reason}`)
}

if (blocking.length > 0 || expired) process.exit(1)
console.log(`Backend audit: no high or critical advisories outside the allowlist (${allowedHits.length} allowed).`)
