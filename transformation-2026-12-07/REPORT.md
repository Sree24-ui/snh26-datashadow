# DataShadow: final product transformation, 2026-12-07

Branch `feature/final-product-transformation` from `origin/main` @ `39fc391`. Synthetic data only. Unless marked *estimated*, every figure here was measured on this machine (Apple M1, Chrome, local build served by `pnpm serve`).

Contents:
1. Frontend audit (before)
2. Three.js, Anime.js and Blender evaluation
3. Three visual directions
4. What was implemented
5. Further improvements considered
6. Bundle and load impact
7. Validation
8. Privacy boundary: before and after
9. Remaining issues

## 1. Frontend audit (before)

The `main` build was captured at 320, 375, 768, 1280 and 1440 px, idle and after a sample run: [before-1440-first.png](screenshots/before-1440-first.png), [before-375-first.png](screenshots/before-375-first.png). On the basics it was clean at every width: no horizontal overflow, no console errors, every control labelled, a skip link, a logical tab order, and a working reduced-motion path.

**What was genuinely weak:**

| Area | Finding | Evidence |
|---|---|---|
| Time to value | The first screen was a pitch. The form started at 1,074 px on desktop and 1,503 px on a 375 px phone; the result came after a 5,000 px page (7,600–8,100 px on phones). A judge had to find *Use a sample profile*, then *Run*. | measured `formTop`, page height |
| Typography | The type stacks named "Davinci" and "Helvetica Now", but no font files shipped. Every visitor saw Georgia and Helvetica Neue or Arial, depending on their OS, so the identity was an accident of the machine. | `grep @font-face` found nothing |
| Identity | Distinctive (warm putty, editorial serif, transit map), but it was a collection of bands: putty hero, putty form, black journey, white result, black "how", white limits. It did not read as one product. | full-page captures |
| Hero diagram | An abstract three-line mark that repeated the journey map further down. The purple marker sat on the boundary unexplained. | first screen |
| Form | Each field carried three lines of metadata (route, Sensitive/Public, hint): 11 fields × 3 lines of small grey text. Informative, but noisy. | 1440 capture |
| Layout | At 1440 the *Before you send* panel sat beside the lower half of the form, leaving a large empty column next to the first two groups. | 1440 full |
| Journey | Rich and honest (states only from the real run), but dense: crossing return loops, a dashed KYC line, a "5" pill and small 13 px labels. The five dark board cards used small text. | 1440 / 375 full |
| Proof | The strongest evidence (0 of 165 values leaked; the leaky control leaked 55 of 55) existed only in the harness and docs, not on screen. No before/after comparison. | competitor report |
| Judge path | No entry point for "show me" versus "let me try" versus "show me the evidence". | first screen |
| Contrast | Graphite on putty measured 4.0:1, below AA for small text; the tokens file already restricted it to large text. | computed |
| Keyboard | Order and focus were fine. The native date input takes several tab stops (browser behaviour, not a defect). | 15-stop tab trace |

**Against the competitors** (from [SNH26-UI-AND-OUTQUALIFY.md](../SNH26-UI-AND-OUTQUALIFY.md), not copied): three of the top five WD demos open straight into a working product. AXIOM's three entry cards were the clearest judge path seen, and AXIOM and YDU-Shield both put a before/after comparison on screen. DataShadow had the deepest mechanism and the only honest limits section, but showed it last.

## 2. Three.js, Anime.js and Blender evaluation

The same scene was built three ways, in isolation, outside the app: browser with identity, a bank policy boundary, encrypted compute, a sealed packet travelling out, and a sealed result returning. Sources: [prototypes/](prototypes/). Screenshots: [prototypes.png](screenshots/prototypes.png) (desktop and 375 px mid-animation, plus the no-WebGL fallback).

**Measured** (esbuild minify + gzip -9; Chrome on Apple M1 with hardware WebGL via ANGLE/Metal; "mobile" = 375 px, DPR 2, 4× CPU throttle; each figure from one run):

| | A. CSS + SVG | B. Anime.js 5.0 | C. Three.js r187 |
|---|---|---|---|
| Added JS, min / gzip | 4.6 / 1.9 kB (scene included) | 55.0 / 21.5 kB | 755 / 192 kB |
| Ready (script start → scene drawn), desktop / mobile | 63 / 45 ms | 23 / 131 ms | 70 / 149 ms |
| Frame time during the run, avg / p95 | 16.7 / 16.7 ms | 16.7 / 16.7 ms | 16.8 / 16.7 ms |
| Frame time, mobile emulation | 16.8 / 16.8 ms | 16.8 / 16.8 ms | 16.8 / 16.7 ms |
| JS heap after the run | 3.1 MB | 4.4 MB | 6.5 MB |
| Reduced motion | CSS `@media` stops all movement | timeline skipped, final state shown | render loop shows the final pose |
| No WebGL | n/a | n/a | falls back to the static SVG scene (tested with `?nogl`) |
| Keyboard / screen reader | SVG `title`/`desc` + live status | same | canvas `aria-label` + live status; the 3D content is not navigable |

**Not measured, and why:** real-device GPU power and thermals; old Android GPUs; WebGL context loss. The M1 GPU hides the cost of Three.js. **Estimated:** 192 kB gzipped at 1.6 Mbps adds about 1 s of download on a slow 4G connection before the 3D scene can draw.

**Findings:**
- **A and B look identical as still frames.** Anime.js adds choreography (draw-on paths, motion along a path, staggered timelines), not a different picture. The app's journey map already moves its packets along real routes with SVG `animateMotion`, gated on real state and reduced motion. So the only gain would be easing curves, and it would cost about 11× the bytes of the app's own JS growth.
- **Three.js made the architecture *less* clear.** Depth and perspective added nothing to a two-plane, left-to-right story. At 375 px the projected labels collided and the scene shrank to a thumbnail; it would need a separate mobile layout. It is about 192 kB gzipped against 16 kB for the whole app.
- **Blender + glTF (D) was evaluated on paper.** Blender is not installed here, and building a model to prove a negative was not worth it. It would add GLTFLoader (about 25 kB gzipped, estimated), an asset file, and a tool the team does not maintain. It would also drift from the code: every change to the route or labels would mean a re-export. For a schematic it buys nothing over (C).

**Recommendation: (1) stay with CSS/SVG.** Every animated thing in DataShadow must mean a real event (a request left, a key was made, a guard refused). That rules out ambient 3D. SVG already carries the real geometry and works without WebGL, with text a screen reader can read and full reduced-motion control, for under 2 kB. The design quality gain came from the visual system (section 3), not from a rendering engine. No animation or 3D dependency was added.

## 3. Three visual directions

The previous round had explored *Two Planes*, *Sealed Envelopes* and *Transit Map*, and the shipped app was a hybrid of them. These three are new. Mockups: [directions.png](screenshots/directions.png) (desktop and 375 px for each); sources in [prototypes/](prototypes/) (`d1`–`d3`; they load their fonts from a CDN, the app does not).

1. **Consignment note (chosen).** The check is a shipment. The first screen is a waybill: a declared-contents manifest (5 ranges, 1 sealed packet, 0 identifiers), a *Retained at origin* stamp, tracking scans for the journey, and a refusal mark for KYC. Archivo and typewritten Courier Prime, print-red rules on an off-white sheet. Every product truth maps onto a part of one form.
2. **Engineering datasheet.** An IC-datasheet layout: block diagram, signal paths labelled with measured sizes, and spec tables for the result. The most "technically serious" look, but a familiar Swiss/technical genre, dense and less memorable.
3. **Security print.** Banknote serif, intaglio green and a guilloche seal standing for the sealed packet. The most premium look, but the guilloche is decoration, and the big-number band is a template.

The user chose (1).

## 4. What was implemented

**Visual system** (`src/theme.css`, `src/style.css`, `index.html`):
- **One document.** Header, main and footer form one continuous sheet in a print-red frame on a desk-grey margin. Parts are separated by the form's rules instead of alternating colour bands, and cards became ruled cells (no rounded panels).
- **Real, self-hosted type.** Archivo 400/600/800 for text and headings, and Courier Prime 400/700 for every filled-in value, size and request body. Both are OFL, bundled through `@fontsource` and served from the same origin, so CSP `font-src 'self'` still holds. Input fields read as typewritten entries on a ruled line.
- **Colour roles.**
  - Print red is reserved for the form's own print: rules, field keys and the stamp.
  - Errors use a separate, darker signal red, always with ✕ and words.
  - The green, blue and purple data classes keep their single meaning.
  - The bank's side of the route map is the only dark plane.
  - All text pairs were measured: ink 17.0:1, graphite 7.9:1, print red 6.4:1, flow colours ≥ 8.0:1 on the sheet; the dark-plane variants are ≥ 8.0:1.
- **One authored motion moment.** The stamp lands once on load. The scan bars on the tracking board grow from real run state. Under `prefers-reduced-motion` both are off, along with the existing path animations.
- **Section numbers removed**, because they carried no information.

**A1, judge entry points** (first screen):
- *See it run*: a button that loads a fresh synthetic profile and submits the same form, so it uses the same guard and the same two requests. The page then moves to *Tracking*. Measured: result in about 0.2 s locally, after the encryption library has loaded.
- *Try your own figures*: goes to the form.
- *Engineering evidence*: goes to a new evidence table with links to the raw reports.

**A2, visible privacy comparison:**
- **Declared contents** (first screen). The ranges size, the sealed-packet size and the identifier count are read from the egress log of the current run. Before a run they say "not sent yet"; offline they say "not sent"; after a KYC attempt they say "0 · 1 refused".
- **What leaves, compared.**
  - Left: an illustrative conventional form of 12 readable fields. Its size is measured by serialising the current form in the page; it is labelled as never sent, and it is never sent.
  - Right: each request that actually left, with its measured size, and refused attempts listed as never sent.
  - The count of sensitive form values found in any readable request, computed the same way as the existing on-page proof.
  - Values seen on a run: ranges 94–99 B, sealed packet 306–307 KB, typical form about 272 B, 0 of 11 values found.
- **Retained in this browser**: the identifiers and exact figures, struck through, with the stamp.

**A3, README:** rewritten to open for judges (see `README.md`). The previous engineering detail is kept below it.

**A4, demo video:** [DEMO-VIDEO-SCRIPT.md](DEMO-VIDEO-SCRIPT.md) is a 2:00 script with a shot list. **Not recorded.**

**A5, encryption limitation:** a new *What the encryption protects, and what it does not* table under *How the encrypted check works*. It separates four properties:
- **Input confidentiality:** protected.
- **Model secrecy:** not protected; the contributions reveal the weights.
- **Output leakage:** partly; the server sees the ranges, its policy answer, sizes and timing.
- **Integrity:** not protected; only malformed or out-of-range answers are rejected.

It also answers "why encrypt if the weights can be inferred?": the risk the problem is about is the applicant's data being collected and kept, and knowing the weights decrypts nothing.

**Copy corrected:** the sealed-packet size now says about 307 KB, matching every measured run, instead of 314 KB.

## 5. Further improvements considered

| Candidate | Benefit | Complexity | Risk | Decision |
|---|---|---|---|---|
| One-click real demo (A1) | High: removes the biggest gap, time to value | Low | Low: reuses the form submit path | **Done** |
| Live declared contents + comparison (A2) | High: the proof is visible in five seconds | Low–medium | Low: read-only view of the egress log | **Done** |
| Protection table (A5) | High for technical judges | Low | None (copy) | **Done** |
| Engineering evidence section | Medium–high | Low | Copy must match the reports: checked against the 2026-12-06 public-production report | **Done** |
| Self-hosted fonts | Medium: the identity no longer depends on the OS | Low | +80 kB of font files (section 6) | **Done** |
| Guided walkthrough overlay (step-by-step tooltips) | Medium | Medium | Focus traps and overlays are an accessibility risk, and *See it run* plus the tracking board already narrate the run | Not done |
| Sticky result summary bar | Medium | Low–medium | Duplicates the declared contents, which now update live at the top | Not done |
| Richer request inspector (diff, copy) | Low–medium | Medium | Touches the evidence panel judges rely on | Not done |
| Splitting into routed pages (app shell) | Medium for "feels like a product" | High | Would rework harness selectors days before submission | Not done |
| Playwright e2e of the judge path in CI | Medium | Medium | Low | Recommended next: the harness covers the flows, not the new button |

## 6. Bundle and load impact

The `main` build was rebuilt from `origin/main` in a temporary worktree; its asset hashes matched production. Sizes below are bytes on disk, gzipped with `gzip -9`.

| Initial load | Before | After | Change |
|---|---|---|---|
| `index.html` | 11.4 kB (4.0 gz) | 16.4 kB (5.5 gz) | +1.4 kB gz |
| App JS | 42.2 kB (15.9 gz) | 43.7 kB (16.3 gz) | +0.5 kB gz |
| CSS | 24.9 kB (5.9 gz) | 29.9 kB (7.2 gz) | +1.3 kB gz |
| Fonts (woff2, five files) | 0 | 80.4 kB | +80.4 kB |
| Encryption library (lazy, after first paint) | 1,456 kB | 1,456 kB | unchanged |
| **Total before the lazy chunk** | **≈ 25.8 kB** | **≈ 109 kB** | **+83 kB, almost all fonts** |

**Load timing:** three runs each, cache disabled, served statically.
- Desktop, no throttling. First contentful paint: before 60–200 ms, after 88–112 ms. Load event: before 59–177 ms, after 106–116 ms.
- Slow-4G phone profile (1.6 Mbps, 150 ms RTT, 4× CPU, 375 px):

| | Before | After |
|---|---|---|
| First contentful paint | 688–760 ms | 820–928 ms |
| Load event | 755–843 ms | 1,304–1,315 ms |

The cost is the font files. They use `font-display: swap`, so text renders immediately in the fallback face. No new runtime dependency was added; the only new packages are `@fontsource/archivo` and `@fontsource/courier-prime`, which contain font files and CSS only.

## 7. Validation

Results are in the PR description and [VERIFICATION.md](VERIFICATION.md).

## 8. Privacy boundary: before and after

`git diff origin/main --stat` on the privacy-critical files is empty: `src/egress.ts`, `src/he.ts`, `src/contract.ts`, `src/classify.ts`, `src/compute.ts`, `src/decision.ts`, `src/planner.ts`, `src/queue.ts`, `src/validate.ts`, `src/scoring.ts`, `src/synthetic.ts`, `src/verhoeff.ts`, `server/`, `api/` and `vercel.json`. SHA-256 hashes are in [VERIFICATION.md](VERIFICATION.md).

`src/main.ts` changed in two places, both UI only:
- `refreshDeclared()` reads `egressLog` and the form values, and writes text into the page. It sends nothing.
- The *See it run* handler calls the existing `loadSynthetic()` and `form.requestSubmit()`.

No new call to `send`, `fetch` or storage was added. The CSP is unchanged.

## 9. Remaining issues

- **Fonts:** fonts add about 80 kB and about 0.5 s to the load event on slow 4G. They could be cut, for example by dropping Courier Prime 700, at some loss of hierarchy.
- **Production:** not deployed. Production still serves `main` @ `80ebc72`, and the evidence links point at reports from that build. The harness passed locally on this branch; a hosted run is needed after merge.
- **Page length:** the page is longer than before (about 6,500 px at 1440 px, about 10,300 px at 375 px), because it gained the comparison, protection and evidence sections. *See it run* skips the length for judges; a reader scrolling by hand sees more.
- **Map density:** the route map is still dense at 375 px (vertical layout). Its geometry was kept so that the state model in `journey.ts` did not change.
- **Not run:** no axe or automated contrast scan, no screen-reader pass, no real-device testing. Keyboard order and reduced motion were checked with Playwright.
