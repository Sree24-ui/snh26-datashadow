// The spatial route: a Three.js presentation of the same snapshot the transit map draws. Loaded on demand by
// spatial.ts. It receives only run states and byte strings measured from the egress log (never a form value),
// starts no network activity, and renders on demand: the loop runs only while something is moving.
import {
  ACESFilmicToneMapping, AmbientLight, BoxGeometry, BufferGeometry, CapsuleGeometry, CatmullRomCurve3, Color,
  CylinderGeometry, DirectionalLight, EdgesGeometry, Group, LineBasicMaterial, LineSegments, Material, Mesh,
  MeshPhysicalMaterial, MeshStandardMaterial, Object3D, PCFShadowMap, PerspectiveCamera, PMREMGenerator,
  Scene, TubeGeometry, Vector3, WebGLRenderer,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Snap } from './journey.js';

export type Stage = 'overview' | 'browser' | 'policy' | 'compute' | 'result' | 'kyc';
export interface SceneApi {
  update(s: Snap): void;
  focus(stage: Stage): void;
  replay(): void;
  setVisible(v: boolean): void;
  dispose(): void;
  info(): { geometries: number; textures: number; programs: number; calls: number };
}
interface Opts { narrow: boolean; reduced: boolean; onSlow(): void; onLost(): void; onRestored(): void }

// Brand colours, read once from theme.css so the scene and the page cannot drift apart.
const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || '#000';
const C = {
  sheet: css('--sheet'), bone: css('--bone'), desk: css('--desk'), server: css('--server'), ink: css('--ink'), print: css('--print'),
  g: css('--flow-local'), bl: css('--flow-ranges'), blD: css('--flow-ranges-d'), pu: css('--flow-encrypted'),
  puD: css('--flow-encrypted-d'), sig: css('--signal'), sigD: css('--signal-d'), vellum: css('--vellum'),
};

const easeOut = (k: number) => 1 - Math.pow(2, -10 * k);
const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

// World layout. Browser on the light ground at left, the privacy boundary as a standing sheet of red glass,
// the bank's side on the dark slab: policy at the back, the sealed computation chamber at the front.
const P = {
  browser: new Vector3(-3.25, 0, 0), boundaryX: -1.25, policy: new Vector3(0.95, 0, -1.05), compute: new Vector3(3.15, 0, 0.55),
};
const lane = (pts: [number, number][], y = 0.11) => new CatmullRomCurve3(pts.map(([x, z]) => new Vector3(x, y, z)), false, 'catmullrom', 0.2);
const ROUTE = {
  bl: lane([[-2.1, -0.45], [-1.25, -0.45], [-0.3, -0.75], [0.25, -1.05]]),
  pu: lane([[-2.1, 0.25], [-1.25, 0.25], [0.8, 0.35], [2.3, 0.55]]),
  k: lane([[-2.1, 0.62], [-1.32, 0.62]]),
};
const AT_BOUNDARY = 0.36; // fraction of the blue/purple lanes where the boundary sits

const POSES: Record<'wide' | 'narrow', Record<Stage, [Vector3, Vector3]>> = {
  wide: {
    overview: [new Vector3(0.2, 6.2, 9.9), new Vector3(0.0, 0.75, -0.3)],
    browser: [new Vector3(-4.2, 3.0, 4.9), new Vector3(-2.9, 0.5, 0)],
    policy: [new Vector3(-0.4, 3.2, 4.0), new Vector3(0.6, 0.35, -0.8)],
    compute: [new Vector3(5.4, 3.3, 5.4), new Vector3(2.4, 0.45, 0.2)],
    result: [new Vector3(-0.2, 3.0, 5.4), new Vector3(-2.2, 0.45, 0.1)],
    kyc: [new Vector3(-2.6, 2.2, 4.0), new Vector3(-1.6, 0.4, 0.5)],
  },
  // Phone: recomposed, not shrunk. Seen from the browser's side, so the browser is near and large, the boundary
  // faces the reader, and the bank's side recedes behind it.
  narrow: {
    overview: [new Vector3(-9.8, 7.6, 3.6), new Vector3(-0.2, -0.1, 0.2)],
    browser: [new Vector3(-6.4, 2.8, 2.2), new Vector3(-3.0, 0.5, 0)],
    policy: [new Vector3(-2.6, 3.0, 1.6), new Vector3(0.9, 0.3, -0.9)],
    compute: [new Vector3(-0.8, 2.6, 3.4), new Vector3(3.0, 0.4, 0.5)],
    result: [new Vector3(-5.6, 2.6, 3.6), new Vector3(-2.4, 0.4, 0.1)],
    kyc: [new Vector3(-4.4, 1.9, 3.0), new Vector3(-1.4, 0.4, 0.6)],
  },
};

interface Tween { t0: number; dur: number; step(k: number): void; done?(): void }

export function mount(host: HTMLElement, overlay: HTMLElement, o: Opts): SceneApi {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'default', failIfMajorPerformanceCaveat: true });
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, o.narrow ? 1.5 : 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  host.prepend(canvas);

  const scene = new Scene();
  scene.background = new Color(C.desk); // the sheet lies on the desk, as on the page
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.04).texture;
  room.traverse((m) => { const x = m as Mesh; x.geometry?.dispose(); (x.material as Material | undefined)?.dispose?.(); });
  pmrem.dispose();
  scene.environment = env;
  scene.environmentIntensity = 0.55;

  const camera = new PerspectiveCamera(o.narrow ? 34 : 28, 1, 0.1, 60);
  const look = new Vector3();
  const key = new DirectionalLight('#fff6e8', 2.2);
  key.position.set(-4, 9, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(o.narrow ? 512 : 1024, o.narrow ? 512 : 1024);
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 5, bottom: -5, near: 1, far: 25 });
  key.shadow.bias = -0.0004;
  key.shadow.radius = 4;
  scene.add(key, new AmbientLight('#fff', 0.25));

  // ---- materials (few, shared) ----
  const std = (color: string, roughness = 0.6, metalness = 0, extra: object = {}) => new MeshStandardMaterial({ color, roughness, metalness, ...extra });
  // Glass without the transmission pass: measured, transmission doubled the frame time (33-50 ms against 16.7 ms on an
  // M1), so the glass is clearcoated, translucent and lit by the room environment instead.
  const glass = (color: string, opacity: number, roughness: number) => new MeshPhysicalMaterial({ color, transparent: true, opacity, roughness, clearcoat: 1, clearcoatRoughness: 0.1, depthWrite: false });
  const M = {
    sheet: std(C.sheet, 0.95), server: std(C.server, 0.7, 0.2), plinth: std(C.vellum, 0.55),
    vitrine: glass('#ffffff', 0.18, 0.06), smoked: glass(C.puD, 0.22, 0.14), // clear glass at home, violet glass at the bank
    boundary: new MeshPhysicalMaterial({ color: C.print, transparent: true, opacity: 0.16, roughness: 0.2, clearcoat: 1, depthWrite: false }),
    green: std(C.g, 0.45, 0.05), metal: std('#2b2723', 0.32, 0.75), slotOff: std('#1d2b3c', 0.5, 0.3),
    slotOn: std(C.blD, 0.35, 0, { emissive: new Color(C.blD), emissiveIntensity: 1.8 }),
    blue: std(C.blD, 0.35, 0, { emissive: new Color(C.blD), emissiveIntensity: 0.35 }),
    packet: new MeshPhysicalMaterial({ color: C.pu, roughness: 0.28, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.12 }),
    seal: std(C.puD, 0.25, 0.85), lattice: std(C.puD, 0.3, 0.2, { emissive: new Color(C.puD), emissiveIntensity: 0.6, transparent: true, opacity: 0 }),
    ink: std(C.ink, 0.4, 0.3), red: std(C.sig, 0.4, 0.1), redD: std(C.sigD, 0.4, 0, { emissive: new Color(C.sigD), emissiveIntensity: 0.5 }),
    edgeG: new LineBasicMaterial({ color: C.g }), edgeR: new LineBasicMaterial({ color: C.print }), edgeP: new LineBasicMaterial({ color: C.puD, transparent: true, opacity: 0.7 }),
  };
  const route = { bl: std(C.blD, 0.4, 0, { transparent: true, opacity: 0.25 }), pu: std(C.puD, 0.4, 0, { transparent: true, opacity: 0.25 }) };

  const add = (parent: Object3D, geo: BufferGeometry, mat: Material, x = 0, y = 0, z = 0, cast = true) => {
    const m = new Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m;
  };
  const edges = (geo: BufferGeometry, mat: LineBasicMaterial, at: Vector3) => { const l = new LineSegments(new EdgesGeometry(geo, 30), mat); l.position.copy(at); scene.add(l); return l; };

  // ---- ground: the light browser side and the dark bank side meet at the boundary ----
  add(scene, new BoxGeometry(5.6, 0.1, 5.4), M.sheet, P.boundaryX - 2.8, -0.05, 0, false);
  add(scene, new BoxGeometry(6.6, 0.1, 5.4), M.server, P.boundaryX + 3.3, -0.05, 0, false);

  // ---- 1 origin chamber: a glass vitrine on a plinth, identity tablets and the secret key inside ----
  const browser = new Group(); browser.position.copy(P.browser); scene.add(browser);
  add(browser, new RoundedBoxGeometry(2.5, 0.14, 2.0, 2, 0.04), M.plinth, 0, 0.07, 0);
  const vGeo = new RoundedBoxGeometry(2.2, 1.35, 1.7, 3, 0.05);
  add(browser, vGeo, M.vitrine, 0, 0.82, 0, false);
  edges(new BoxGeometry(2.2, 1.35, 1.7), M.edgeG, new Vector3(P.browser.x, 0.82, 0));
  const tab = new RoundedBoxGeometry(0.34, 0.05, 0.24, 2, 0.015);
  for (let i = 0; i < 7; i++) add(browser, tab, M.green, -0.75 + (i % 4) * 0.42, 0.19, -0.42 + Math.floor(i / 4) * 0.36);
  const keyObj = new Group(); keyObj.position.set(0.7, 0.26, 0.45); browser.add(keyObj);
  add(keyObj, new CylinderGeometry(0.09, 0.09, 0.05, 32), M.ink, 0, 0, 0);
  add(keyObj, new BoxGeometry(0.32, 0.04, 0.05), M.ink, 0.2, 0, 0);
  const assessment = add(browser, new RoundedBoxGeometry(0.5, 0.06, 0.34, 2, 0.02), M.ink, -0.45, 0.19, 0.45);
  assessment.scale.setScalar(0.001);

  // ---- the privacy boundary: a standing sheet of red glass with a printed red frame ----
  const bGeo = new BoxGeometry(0.03, 1.9, 4.8);
  add(scene, bGeo, M.boundary, P.boundaryX, 0.95, 0, false);
  edges(bGeo, M.edgeR, new Vector3(P.boundaryX, 0.95, 0));

  // ---- 2 bank policy: a dark metal desk with five slots, lit only when the policy has really answered ----
  const policy = new Group(); policy.position.copy(P.policy); scene.add(policy);
  add(policy, new RoundedBoxGeometry(1.5, 0.5, 1.0, 3, 0.05), M.metal, 0, 0.25, 0);
  const slots = Array.from({ length: 5 }, (_, i) => add(policy, new BoxGeometry(0.16, 0.03, 0.62), M.slotOff, -0.5 + i * 0.25, 0.51, 0, false));

  // ---- 3 sealed computation chamber: smoked glass, a pedestal, a weight lattice that passes through once ----
  const compute = new Group(); compute.position.copy(P.compute); scene.add(compute);
  add(compute, new RoundedBoxGeometry(1.9, 0.14, 1.7, 2, 0.04), M.metal, 0, 0.07, 0);
  const cGeo = new RoundedBoxGeometry(1.6, 1.25, 1.4, 3, 0.05);
  add(compute, cGeo, M.smoked, 0, 0.77, 0, false);
  edges(new BoxGeometry(1.6, 1.25, 1.4), M.edgeP, new Vector3(P.compute.x, 0.77, P.compute.z));
  add(compute, new CylinderGeometry(0.34, 0.4, 0.22, 48), M.metal, 0, 0.25, 0);
  const lattice = new Group(); lattice.position.y = 1.25; compute.add(lattice);
  for (let i = 0; i < 5; i++) add(lattice, new BoxGeometry(1.2, 0.012, 0.03), M.lattice, 0, 0, -0.4 + i * 0.2, false);

  // ---- routes: raised channels, faint until a request has really travelled them ----
  const tube = (c: CatmullRomCurve3, mat: Material) => add(scene, new TubeGeometry(c, 64, 0.04, 12), mat, 0, 0, 0, false);
  tube(ROUTE.bl, route.bl); tube(ROUTE.pu, route.pu);

  // ---- signals: five blue ranges, one sealed packet (lid and seal separate so it can open in the browser) ----
  const capGeo = new CapsuleGeometry(0.035, 0.12, 4, 10);
  const ranges = Array.from({ length: 5 }, () => { const m = add(scene, capGeo, M.blue, 0, 0, 0); m.rotation.z = Math.PI / 2; m.visible = false; return m; });
  const packet = new Group(); packet.visible = false; scene.add(packet);
  add(packet, new RoundedBoxGeometry(0.52, 0.12, 0.38, 2, 0.03), M.packet, 0, 0.06, 0);
  const lid = new Group(); lid.position.y = 0.12; packet.add(lid);
  add(lid, new RoundedBoxGeometry(0.52, 0.07, 0.38, 2, 0.025), M.packet, 0, 0.035, 0);
  add(lid, new CylinderGeometry(0.075, 0.075, 0.025, 32), M.seal, 0.12, 0.08, 0.04);

  // ---- 5 refused KYC route: dashed red lane ending at a barrier on the boundary; built only on a real refusal ----
  const kyc = new Group(); kyc.visible = false; scene.add(kyc);
  for (let i = 0; i < 6; i++) { const p = ROUTE.k.getPointAt(i / 6 + 0.04); add(kyc, new BoxGeometry(0.08, 0.025, 0.035), M.red, p.x, 0.1, p.z, false); }
  const barrier = new Group(); barrier.position.set(P.boundaryX - 0.06, 0, 0.62); kyc.add(barrier);
  add(barrier, new BoxGeometry(0.05, 0.5, 0.5), M.red, 0, 0.25, 0);
  const x1 = add(barrier, new BoxGeometry(0.02, 0.5, 0.05), M.redD, -0.04, 0.25, 0, false); x1.rotation.x = Math.PI / 4;
  const x2 = add(barrier, new BoxGeometry(0.02, 0.5, 0.05), M.redD, -0.04, 0.25, 0, false); x2.rotation.x = -Math.PI / 4;
  const pulse = add(kyc, capGeo, M.redD, 0, 0.11, 0); pulse.rotation.z = Math.PI / 2;

  // ---- HTML labels over projected anchors (text stays HTML: legible, selectable, never colliding in 3D) ----
  const anchors: { el: HTMLElement; at: Vector3; show(): boolean }[] = [];
  const LABELS: [string, string, Vector3, () => boolean][] = [
    ['1', 'Your browser', new Vector3(P.browser.x, 1.62, 0), () => true],
    ['2', 'Bank policy', new Vector3(P.policy.x, 0.75, P.policy.z), () => true],
    ['3', 'Sealed computation', new Vector3(P.compute.x, 1.55, P.compute.z), () => true],
    ['B', 'Privacy boundary', new Vector3(P.boundaryX, 1.98, -1.4), () => true],
    ['5', 'KYC refused', new Vector3(P.boundaryX - 0.55, 0.05, 1.45), () => kyc.visible],
  ];
  for (const [n, t, at, show] of LABELS) {
    const el = document.createElement('span');
    el.className = `sp-label${n === 'B' ? ' b' : n === '5' ? ' k' : ''}`;
    const b = document.createElement('b'); b.textContent = n === 'B' ? '' : n;
    const tx = document.createElement('span'); tx.textContent = t;
    el.append(b, tx);
    overlay.append(el);
    anchors.push({ el, at, show });
  }
  const v = new Vector3();
  function placeLabels(w: number, h: number) {
    const placed: [number, number, number, number][] = []; // l, t, r, b of labels already set, in priority order
    for (const a of anchors) {
      v.copy(a.at).project(camera);
      const on = a.show() && v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
      a.el.hidden = !on;
      if (!on) continue;
      const hw = a.el.offsetWidth / 2 + 6, lh = a.el.offsetHeight + 6; // keep every label inside the frame
      const x = Math.min(w - hw, Math.max(hw, ((v.x + 1) / 2) * w));
      let y = Math.min(h - 6, Math.max(lh, ((1 - v.y) / 2) * h));
      // ponytail: nudge down past earlier labels, three tries; enough for five labels, not a general layout solver
      for (let i = 0; i < 3; i++) {
        const hit = placed.find(([l, t, r, b]) => x - hw < r && l < x + hw && y - lh < b && t < y);
        if (!hit) break;
        y = Math.min(h - 6, hit[3] + lh);
      }
      placed.push([x - hw, y - lh, x + hw, y]);
      a.el.style.transform = `translate(${x}px, ${y}px)`;
    }
  }

  // ---- render on demand ----
  let tweens: Tween[] = [], cam: Tween | null = null; // the camera move is separate so a reset never strands it
  let raf = 0, visible = true, disposed = false, w = 0, h = 0;
  const frames: number[] = []; let lastT = 0, judged = false;
  function size() {
    w = host.clientWidth; h = Math.round(w * (o.narrow ? 1.12 : 0.5));
    renderer.setSize(w, h, false); canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  function draw() { if (!w) return; camera.lookAt(look); renderer.render(scene, camera); placeLabels(w, h); }
  function frame(t: number) {
    raf = 0;
    if (disposed) return;
    if (!judged && lastT) { frames.push(t - lastT); if (frames.length >= 24) { judged = true; const s = [...frames].sort((a, b) => a - b); if (s[12]! > 48) o.onSlow(); } }
    lastT = t;
    if (cam) { const k = Math.min(1, (t - cam.t0) / cam.dur); cam.step(Math.max(0, k)); if (k >= 1) cam = null; }
    const now = tweens; tweens = []; // a finishing tween may queue the next step: those land in the fresh array
    const keep = now.filter((tw) => { const k = Math.min(1, (t - tw.t0) / tw.dur); tw.step(k); if (k >= 1) { tw.done?.(); return false; } return true; });
    tweens = keep.concat(tweens);
    draw();
    if ((tweens.length || cam) && visible) raf = requestAnimationFrame(frame);
    else lastT = 0;
  }
  const kick = () => { if (!raf && visible && !disposed) raf = requestAnimationFrame(frame); };
  /** Queue a tween; under reduced motion it applies its end state at once. */
  function tween(dur: number, step: (k: number) => void, done?: () => void, delay = 0) {
    if (o.reduced) { step(1); done?.(); kick(); return; }
    tweens.push({ t0: performance.now() + delay, dur, step: (k) => step(Math.max(0, k)), done }); kick();
  }
  const ro = new ResizeObserver(() => { const nw = host.clientWidth; if (nw && nw !== w) { size(); kick(); } });
  ro.observe(host);

  // ---- camera ----
  function focus(s: Stage) {
    const [toPos, toLook] = POSES[o.narrow ? 'narrow' : 'wide'][s];
    const fromPos = camera.position.clone(), fromLook = look.clone();
    const step = (k: number) => { const e = easeInOut(k); camera.position.lerpVectors(fromPos, toPos, e); look.lerpVectors(fromLook, toLook, e); };
    if (o.reduced) step(1); else cam = { t0: performance.now(), dur: 1100, step };
    kick();
  }

  // ---- choreography: each element has a level, and advancing plays every step in between ----
  // blue: 0 not sent, 1 held at the boundary (offline), 2 at the bank policy, 3 answer back in the browser
  // purple: 0 none, 1 sealed in the browser, 2 in the chamber, 3 computed, 4 back in the browser, 5 opened here
  const lvl = { bl: 0, pu: 0, kyc: 0, res: 0 };
  let target = { ...lvl }, failed = { bl: false, pu: false }, busy = { bl: false, pu: false };
  const along = (c: CatmullRomCurve3, k: number, out: Vector3) => c.getPointAt(Math.min(1, Math.max(0, k)), out);
  function placeRanges(k: number, back = false) {
    ranges.forEach((r, i) => { r.visible = true; along(ROUTE.bl, back ? 1 - k : k - i * 0.035, r.position); r.position.y = 0.14 + (back ? 0.05 : 0); });
  }
  function placePacketOnRoute(k: number) { along(ROUTE.pu, k, packet.position); packet.position.y = 0.12; }
  const IN_BROWSER = new Vector3(P.browser.x + 0.25, 0.16, 0.25);
  const IN_CHAMBER = new Vector3(P.compute.x, 0.36, P.compute.z);

  function stepBlue() {
    if (busy.bl || lvl.bl >= target.bl) return;
    busy.bl = true;
    const next = lvl.bl + 1, end = () => { lvl.bl = next; busy.bl = false; advance(); };
    if (next === 1) tween(900, (k) => placeRanges(easeOut(k) * AT_BOUNDARY), end);
    else if (next === 2) { const from = lvl.bl === 1 ? AT_BOUNDARY : 0; route.bl.opacity = 1; tween(1300, (k) => placeRanges(from + easeOut(k) * (1.12 - from)), () => { ranges.forEach((r) => (r.visible = false)); slots.forEach((s, i) => tween(300, () => (s.material = M.slotOn), undefined, i * 70)); end(); }); }
    else if (next === 3) { ranges.slice(1).forEach((r) => (r.visible = false)); tween(1100, (k) => { const r = ranges[0]!; r.visible = true; along(ROUTE.bl, 1 - easeInOut(k), r.position); r.position.y = 0.2; }, () => { ranges[0]!.visible = false; end(); }); }
  }
  function stepPurple() {
    if (busy.pu || lvl.pu >= target.pu) return;
    busy.pu = true;
    const next = lvl.pu + 1, end = () => { lvl.pu = next; busy.pu = false; advance(); };
    if (next === 1) { packet.visible = true; packet.position.copy(IN_BROWSER); lid.position.y = 0.12; lid.rotation.z = 0; tween(600, (k) => packet.scale.setScalar(0.4 + 0.6 * easeOut(k)), end); }
    else if (next === 2) { route.pu.opacity = 1; const from = packet.position.clone(); tween(1500, (k) => { const e = easeInOut(k); if (e < 0.08) packet.position.lerpVectors(from, ROUTE.pu.getPointAt(0), e / 0.08); else placePacketOnRoute((e - 0.08) / 0.92); }, () => tween(500, (k) => packet.position.lerpVectors(ROUTE.pu.getPointAt(1), IN_CHAMBER, easeOut(k)), end)); }
    else if (next === 3) tween(1400, (k) => { lattice.position.y = 1.15 - 0.85 * easeInOut(k); M.lattice.opacity = Math.sin(Math.PI * k); }, end);
    else if (next === 4) tween(1500, (k) => { const e = easeInOut(k); if (e < 0.1) packet.position.lerpVectors(IN_CHAMBER, ROUTE.pu.getPointAt(1), e / 0.1); else placePacketOnRoute(1 - (e - 0.1) / 0.9); }, () => tween(500, (k) => packet.position.lerpVectors(ROUTE.pu.getPointAt(0), IN_BROWSER, easeOut(k)), end));
    else if (next === 5) tween(900, (k) => { const e = easeOut(k); lid.position.y = 0.12 + 0.22 * e; lid.rotation.z = -0.5 * e; }, end);
  }
  function stepKyc() {
    if (lvl.kyc >= target.kyc) return;
    lvl.kyc = 1; kyc.visible = true;
    tween(900, (k) => { along(ROUTE.k, easeOut(k), pulse.position); pulse.position.y = 0.11; barrier.scale.y = 0.2 + 0.8 * easeOut(Math.min(1, k * 1.4)); });
  }
  function stepResult() {
    if (lvl.res >= target.res || busy.bl || busy.pu || lvl.bl < target.bl || lvl.pu < target.pu) return; // the assessment rises last
    lvl.res = 1; tween(700, (k) => assessment.scale.setScalar(Math.max(0.001, easeOut(k))));
  }
  /** Back to an earlier level at once (a new run, or the start of a replay). */
  function resetTo(t: typeof lvl) {
    tweens = [];
    busy = { bl: false, pu: false };
    lvl.bl = Math.min(lvl.bl, t.bl); lvl.pu = Math.min(lvl.pu, t.pu); lvl.kyc = Math.min(lvl.kyc, t.kyc); lvl.res = Math.min(lvl.res, t.res);
    ranges.forEach((r) => (r.visible = false));
    if (lvl.bl < 2) slots.forEach((s) => (s.material = M.slotOff));
    if (lvl.bl === 1) placeRanges(AT_BOUNDARY);
    route.bl.opacity = lvl.bl >= 2 ? 1 : 0.25; route.pu.opacity = lvl.pu >= 2 ? 1 : 0.25;
    packet.visible = lvl.pu > 0; packet.scale.setScalar(1); lid.position.y = 0.12; lid.rotation.z = 0;
    if (lvl.pu === 1 || lvl.pu >= 4) packet.position.copy(IN_BROWSER); else if (lvl.pu >= 2) packet.position.copy(IN_CHAMBER);
    if (lvl.pu === 5) { lid.position.y = 0.34; lid.rotation.z = -0.5; }
    M.lattice.opacity = 0;
    kyc.visible = lvl.kyc > 0; if (lvl.kyc) { along(ROUTE.k, 1, pulse.position); pulse.position.y = 0.11; barrier.scale.y = 1; }
    assessment.scale.setScalar(lvl.res ? 1 : 0.001);
  }
  function advance() { stepBlue(); stepPurple(); stepKyc(); stepResult(); kick(); }
  function paintFailures() {
    route.bl.color.set(failed.bl ? C.sigD : C.blD); route.pu.color.set(failed.pu ? C.sigD : C.puD);
    if (failed.bl) route.bl.opacity = 1; if (failed.pu) route.pu.opacity = 1;
  }

  let lastSnap: Snap | null = null;
  function targetsOf(s: Snap) {
    const bl = !s.run ? 0 : s.blueBack === 'done' ? 3 : s.policy === 'done' || s.blueOut === 'done' ? 2 : s.blueOut === 'active' ? 2 : s.blueOut === 'queued' ? 1 : 0;
    const pu = !s.run ? 0 : s.unseal === 'done' ? 5 : s.purpleBack === 'done' ? 4 : s.compute === 'done' ? 3 : s.compute === 'active' || s.purpleOut === 'active' ? 2 : s.seal === 'active' || s.seal === 'done' ? 1 : 0;
    return { bl, pu, kyc: s.kyc === 'blocked' ? 1 : 0, res: s.result === 'done' ? 1 : 0 };
  }
  function update(s: Snap) {
    const newRun = lastSnap && !lastSnap.run && s.run;
    lastSnap = s;
    target = targetsOf(s);
    failed = { bl: s.blueOut === 'failed' || s.policy === 'failed', pu: s.purpleOut === 'failed' || s.compute === 'failed' };
    if (newRun || target.bl < lvl.bl || target.pu < lvl.pu || target.kyc < lvl.kyc || target.res < lvl.res) resetTo(newRun ? { bl: 0, pu: 0, kyc: target.kyc, res: 0 } : target);
    paintFailures();
    advance();
  }

  // ---- context loss: hand back to the flat map; spatial.ts may mount a fresh scene on restore ----
  const lost = (e: Event) => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; o.onLost(); };
  const restored = () => o.onRestored();
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', restored);

  size();
  // compile() only queues shader compilation and linking; it does not wait for them. The synchronous draw() at the
  // end of mount does the blocking first-use link checks, so the loader's mount-time measurement covers the PMREM
  // work above and that first draw. compile() just lets drivers with parallel compilation start a little earlier.
  renderer.compile(scene, camera);
  const [p0, l0] = POSES[o.narrow ? 'narrow' : 'wide'].overview;
  camera.position.copy(p0).add(new Vector3(0, 1.2, 2.4)); look.copy(l0);
  focus('overview'); // the one camera move on arrival; instant under reduced motion
  draw();

  return {
    info: () => ({ ...renderer.info.memory, programs: renderer.info.programs?.length ?? 0, calls: renderer.info.render.calls }),
    update,
    focus,
    replay() { if (!lastSnap?.run) return; const t = targetsOf(lastSnap); resetTo({ bl: 0, pu: 0, kyc: 0, res: 0 }); target = t; paintFailures(); advance(); },
    setVisible(vis) { visible = vis; if (vis) { draw(); kick(); } else { cancelAnimationFrame(raf); raf = 0; lastT = 0; } },
    dispose() {
      disposed = true; cancelAnimationFrame(raf); ro.disconnect(); canvas.removeEventListener('webglcontextlost', lost); canvas.removeEventListener('webglcontextrestored', restored);
      const geos = new Set<BufferGeometry>(), mats = new Set<Material>();
      scene.traverse((x) => { const m = x as Mesh; if (m.geometry) geos.add(m.geometry); const mm = m.material; if (mm) (Array.isArray(mm) ? mm : [mm]).forEach((q) => mats.add(q)); });
      const before = { ...renderer.info.memory };
      geos.forEach((g) => g.dispose()); mats.forEach((m) => m.dispose()); env.dispose();
      renderer.dispose();
      performance.mark('spatial-disposed', { detail: { before, after: { ...renderer.info.memory } } }); // GPU objects left: should be 0
      renderer.forceContextLoss(); canvas.remove(); overlay.replaceChildren();
    },
  };
}
