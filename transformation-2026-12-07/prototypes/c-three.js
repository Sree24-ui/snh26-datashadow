// Three.js prototype: same concept as A/B, as a small 3D diorama. Static SVG fallback when WebGL is missing.
import { SVG, CSS } from './scene.svg.js';
document.head.insertAdjacentHTML('beforeend', `<style>${CSS}canvas{width:100%;display:block;border-radius:4px}.lbls{position:relative}.lbls span{position:absolute;font:600 12px ui-monospace,Menlo,monospace;letter-spacing:.06em;color:#fff;background:#000a;padding:2px 6px;transform:translate(-50%,-100%);white-space:nowrap}</style>`);
document.body.innerHTML = `<main><div class="lbls" id="wrap"></div><button id="b">Run the check</button><span id="status" role="status"></span></main>`;
const wrap = document.getElementById('wrap'), st = document.getElementById('status');
const gl = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } })();
if (!gl || new URLSearchParams(location.search).has('nogl')) { wrap.innerHTML = SVG; st.textContent = 'Static diagram (WebGL unavailable)'; performance.mark('ready'); }
else {
  const THREE = await import('three');
  const W = Math.min(960, innerWidth - 20), H = Math.round(W * 0.45);
  const r = new THREE.WebGLRenderer({ antialias: true }); r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.setSize(W, H);
  r.domElement.setAttribute('role', 'img'); r.domElement.setAttribute('aria-label', 'Identity stays in the browser; ranges cross the bank policy boundary; a sealed packet is computed on and returns sealed.');
  wrap.prepend(r.domElement);
  const sc = new THREE.Scene(); sc.background = new THREE.Color('#c4c3b6');
  const cam = new THREE.PerspectiveCamera(32, W / H, 0.1, 100); cam.position.set(0, 9, 15); cam.lookAt(0, 0, 0);
  sc.add(new THREE.HemisphereLight('#ffffff', '#55524a', 2.2)); const d = new THREE.DirectionalLight('#fff', 2); d.position.set(-4, 8, 6); sc.add(d);
  const box = (w, h, dd, c, x, y, z, o = 1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, dd), new THREE.MeshStandardMaterial({ color: c, roughness: .7, transparent: o < 1, opacity: o })); m.position.set(x, y, z); sc.add(m); return m; };
  box(7, .2, 6, '#e7e5e4', -4.5, -.1, 0);           // browser plane
  box(8, .2, 6, '#141414', 3.5, -.1, 0);            // bank plane
  box(.08, 2.4, 6, '#8c1d18', -1, 1.1, 0, .35);     // policy boundary wall
  const id = box(1.6, .5, 1, '#0e5524', -6, .25, -1.6); // identity block, never moves
  const policy = new THREE.Mesh(new THREE.CylinderGeometry(.45, .45, .3, 32), new THREE.MeshStandardMaterial({ color: '#7cb8ff' })); policy.position.set(1.5, .15, -.2); sc.add(policy);
  const hc = box(2, 1.4, 1.6, '#3a2a63', 5, .7, 1.4);   // encrypted compute
  const rng = box(.6, .3, .4, '#0a4a8f', -6, .15, -.2);
  const pkt = box(.6, .6, .6, '#8f6be0', -6, .3, 1.4);
  const out = new THREE.CatmullRomCurve3([new THREE.Vector3(-6, .3, 1.4), new THREE.Vector3(0, 1.2, 1.4), new THREE.Vector3(3.8, .5, 1.4)]);
  const back = new THREE.CatmullRomCurve3([new THREE.Vector3(3.8, .5, 1.4), new THREE.Vector3(0, 1.6, 2.6), new THREE.Vector3(-5, .3, 2.4)]);
  const L = [['THIS BROWSER', -4.5, 0, 2.8], ['IDENTITY STOPS HERE', -6, .8, -1.6], ['BANK POLICY', 1.5, .6, -.2], ['ENCRYPTED COMPUTE · NO KEY', 5, 1.8, 1.4], ['POLICY BOUNDARY', -1, 2.5, 0]]
    .map(([t, x, y, z]) => { const s = document.createElement('span'); s.textContent = t; wrap.append(s); return [s, new THREE.Vector3(x, y, z)]; });
  const place = () => L.forEach(([s, v]) => { const p = v.clone().project(cam); s.style.left = (p.x + 1) / 2 * W + 'px'; s.style.top = (1 - p.y) / 2 * H + 'px'; });
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let t0 = -1; const ease = x => 1 - Math.pow(1 - Math.min(Math.max(x, 0), 1), 3);
  document.getElementById('b').onclick = () => { t0 = performance.now(); if (reduce) { pkt.position.copy(back.getPoint(1)); rng.position.set(1.5, .45, -.2); st.textContent = 'Sealed result returned (motion reduced)'; draw(); } };
  const draw = () => { place(); r.render(sc, cam); };
  r.setAnimationLoop(now => {
    if (t0 >= 0 && !reduce) { const s = (now - t0) / 1000;
      rng.position.x = -6 + 7.5 * ease(s / 1.2);
      if (s < 2.4) pkt.position.copy(out.getPoint(ease((s - .4) / 2)));
      else if (s < 3.8) { hc.material.emissive.setRGB(.25 + .25 * Math.sin(s * 9), .1, .4); st.textContent = 'Computing on ciphertext'; }
      else { hc.material.emissive.setRGB(0, 0, 0); pkt.position.copy(back.getPoint(ease((s - 3.8) / 1.6))); st.textContent = s > 5.4 ? 'Sealed result opened in this browser' : 'Sealed result returning'; }
      pkt.rotation.y = s * 1.5; }
    draw();
  });
  performance.mark('ready');
}
