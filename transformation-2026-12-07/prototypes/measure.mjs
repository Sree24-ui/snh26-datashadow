import { createRequire } from 'module';
const require = createRequire('/Users/sreepadkulkarni/Desktop/snh26-datashadow/package.json');
const { chromium } = require('playwright');
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-precise-memory-info', '--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
const res = {};
for (const f of ['a-css', 'b-anime', 'c-three']) for (const mode of ['desktop', 'mobile4x', 'reduced', 'nogl']) {
  if (mode === 'nogl' && f !== 'c-three') continue;
  const ctx = await b.newContext(mode === 'mobile4x' ? { viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 }, reducedMotion: mode === 'reduced' ? 'reduce' : 'no-preference' });
  const p = await ctx.newPage();
  if (mode === 'mobile4x') { const c = await ctx.newCDPSession(p); await c.send('Emulation.setCPUThrottlingRate', { rate: 4 }); }
  await p.goto(`http://localhost:4190/${f}.html${mode === 'nogl' ? '?nogl' : ''}`, { waitUntil: 'load' });
  await p.waitForFunction(() => performance.getEntriesByName('ready').length);
  const ready = await p.evaluate(() => Math.round(performance.getEntriesByName('ready')[0].startTime));
  const gpu = await p.evaluate(() => { try { const g = document.createElement('canvas').getContext('webgl2'); const e = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(e.UNMASKED_RENDERER_WEBGL); } catch (e) { return 'none'; } });
  await p.evaluate(() => { window.__f = []; let l = performance.now(); const tick = n => { window.__f.push(n - l); l = n; if (window.__f.length < 400) requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  await p.click('#b');
  if (mode !== 'reduced' && mode !== 'nogl') await p.waitForTimeout(f === 'a-css' ? 2600 : 2900);
  await p.screenshot({ path: `shot-${f}-${mode}-mid.png` });
  await p.waitForTimeout(4000);
  await p.screenshot({ path: `shot-${f}-${mode}-end.png` });
  const r = await p.evaluate(() => { const a = window.__f.slice(5).sort((x, y) => x - y); return { frames: a.length, avgMs: +(a.reduce((s, x) => s + x, 0) / a.length).toFixed(1), p95Ms: +a[Math.floor(a.length * .95)].toFixed(1), heapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1), status: document.getElementById('status').textContent }; });
  res[`${f}/${mode}`] = { ready, gpu: gpu.slice(0, 60), ...r };
  await ctx.close();
}
await b.close(); console.log(JSON.stringify(res, null, 1));
