// Probe a protected hosted deployment through `vercel curl` (handles Deployment Protection bypass).
// Run: npx tsx bench/hosted.mts <deployment-url>   (latency includes CLI process start: an upper bound, not a browser number)
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { createSession } from '../src/he';
import { features } from '../src/compute';
import { riskPlain } from '../src/scoring';
import { syntheticProfile } from '../src/synthetic';

const url = process.argv[2]; assert.ok(url, 'usage: hosted.mts <deployment-url>');
const call = (path: string, body: string) => {
  const f = join(tmpdir(), `ds-${process.pid}.json`); writeFileSync(f, body);
  const t = performance.now();
  const out = execFileSync('vercel', ['curl', path, '--deployment', url, '--', '-s', '-w', '\n%{http_code}', '-X', 'POST', '-H', 'content-type: application/json', '--data-binary', `@${f}`], { encoding: 'utf8', maxBuffer: 20e6 });
  const i = out.lastIndexOf('\n');
  return { ms: performance.now() - t, status: +out.slice(i + 1), text: out.slice(0, i), bytes: Buffer.byteLength(body) };
};
const p = syntheticProfile(7), x = features({ dob: p.dob, monthlyIncome: +p.monthlyIncome, monthlyDebt: +p.monthlyDebt, loanAmount: +p.loanAmount, tenureMonths: +p.tenureMonths }, new Date());
const s = await createSession();
const runs = [];
for (let i = 0; i < 8; i++) {
  const r = call('/api/encrypted', JSON.stringify(s.encrypt(x)));
  assert.equal(r.status, 200, `hosted /api/encrypted -> ${r.status}: ${r.text.slice(0, 200)}`);
  const { score } = s.decrypt(JSON.parse(r.text));
  assert.ok(Math.abs(score - riskPlain(x)) < 1e-4, `score drift ${score} vs ${riskPlain(x)}`);
  runs.push(r.ms);
}
const bad = call('/api/encrypted', JSON.stringify({ params: 'ckks-n8192-q60.40.40.60-s40', ct: 'AAAA'.repeat(500) }));
const leaky = call('/api/derived', JSON.stringify({ dtiBand: '<18%', incomeBand: '55-85k', ageBand: '31-39', loanBand: '4-7L', tenureBand: '<=20y', pan: 'ABCDE1234F' }));
runs.sort((a, b) => a - b);
console.log({ requestBytes: call.length && JSON.stringify(s.encrypt(x)).length, runs: runs.length, p50Ms: Math.round(runs[3]!), maxMs: Math.round(runs.at(-1)!), garbageCtStatus: bad.status, extraFieldStatus: leaky.status });
assert.equal(bad.status, 422); assert.equal(leaky.status, 422);
console.log('HOSTED PASS');
