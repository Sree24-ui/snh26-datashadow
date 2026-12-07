// Loads the spatial route only when it is useful: the section is near the viewport (or a stage button is pressed),
// WebGL 2 works without a software fallback, and the reader has not chosen the flat map. Everything here is
// presentation. It reads the journey snapshot (run states and measured byte strings) and never sends a request.
import type { Snap } from './journey.js';
import type { SceneApi, Stage } from './scene3d.js';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const journey = $('journey'), host = $('sp-host'), overlay = $('sp-overlay'), note = $('sp-note');
const modeBtn = $<HTMLButtonElement>('sp-mode'), replayBtn = $<HTMLButtonElement>('sp-replay');
const stageBtns = [...document.querySelectorAll<HTMLButtonElement>('[data-stage]')];
const narrowQ = matchMedia('(max-width: 640px)'), reducedQ = matchMedia('(prefers-reduced-motion: reduce)');

const COPY: Record<Stage, [string, string]> = {
  overview: ['The route, in space', 'Left, on the light ground: your browser. The red glass is the privacy boundary. Right, on the dark ground: the bank’s side, with its policy desk at the back and the sealed computation chamber in front. Choose a stage to look closer. The scene shows the recorded states of your real run and sends nothing.'],
  browser: ['1 · Your browser', 'The green tablets are your identity details. They stay inside this chamber and are never sent. The dark key is the secret key, made in this page; it never leaves either.'],
  policy: ['2 · Bank policy', 'Five blue ranges cross the boundary, about 100 bytes. No identifier travels with them. The five slots light only after the bank’s policy has actually answered.'],
  compute: ['3 · Sealed computation', 'Your exact figures cross as one purple packet sealed with CKKS. The lattice of weights passes through it once: the bank multiplies the ciphertext by its weights without a key, so it reads neither your figures nor the answer.'],
  result: ['4 · The result returns sealed', 'The packet comes back still sealed and is opened only here, with the key that never left. This does not prove the bank computed honestly, and it does not hide the bank’s weights.'],
  kyc: ['5 · KYC lookup refused', 'A registry lookup would need your name and PAN. If anything tries to send them, the egress guard refuses before the request leaves. The red route appears only after a real refusal.'],
};
const BOARD: Partial<Record<Stage, string>> = { browser: 'Identity', policy: 'Five ranges', compute: 'Sealed packet', result: 'Assessment', kyc: 'KYC lookup' };

let api: SceneApi | null = null, snap: Snap | null = null, stage: Stage = 'overview';
let wanted = !new URLSearchParams(location.search).has('flat'), loading = false, onScreen = false;

function webgl2(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    // The caveat flag does not reject SwiftShader behind ANGLE, so check the renderer name as well.
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    const soft = !!info && /swiftshader|llvmpipe|softpipe|software|basic render/i.test(String(gl!.getParameter(info.UNMASKED_RENDERER_WEBGL)));
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl && !soft;
  } catch { return false; }
}
const capable = webgl2();

/** Write only on change, so redraws never re-announce or churn the DOM. */
function set(id: string, t: string) { const el = $(id); if (el.textContent !== t) el.textContent = t; }
function setNote(t: string) { note.textContent = t; note.hidden = !t; }
function setMode(spatial: boolean) {
  journey.classList.toggle('is-3d', spatial);
  modeBtn.textContent = spatial ? 'Show the flat map' : 'Show the spatial view';
  modeBtn.disabled = !capable;
  replayBtn.disabled = !(spatial && snap?.run);
}
function fallback(why: string) {
  api?.dispose(); api = null; loading = false;
  setMode(false); setNote(why);
}

async function load() {
  if (api || loading || !wanted || !capable) return;
  loading = true; setNote('Loading the spatial view. The flat map stays usable meanwhile.');
  performance.mark('spatial-start');
  try {
    const { mount } = await import('./scene3d.js');
    if (!wanted || api) { loading = false; if (!api) setNote(''); return; } // a newer load() already mounted
    const t0 = performance.now();
    journey.classList.add('is-3d'); // the host must have a size before the renderer measures it
    api = mount(host, overlay, {
      narrow: narrowQ.matches, reduced: reducedQ.matches,
      onSlow: () => fallback('This device drew the spatial view too slowly, so the flat map is shown instead.'),
      onLost: () => { setMode(false); setNote('The graphics context was lost. Showing the flat map until it is restored.'); },
      onRestored: () => { api?.dispose(); api = null; setNote(''); void load(); },
    });
    loading = false; setNote(''); setMode(true);
    performance.measure('spatial-ready', { start: 'spatial-start', detail: api.info() });
    // A static scene draws too few frames for the frame-time check, so judge the mount itself (not the download).
    if (performance.now() - t0 > 1500) { fallback('This device drew the spatial view too slowly, so the flat map is shown instead.'); return; }
    api.setVisible(onScreen && !document.hidden);
    if (snap) api.update(snap);
    if (stage !== 'overview') api.focus(stage);
  } catch {
    fallback('The spatial view could not load, so the flat map is shown.');
  }
}
function remount() { if (api) { api.dispose(); api = null; void load(); } }

function show(s: Stage) {
  stage = s;
  stageBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.stage === s)));
  const [title, text] = COPY[s];
  set('sp-title', title); set('sp-text', text); // announced: only the stage the reader chose
  const row = snap?.board.find((b) => b.stage === BOARD[s]);
  set('sp-live', s === 'overview'
    ? (snap?.run ? `This run: ranges ${snap.rangesBytes ?? 'not sent'}, sealed packet ${snap.sealedBytes ?? 'not sent'}.` : 'No run yet. Press See it run at the top, or run your own figures.')
    : row ? `Now: ${row.text}` : s === 'kyc' ? 'No refusal in this run. Try it under “Where each part ran”: Try sending it anyway.' : 'No run yet.');
  api?.focus(s);
}

/** Called by main.ts whenever the journey snapshot is redrawn. */
export function updateSpatial(s: Snap) {
  snap = s;
  replayBtn.disabled = !(api && s.run);
  api?.update(s);
  show(stage);
}

stageBtns.forEach((b) => b.addEventListener('click', () => { show(b.dataset.stage as Stage); void load(); }));
replayBtn.addEventListener('click', () => api?.replay());
modeBtn.addEventListener('click', () => {
  wanted = !journey.classList.contains('is-3d') && !api;
  if (wanted) void load(); else fallback('');
});
narrowQ.addEventListener('change', remount);
reducedQ.addEventListener('change', remount);
document.addEventListener('visibilitychange', () => api?.setVisible(onScreen && !document.hidden));
new IntersectionObserver(([e]) => { if (e?.isIntersecting) void load(); }, { rootMargin: '400px 0px' }).observe(journey);
new IntersectionObserver(([e]) => { onScreen = !!e?.isIntersecting; api?.setVisible(onScreen && !document.hidden); }).observe(host);

setMode(false);
if (!capable) setNote('This browser has no WebGL 2 (or only a software renderer), so the route is shown as a flat map.');
show('overview');
