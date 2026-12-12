// Browser entry for scripts/engines.ts: replays the golden fixtures in the
// page's own JS engine and posts the hashes back.
import golden from '../replays/golden.json'
import { decodeLog, fromBase64, replay, type SimParams } from '../../src/core/sim'

const out: Record<string, number> = {}
for (const c of (golden as { cases: Array<{ name: string; params: SimParams; log: string }> }).cases) {
  out[c.name] = replay(c.params, decodeLog(fromBase64(c.log))).summary.hash
}
void fetch('/result', { method: 'POST', body: JSON.stringify({ ua: navigator.userAgent, hashes: out }) })
