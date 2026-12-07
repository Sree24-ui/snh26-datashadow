import { SVG, CSS } from './scene.svg.js';
document.head.insertAdjacentHTML('beforeend', `<style>${CSS}
#pkt,#rng{offset-rotate:0deg;opacity:0}
#rng{offset-path:path('M190 200 H600')}
#pkt{offset-path:path('M190 300 H780 V250')}
.go #rng{animation:mv 1.2s cubic-bezier(.3,.7,.2,1) forwards;opacity:1}
.go #pkt{animation:mv 1.8s .5s cubic-bezier(.3,.7,.2,1) forwards;opacity:1}
.back #pkt{offset-path:path('M780 250 V330 H190');animation:mv 1.6s cubic-bezier(.3,.7,.2,1) forwards;opacity:1}
.go #hc rect{animation:pulse 1s 2.3s 2}
@keyframes mv{from{offset-distance:0%}to{offset-distance:100%}}
@keyframes pulse{50%{fill:#3b2a5e}}
@media (prefers-reduced-motion:reduce){.go #rng,.go #pkt,.back #pkt,.go #hc rect{animation:none;offset-distance:100%}}
</style>`);
document.body.innerHTML = `<main>${SVG}<button id="b">Run the check</button><span id="status" role="status"></span></main>`;
const m = document.querySelector('main'), st = document.getElementById('status');
document.getElementById('b').onclick = () => {
  m.classList.remove('go','back'); void m.offsetWidth; m.classList.add('go'); st.textContent = 'Ranges and sealed packet sent';
  setTimeout(() => { m.classList.replace('go','back'); st.textContent = 'Sealed result returning'; }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 4300);
};
performance.mark('ready');
