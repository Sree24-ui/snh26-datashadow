// Shared SVG scene for A (CSS) and B (Anime.js). Same geometry, same tokens.
export const SVG = `
<svg viewBox="0 0 960 400" role="img" aria-labelledby="t d" class="scene">
<title id="t">How one check travels</title>
<desc id="d">Identity stays in the browser. Five ranges cross the bank policy boundary. A sealed packet goes to the encrypted compute, which returns a sealed result that only the browser can open.</desc>
<rect x="0" y="0" width="420" height="400" fill="#e7e5e4"/>
<rect x="420" y="0" width="540" height="400" fill="#0b0b0b"/>
<line x1="420" y1="0" x2="420" y2="400" stroke="#8c1d18" stroke-width="2" stroke-dasharray="6 6"/>
<text x="24" y="34" class="lab">THIS BROWSER · KEY LIVES HERE</text>
<text x="444" y="34" class="lab inv">BANK · NO DECRYPTION KEY</text>
<text x="428" y="390" class="lab red">POLICY BOUNDARY</text>
<g class="id"><rect x="40" y="70" width="150" height="56" rx="4" fill="#fff" stroke="#0e5524" stroke-width="2"/>
<text x="54" y="94" class="t">Name · PAN · Aadhaar</text><text x="54" y="114" class="s">stops here</text></g>
<line id="lid" x1="190" y1="98" x2="330" y2="98" stroke="#0e5524" stroke-width="6"/>
<line x1="330" y1="84" x2="330" y2="112" stroke="#0e5524" stroke-width="6"/>
<path id="pr" d="M190 200 H600" fill="none" stroke="#0a4a8f" stroke-width="6"/>
<path id="ps" d="M190 300 H780 V250" fill="none" stroke="#522c9a" stroke-width="6"/>
<path id="pb" d="M780 250 V330 H190" fill="none" stroke="#b99cff" stroke-width="3" stroke-dasharray="2 8"/>
<g class="fig"><rect x="40" y="172" width="150" height="56" rx="4" fill="#fff" stroke="#0a4a8f" stroke-width="2"/><text x="54" y="196" class="t">5 ranges</text><text x="54" y="216" class="s">age 31–39 …</text></g>
<g class="fig"><rect x="40" y="272" width="150" height="56" rx="4" fill="#fff" stroke="#522c9a" stroke-width="2"/><text x="54" y="296" class="t">Exact figures</text><text x="54" y="316" class="s">encrypted here</text></g>
<g id="policy"><circle cx="600" cy="200" r="14" fill="#0b0b0b" stroke="#7cb8ff" stroke-width="4"/><text x="620" y="180" class="t inv">Bank policy</text></g>
<g id="hc"><rect x="720" y="170" width="120" height="80" rx="6" fill="#1a1426" stroke="#b99cff" stroke-width="2"/><text x="736" y="200" class="t inv">Encrypted</text><text x="736" y="220" class="t inv">compute</text></g>
<g id="pkt"><rect x="-14" y="-14" width="28" height="28" rx="4" fill="#522c9a" stroke="#fff" stroke-width="2"/><rect x="-5" y="-3" width="10" height="8" fill="#fff"/></g>
<g id="rng"><rect x="-22" y="-10" width="44" height="20" rx="10" fill="#0a4a8f"/><text x="0" y="4" text-anchor="middle" class="s inv">5 B</text></g>
</svg>`;
export const CSS = `
body{margin:0;background:#c4c3b6;font:15px/1.4 "Helvetica Neue",Helvetica,Arial,sans-serif}
main{max-width:980px;margin:32px auto;padding:0 10px}
.scene{width:100%;height:auto;display:block}
.lab{font:600 11px ui-monospace,Menlo,monospace;letter-spacing:.08em;fill:#000}.inv{fill:#e7e5e4}.red{fill:#e08a85}
.t{font:600 14px "Helvetica Neue",Arial,sans-serif;fill:#000}.s{font:12px "Helvetica Neue",Arial,sans-serif;fill:#333}
button{font:600 15px inherit;padding:10px 18px;border-radius:99px;border:0;background:#000;color:#fff;margin-top:14px;cursor:pointer}
#status{margin-left:12px}`;
