import { createTimeline, svg, animate } from 'animejs';
import { SVG, CSS } from './scene.svg.js';
document.head.insertAdjacentHTML('beforeend', `<style>${CSS}#pkt,#rng{opacity:0}</style>`);
document.body.innerHTML = `<main>${SVG}<button id="b">Run the check</button><span id="status" role="status"></span></main>`;
const st = document.getElementById('status');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
document.getElementById('b').onclick = () => {
  if (reduce) { st.textContent = 'Sealed result returned (motion reduced)'; return; }
  const tl = createTimeline({ defaults: { ease: 'outExpo' } });
  tl.add(svg.createDrawable('#pr'), { draw: ['0 0', '0 1'], duration: 700 }, 0)
    .add(svg.createDrawable('#ps'), { draw: ['0 0', '0 1'], duration: 900 }, 100)
    .add('#rng', { opacity: [0, 1], ...svg.createMotionPath('#pr'), duration: 1200, onBegin: () => st.textContent = 'Ranges crossing the boundary' }, 300)
    .add('#policy circle', { scale: [1, 1.5, 1], duration: 500 }, 1400)
    .add('#pkt', { opacity: [0, 1], ...svg.createMotionPath('#ps'), duration: 1600, onBegin: () => st.textContent = 'Sealed packet travelling' }, 600)
    .add('#hc rect', { fill: ['#1a1426', '#3b2a5e', '#1a1426'], duration: 900, ease: 'inOutSine', loop: 1, onBegin: () => st.textContent = 'Computing on ciphertext' }, 2200)
    .add('#pkt', { ...svg.createMotionPath('#pb'), duration: 1500, onComplete: () => st.textContent = 'Sealed result opened in this browser' }, 4000);
};
performance.mark('ready');
