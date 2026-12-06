// The privacy journey: a transit map drawn from the live run. Every state comes from the caller's snapshot of real
// run state and the egress log; nothing here starts, times or invents network activity.
export type St = 'idle' | 'wait' | 'active' | 'done' | 'failed' | 'queued' | 'blocked';
export interface Snap {
  run: boolean;
  blueOut: St; policy: St; blueBack: St; afford: St;
  seal: St; purpleOut: St; compute: St; purpleBack: St; unseal: St;
  result: St; kyc: St;
  rangesBytes?: string; sealedBytes?: string; // measured from the egress log, never estimated
  board: { stage: string; where: string; state: St; text: string; line: 'g' | 'bl' | 'pu' | 'k' | 'hub' }[];
}

type Line = 'g' | 'bl' | 'pu' | 'k';
type Layout = 'h' | 'v';
interface Seg { line: Line; plane: 'b' | 's'; key: keyof Snap | 'fixed'; d: Record<Layout, string> }
interface Stop { key: keyof Snap | 'fixed'; line: Line; label: string; at: Record<Layout, [number, number]>; lab: Record<Layout, [number, number, 'start' | 'middle' | 'end']> }

// Two hand-laid geometries of one map: horizontal (browser left, server right) and vertical (browser top, server below).
const SEAM = { h: 560, v: 560 };
const SEGS: Seg[] = [
  { line: 'g', plane: 'b', key: 'fixed', d: { h: 'M80 95 H446', v: 'M40 84 V296' } },
  { line: 'bl', plane: 'b', key: 'blueOut', d: { h: 'M80 165 H560', v: 'M75 84 V560' } },
  { line: 'bl', plane: 's', key: 'blueOut', d: { h: 'M560 165 H760', v: 'M75 560 V720' } },
  { line: 'bl', plane: 's', key: 'blueBack', d: { h: 'M760 165 H820 Q850 165 850 195 V315 Q850 345 820 345 H560', v: 'M75 720 V770 Q75 800 105 800 H330 Q360 800 360 770 V560' } },
  { line: 'bl', plane: 'b', key: 'blueBack', d: { h: 'M560 345 H200', v: 'M360 560 V140' } },
  { line: 'pu', plane: 'b', key: 'purpleOut', d: { h: 'M80 235 H560', v: 'M110 84 V560' } },
  { line: 'pu', plane: 's', key: 'purpleOut', d: { h: 'M560 235 H905', v: 'M110 560 V820' } },
  { line: 'pu', plane: 's', key: 'purpleBack', d: { h: 'M905 235 H920 Q950 235 950 265 V375 Q950 405 920 405 H560', v: 'M110 820 V880 Q110 910 140 910 H355 Q385 910 385 880 V560' } },
  { line: 'pu', plane: 'b', key: 'purpleBack', d: { h: 'M560 405 H200', v: 'M385 560 V140' } },
  { line: 'k', plane: 'b', key: 'kyc', d: { h: 'M80 285 H540', v: 'M145 84 V540' } },
];
const STOPS: Stop[] = [
  { key: 'fixed', line: 'g', label: 'ID formats checked', at: { h: [200, 95], v: [40, 160] }, lab: { h: [200, 76, 'middle'], v: [165, 165, 'start'] } },
  { key: 'fixed', line: 'bl', label: 'Ranges extracted', at: { h: [220, 165], v: [75, 210] }, lab: { h: [220, 146, 'middle'], v: [165, 215, 'start'] } },
  { key: 'seal', line: 'pu', label: 'Figures sealed', at: { h: [220, 235], v: [110, 260] }, lab: { h: [220, 216, 'middle'], v: [165, 265, 'start'] } },
  { key: 'policy', line: 'bl', label: 'Bank policy', at: { h: [760, 165], v: [75, 720] }, lab: { h: [760, 146, 'middle'], v: [165, 725, 'start'] } },
  { key: 'compute', line: 'pu', label: 'Blind compute', at: { h: [905, 235], v: [110, 820] }, lab: { h: [905, 216, 'middle'], v: [165, 825, 'start'] } },
  { key: 'afford', line: 'g', label: 'Affordability', at: { h: [330, 345], v: [360, 390] }, lab: { h: [330, 326, 'middle'], v: [346, 395, 'end'] } },
  { key: 'unseal', line: 'pu', label: 'Unsealed here', at: { h: [330, 405], v: [385, 450] }, lab: { h: [330, 432, 'middle'], v: [371, 455, 'end'] } },
];
// Packet routes (travelled once per real request) and where each packet rests in each state.
const ROUTE = {
  pu: { h: ['M256 235 H867', 'M905 235 H920 Q950 235 950 265 V375 Q950 405 920 405 H372'], v: ['M110 296 V784', 'M110 820 V880 Q110 910 140 910 H355 Q385 910 385 880 V490'] },
  bl: { h: ['M220 165 H722', 'M760 165 H820 Q850 165 850 195 V315 Q850 345 820 345 H372'], v: ['M75 210 V684', 'M75 720 V770 Q75 800 105 800 H330 Q360 800 360 770 V424'] },
};
const REST: Record<'pu' | 'bl', Record<Layout, [number, number][]>> = { // [sealing, at the server, back in the browser]
  pu: { h: [[256, 235], [867, 235], [372, 405]], v: [[110, 296], [110, 784], [385, 490]] },
  bl: { h: [[220, 165], [722, 165], [372, 345]], v: [[75, 210], [75, 684], [360, 424]] },
};

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const st = (s: Snap, k: keyof Snap | 'fixed'): St => (k === 'fixed' ? (s.run ? 'done' : 'idle') : (s[k] as St));

/** Where a packet rests for a state, and the route it travels to get there (only on a state change). */
function packet(s: Snap, line: 'pu' | 'bl', L: Layout, prev: Snap | null): string {
  const out = line === 'pu' ? s.purpleOut : s.blueOut;
  const back = line === 'pu' ? s.purpleBack : s.blueBack;
  const was = prev ? (line === 'pu' ? [prev.purpleOut, prev.purpleBack] : [prev.blueOut, prev.blueBack]) : [];
  const rest = REST[line][L];
  let at: [number, number] | null = null, route: string | null = null;
  if (back === 'done') { at = rest[2]!; if (was[1] !== 'done') route = ROUTE[line][L][1]!; }
  else if (out === 'active' || out === 'done') { at = rest[1]!; if (was[0] !== 'active' && was[0] !== 'done') route = ROUTE[line][L][0]!; }
  else if (line === 'pu' && s.seal === 'active') at = rest[0]!;
  if (!at) return '';
  const opened = back === 'done';
  const body = line === 'pu'
    ? `<rect x="-13" y="-13" width="26" height="26" rx="5" class="pk-body"/>${opened ? '<path d="M-7 -2 L0 -9 L7 -2" class="pk-open"/>' : '<circle r="6" class="pk-seal"/>'}`
    : '<rect x="-14" y="-9" width="28" height="18" rx="9" class="pl-body"/><text y="4" text-anchor="middle" class="pl-t">5</text>';
  const motion = route && !reduced() ? `<animateMotion dur="${line === 'pu' ? 1.6 : 1.1}s" fill="freeze" begin="indefinite" path="${route}"/>` : '';
  const pos = motion ? '' : ` transform="translate(${at[0]} ${at[1]})"`;
  const pulse = (line === 'pu' && (s.seal === 'active' || s.compute === 'active')) || (line === 'bl' && s.policy === 'active') ? ' pulse' : '';
  return `<g class="pk ${line}${pulse}"${pos}>${motion}${body}</g>`;
}

function svg(s: Snap, L: Layout, prev: Snap | null): string {
  const [w, hgt] = L === 'h' ? [1000, 440] : [400, 940];
  const seam = SEAM[L];
  const planes = L === 'h'
    ? `<rect class="pl-b" width="${seam}" height="${hgt}"/><rect class="pl-s" x="${seam}" width="${w - seam}" height="${hgt}"/>
       <text class="plane-t" x="22" y="32">THIS BROWSER</text><text class="plane-t s" x="${w - 22}" y="32" text-anchor="end">BANK SERVER · NO DECRYPTION KEY</text>
       <line class="seam" x1="${seam}" y1="0" x2="${seam}" y2="${hgt}"/><rect class="seam-tag" x="${seam - 78}" y="${hgt - 30}" width="156" height="22" rx="11"/><text class="seam-t" x="${seam}" y="${hgt - 15}" text-anchor="middle">PRIVACY BOUNDARY</text>`
    : `<rect class="pl-b" width="${w}" height="${seam}"/><rect class="pl-s" y="${seam}" width="${w}" height="${hgt - seam}"/>
       <text class="plane-t" x="20" y="36">THIS BROWSER</text><text class="plane-t s" x="165" y="${seam + 44}">BANK SERVER</text><text class="plane-t s" x="165" y="${seam + 60}">NO DECRYPTION KEY</text>
       <line class="seam" x1="0" y1="${seam}" x2="${w}" y2="${seam}"/><rect class="seam-tag" x="168" y="${seam - 11}" width="150" height="22" rx="11"/><text class="seam-t" x="243" y="${seam + 4}" text-anchor="middle">PRIVACY BOUNDARY</text>`;
  // A queued request has not crossed: beyond the closed gate its route stays unlit.
  const segs = SEGS.map((g) => { const x = st(s, g.key); return `<path class="seg ${g.line} ${g.plane} ${g.plane === 's' && x === 'queued' ? 'wait' : x}" d="${g.d[L]}"/>`; }).join('');
  // Fixed furniture: origin and assessment hubs, the green buffer stop, the KYC refusal, closed gates when offline.
  const hubs = L === 'h'
    ? `<rect class="hub" x="40" y="62" width="40" height="248" rx="20"/><text class="lab" x="60" y="52" text-anchor="middle">Your details</text>
       <rect class="hub res ${s.result}" x="160" y="322" width="40" height="106" rx="20"/><text class="lab" x="148" y="379" text-anchor="end">Assessment</text>
       <line class="buffer" x1="452" y1="74" x2="452" y2="116"/><text class="lab g" x="440" y="70" text-anchor="end">Identity stops here</text><text class="sub" x="440" y="126" text-anchor="end">name · PAN · Aadhaar · contact</text>
       <text class="sub k ${s.kyc}" x="530" y="276" text-anchor="end">${s.kyc === 'blocked' ? 'KYC lookup refused' : 'KYC lookup by name/PAN'}</text><path class="x ${s.kyc}" d="M542 277 l16 16 m0 -16 l-16 16"/>
       ${s.rangesBytes ? `<text class="meas bl" x="${seam + 16}" y="190">5 ranges · ${s.rangesBytes} sent</text>` : ''}
       ${s.sealedBytes ? `<text class="meas pu" x="${seam + 16}" y="260">sealed packet · ${s.sealedBytes} sent</text>` : ''}`
    : `<rect class="hub" x="22" y="58" width="142" height="28" rx="14"/><text class="lab" x="174" y="77">Your details</text>
       <rect class="hub res ${s.result}" x="338" y="112" width="54" height="28" rx="14"/><text class="lab" x="330" y="131" text-anchor="end">Assessment</text>
       <line class="buffer" x1="24" y1="302" x2="56" y2="302"/><text class="lab g" x="165" y="307">Identity stops here</text>
       <text class="sub k ${s.kyc}" x="165" y="520">${s.kyc === 'blocked' ? 'KYC lookup refused' : 'KYC lookup by name/PAN'}</text><path class="x ${s.kyc}" d="M137 542 l16 16 m0 -16 l-16 16"/>`;
  const gate = (y: number) => L === 'h'
    ? `<rect class="gate" x="${seam - 4}" y="${y - 14}" width="8" height="28" rx="2"/>`
    : `<rect class="gate" x="${y - 14}" y="${seam - 4}" width="28" height="8" rx="2"/>`;
  const gates = (s.blueOut === 'queued' ? gate(L === 'h' ? 165 : 75) : '') + (s.purpleOut === 'queued' ? gate(L === 'h' ? 235 : 110) : '');
  const stops = STOPS.map((p) => {
    const [x, y] = p.at[L], [lx, ly, a] = p.lab[L];
    const plane = p.key === 'policy' || p.key === 'compute' ? 's' : 'b';
    return `<circle class="stop ${p.line} ${plane} ${st(s, p.key)}" cx="${x}" cy="${y}" r="9"/><text class="lab ${plane} ${st(s, p.key)}" x="${lx}" y="${ly}" text-anchor="${a}">${p.label}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${w} ${hgt}" class="map-svg ${L}" focusable="false">${planes}${segs}${gates}${hubs}${stops}${packet(s, 'bl', L, prev)}${packet(s, 'pu', L, prev)}</svg>`;
}

let last = '';
let prev: Snap | null = null;
/** Redraws only when a state changes, so an animation in progress is never restarted by an unrelated render. */
export function renderJourney(host: HTMLElement, board: HTMLElement, s: Snap) {
  const key = JSON.stringify(s);
  if (key === last) return;
  last = key;
  host.innerHTML = svg(s, 'h', prev) + svg(s, 'v', prev); // static template: only fixed labels and measured byte strings
  host.querySelectorAll<SVGAnimationElement>('animateMotion').forEach((m) => m.beginElement());
  prev = s;
  board.replaceChildren(...s.board.map((b) => {
    const li = document.createElement('li');
    li.className = `stage l-${b.line} ${b.state}`;
    const head = document.createElement('div'); head.className = 'stage-h';
    const name = document.createElement('b'); name.textContent = b.stage;
    const where = document.createElement('span'); where.className = 'stage-w'; where.textContent = b.where;
    head.append(name, where);
    const t = document.createElement('p'); t.textContent = b.text;
    li.append(head, t);
    return li;
  }));
}
