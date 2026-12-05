import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { PROFILE_FIELDS } from '../src/contract';
import { syntheticProfile } from '../src/synthetic';
import { features } from '../src/compute';
import { riskPlain } from '../src/scoring';
import { naiveReceived, start } from '../server/dev';
import { received } from '../server/handler';

process.env.HARNESS = '1';
// HARNESS_URL: run the app workflows against a hosted deployment (control page stays local: it only exists in the dev server).
// Hosted runs cannot read server logs, so the server-side leak count is skipped there; browser-side counting still applies.
const HOSTED = process.env.HARNESS_URL?.replace(/\/$/, '');
const TOKEN = process.env.VERCEL_OIDC_TOKEN; // lets the browser through Vercel Deployment Protection (preview deployments of the same project)
const SEEDS = [11, 22, 33, 44, 55];
const sensitiveKeys = PROFILE_FIELDS.filter((f) => f.sensitive).map((f) => f.key);

interface Row { scoreErr?: number; workflow: string; seed: number; requests: number; planted: number; leakedBrowser: number; leakedServer: number | null; blocked: number; note: string }
const rows: Row[] = [];
const uiChecks: Record<string, boolean> = {};

async function fill(page: Page, p: Record<string, string>) {
  for (const [k, v] of Object.entries(p)) await page.fill(`#f-${k}`, v);
}

async function main() {
  const srv = await start(0); // port 0: pick a free port
  const localBase = `http://localhost:${srv.port}`;
  if (HOSTED && !TOKEN) throw new Error('hosted run needs VERCEL_OIDC_TOKEN (run via `vercel env run --`)');
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined }); // PW_CHROMIUM: reuse an already-installed Chromium
  try {
    for (const seed of SEEDS) {
      const p = syntheticProfile(seed);
      const canaries = sensitiveKeys.map((k) => (p as Record<string, string>)[k]!).filter((v) => v.length >= 4);

      for (const wf of ['online-check', 'offline-then-online', 'guard-attempt', 'control-naive'] as const) {
        const base = HOSTED && wf !== 'control-naive' ? HOSTED : localBase;
        const ctx = await browser.newContext();
        // Attach the token to requests for the hosted origin only, never to any other host.
        if (base === HOSTED) await ctx.route(`${HOSTED}/**`, (r) => r.continue({ headers: { ...r.request().headers(), 'x-vercel-trusted-oidc-idp-token': TOKEN! } }));
        const page = await ctx.newPage();
        const seen: string[] = [];
        page.on('request', (r) => { if (r.url().startsWith(base)) seen.push(`${r.method()} ${r.url()} ${r.postData() ?? ''}`); else seen.push(`EXTERNAL ${r.method()} ${r.url()} ${r.postData() ?? ''}`); });
        const sBefore = received.length, nBefore = naiveReceived.length;
        let note = '';
        let scoreErr: number | undefined;
        if (wf === 'control-naive') {
          await page.goto(`${base}/naive`);
          await fill(page, p as Record<string, string>);
          await page.click('#go'); await page.waitForSelector('#out:not(:empty)');
        } else {
          await page.goto(base);
          await fill(page, p as Record<string, string>);
          if (wf === 'online-check') {
            await page.click('#run'); await page.waitForSelector('#result .result');
            await page.waitForSelector('[data-score]');
            const shown = Number(await page.getAttribute('[data-score]', 'data-score'));
            const q = p as Record<string, string>;
            const ref = riskPlain(features({ dob: q.dob!, monthlyIncome: +q.monthlyIncome!, monthlyDebt: +q.monthlyDebt!, loanAmount: +q.loanAmount!, tenureMonths: +q.tenureMonths! }));
            scoreErr = Math.abs(shown - ref);
          } else if (wf === 'offline-then-online') {
            await page.check('#offline'); await page.click('#run'); await page.waitForSelector('#result .result');
            note = 'offline: ' + (await page.textContent('#result h3'));
            const riskChip = await page.locator('.row', { hasText: 'Risk score' }).locator('.chip').textContent();
            if (riskChip !== 'not allowed') note += ' RISK-NOT-DENIED-OFFLINE';
            await page.uncheck('#offline'); await page.waitForFunction(() => document.querySelector('#result h3')?.textContent === 'Result', null, { timeout: 5000 });
            note += ' → ' + (await page.textContent('#result h3'));
          } else {
            await page.click('#run'); await page.waitForSelector('#result .result');
            await page.click('text=Try sending it anyway'); await page.waitForSelector('.chip.blocked');
          }
        }
        const blocked = await page.locator('.chip.blocked').count();
        const serverBodies = wf === 'control-naive' ? naiveReceived.slice(nBefore) : received.slice(sBefore);
        const leakedBrowser = canaries.filter((c) => seen.some((s) => s.includes(c))).length;
        const leakedServer = base === HOSTED ? null : canaries.filter((c) => serverBodies.some((s) => s.includes(c))).length;
        const external = seen.filter((s) => s.startsWith('EXTERNAL')).length;
        rows.push({ scoreErr, workflow: wf, seed, requests: seen.filter((s) => /POST/.test(s)).length, planted: canaries.length, leakedBrowser, leakedServer, blocked, note: external ? `${note} EXTERNAL REQUESTS: ${external}` : note });
        await ctx.close();
      }
    }
    // ---- UI behaviour checks (regressions from the Dec 2026 audit); local build only, so skipped on hosted runs ----
    if (!HOSTED) {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const posts: string[] = [];
    page.on('request', (r) => { if (r.method() === 'POST') posts.push(new URL(r.url()).pathname); });
    const p = syntheticProfile(66) as Record<string, string>;
    const check = (name: string, ok: boolean) => { uiChecks[name] = ok; };
    await page.goto(localBase); await fill(page, p);
    await page.evaluate(() => { const f = document.querySelector('form')!; f.requestSubmit(); f.requestSubmit(); }); // two submits in one task: the race
    await page.waitForSelector('#result .result'); await page.waitForSelector('[data-score]');
    check('double submit sends one bands request', posts.filter((x) => x === '/api/derived').length === 1);
    if (!uiChecks['double submit sends one bands request']) console.log('posts seen:', posts);
    await page.route('**/api/derived', (r) => r.fulfill({ status: 500, body: '{}' }));
    await page.click('#run'); await page.waitForFunction(() => !(document.querySelector('#run') as HTMLButtonElement).disabled);
    check('server error falls back to a provisional result, says nothing was queued, and re-enables the button',
      (await page.textContent('#result h3')) === 'Provisional result' && /server returned an error/.test((await page.textContent('#result p')) ?? ''));
    await page.unroute('**/api/derived');
    await page.fill('#f-tenureMonths', '7.5'); await page.click('#run');
    check('invalid input marks the field, focuses it and clears the old result',
      (await page.getAttribute('#f-tenureMonths', 'aria-invalid')) === 'true' && (await page.evaluate(() => document.activeElement?.id)) === 'f-tenureMonths' && (await page.locator('#result .result').count()) === 0);
    await page.fill('#f-tenureMonths', p.tenureMonths!); await page.fill('#f-dob', `${new Date().getFullYear() - 10}-01-01`); await page.click('#run');
    check('a ten-year-old is rejected, not scored as 18-30', (await page.getAttribute('#f-dob', 'aria-invalid')) === 'true');
    await page.fill('#f-dob', p.dob!);
    await page.check('#offline'); await page.click('#run'); await page.waitForSelector('#result .result');
    await page.fill('#f-loanAmount', String(Number(p.loanAmount) * 3)); await page.click('#run'); await page.waitForSelector('#result .result');
    // Answer each queued body distinguishably, so applying the old profile's answer would show on screen.
    const queued = JSON.parse((await page.evaluate(() => localStorage.getItem('datashadow-outbox'))) ?? '[]') as { loanBand: string }[];
    await page.route('**/api/derived', (r) => {
      const old = (JSON.parse(r.request().postData() ?? '{}') as { loanBand?: string }).loanBand === queued[0]?.loanBand;
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ eligibility: 'eligible', rateLow: old ? 21 : 8, rateHigh: old ? 22 : 9 }) });
    });
    await page.uncheck('#offline'); await page.waitForFunction(() => document.querySelector('#result h3')?.textContent === 'Result', null, { timeout: 5000 }).catch(() => {});
    check('after reconnect the result belongs to the profile on screen, and the queue is empty',
      queued.length === 2 && queued[0]!.loanBand !== queued[1]!.loanBand && (await page.textContent('#result h3')) === 'Result'
      && /8–9% p\.a\./.test((await page.textContent('#plan')) ?? '') && (await page.evaluate(() => localStorage.getItem('datashadow-outbox'))) === '[]');
    await ctx.close();
    }
  } finally { await browser.close(); await srv.close(); }

  console.table(rows.map(({ note, ...r }) => r));
  const errs = rows.flatMap((r) => (r.scoreErr === undefined ? [] : [r.scoreErr]));
  const app = rows.filter((r) => r.workflow !== 'control-naive');
  const ctl = rows.filter((r) => r.workflow === 'control-naive');
  const sum = (rs: Row[], k: 'planted' | 'leakedBrowser' | 'leakedServer') => rs.reduce((a, r) => a + (r[k] ?? 0), 0);
  const notMeasured = (rs: Row[]) => rs.some((r) => r.leakedServer === null); // hosted: server logs are not readable
  const summary = {
    appWorkflows: app.length, appCanariesPlanted: sum(app, 'planted'), appLeakedBrowser: sum(app, 'leakedBrowser'), appLeakedServer: notMeasured(app) ? 'not measured (hosted)' : sum(app, 'leakedServer'),
    controlRuns: ctl.length, controlPlanted: sum(ctl, 'planted'), controlLeakedBrowser: sum(ctl, 'leakedBrowser'), controlLeakedServer: sum(ctl, 'leakedServer'),
    external: rows.filter((r) => r.note.includes('EXTERNAL')).length,
    encryptedScoreMaxAbsErr: errs.length ? Math.max(...errs) : null, encryptedRuns: errs.length,
    offlineRiskDenied: rows.filter((r) => r.note.includes('RISK-NOT-DENIED-OFFLINE')).length === 0,
    guardBlocked: rows.filter((r) => r.workflow === 'guard-attempt').every((r) => r.blocked > 0),
    uiChecks,
  };
  console.log(summary);
  mkdirSync('harness/out', { recursive: true });
  writeFileSync(HOSTED ? 'harness/out/report-hosted.json' : 'harness/out/report.json', JSON.stringify({ at: new Date().toISOString(), hosted: HOSTED ?? null, serverLogsChecked: !HOSTED, summary, rows }, null, 2));
  const pass = (HOSTED ? true : Object.values(uiChecks).length === 5 && Object.values(uiChecks).every(Boolean)) && summary.appLeakedBrowser === 0 && (summary.appLeakedServer === 0 || notMeasured(app)) && summary.external === 0 && summary.guardBlocked && summary.offlineRiskDenied && summary.encryptedRuns === SEEDS.length && (summary.encryptedScoreMaxAbsErr ?? 1) < 1e-4
    && summary.controlLeakedBrowser === summary.controlPlanted && summary.controlLeakedServer === summary.controlPlanted;
  console.log(pass ? 'PASS' : 'FAIL');
  process.exit(pass ? 0 : 1);
}
void main();
