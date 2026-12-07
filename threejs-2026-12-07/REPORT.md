# Spatial route (Three.js), 7 Dec 2026

Branch `feature/threejs-privacy-experience`, cut from `origin/main` @ `0903c7f`. Local verification only: this branch has not been deployed.

**Setup**
- Machine: Apple M1, Google Chrome through Playwright.
- Build: the built `dist/`, served by `pnpm serve`.
- Data: synthetic only.

## What was built

The "Route of every check" section has a second view of the same route: a small Three.js scene that is driven by the run the reader actually made. The SVG map stays the default and the fallback.

| # | Element | In the scene | Shown when |
|---|---|---|---|
| 1 | Origin chamber | Green-edged glass vitrine on the light browser slab. Seven green tablets (identity) and an ink key stay inside | Always |
| 2 | Ranges to bank policy | Five blue capsules cross the red glass boundary to a dark metal desk. Its five slots light up only after the policy answers. No tablet ever moves | `blueOut`, `policy`, `blueBack` from the run |
| 3 | Sealed computation | One purple packet with a lid and seal crosses into a violet glass chamber. A five-bar weight lattice passes through it once | `seal`, `purpleOut`, `compute` |
| 4 | Result returns | The packet travels back sealed. It opens only inside the vitrine, then an ink assessment tablet appears | `purpleBack`, `unseal`, `result` |
| 5 | KYC refused | A red dashed route stops at the boundary, with a barrier, an X and the label "KYC refused" | Only when the journey snapshot reports `kyc === 'blocked'`, which is set after the real egress guard refuses |

**Controls (real HTML buttons, 44 px)**
- Six stage buttons: Overview, then stages 1 to 5. Each moves the camera and rewrites the stage text, which sits in an `aria-live` region.
- "Replay the last run" re-plays the recorded states and sends nothing.
- "Show the flat map" switches to the SVG map and disposes the scene.

**Live line.** It shows the byte sizes measured from the egress log, or "not sent".

**Exploring sends nothing.** None of the controls calls `send()`, `fetch` or the form.

### Files

| File | Change |
|---|---|
| `src/scene3d.ts` | New. The lazy chunk holding the scene, choreography, camera, labels, context-loss handling and disposal |
| `src/spatial.ts` | New, static, about 2 kB gzip. Capability check, lazy loading, visibility pausing, controls, stage text and fallbacks |
| `src/main.ts` | +6 / −2 lines. Imports `updateSpatial` and passes it the same `Snap` object that `renderJourney` receives |
| `index.html` | The `.spatial` block inside `#journey`: stage buttons, actions, host, note and stage panel |
| `src/style.css` | Spatial section styles |
| `package.json`, `pnpm-lock.yaml` | `three` 0.187.0 and `@types/three` 0.187.0 (dev), both exact |
| `DESIGN.md`, `PRODUCT.md`, `README.md` | Spatial-route component, the Spatial Exception rule, the adopted-dependency note, and links |
| `threejs-2026-12-07/` | This report, 24 screenshots and the recording |

## Dependencies and bundle

```
+ three          0.187.0   (dependencies, exact)
+ @types/three   0.187.0   (devDependencies, exact)
```

Sizes are from the `vite build` output. The `origin/main` figures come from a build in a temporary worktree.

| Asset | origin/main (gzip) | This branch (gzip) | Change |
|---|---|---|---|
| Initial JS (`index-*.js`) | 16.41 kB | 18.46 kB | **+2.05 kB** |
| CSS | 7.53 kB | 7.98 kB | +0.45 kB |
| HTML (source) | 5.65 kB | 5.97 kB | +0.33 kB |
| **Initial load in total** | | | **+2.8 kB** |
| `scene3d-*.js` (lazy) | none | 142.18 kB (567 kB raw) | Fetched only when the section is within 400 px of the viewport and WebGL 2 works |
| `he-*.js` (lazy, encryption) | 507.05 kB | 507.05 kB | Unchanged |

**Against the earlier prototype**
- The lazy chunk is 142 kB against the prototype's 192 kB, 26% smaller.
- Only the classes the scene uses are imported, with no loaders, controls, post-processing or fonts.

**When the scene is never fetched**
- With `?flat`.
- With WebGL disabled (verified: no `scene3d` request).
- Before the reader scrolls near the section.

## Performance and memory

All figures are from headless Chrome on an M1 at 1440 × 900.

| Measure | Result |
|---|---|
| Initialisation (`spatial-start` to `spatial-ready`, including the dynamic import from localhost) | 115 ms (243 ms on an earlier cold run) |
| GPU resources at ready | 28 geometries, 4 textures, 6 programs, 48 draw calls |
| Frame time during a full replay (240 frames) | median 16.7 ms, p95 16.7 ms: vsync-bound |
| Frame time with glass transmission (removed) | 33–50 ms. Transmission was measured as the cost and dropped; shadows and MSAA showed no measurable cost |
| Idle | No requestAnimationFrame loop and 0 draw calls while nothing moves. Rendering also pauses when the canvas leaves the viewport or the tab is hidden |
| Disposal (flat-map toggle) | 41 geometries and 4 textures before, then **0 and 0** after `renderer.dispose()`. The renderer context is force-lost, and the canvas, overlay labels, ResizeObserver and listeners are removed |
| JS heap | 7.0 MB on a fresh page. 18.2 MB after the scene and a full run, which includes the encryption library. 15.0 MB after disposal, without forced GC. The scene's JS-side cost is about 3 MB |
| Device pixel ratio | Capped at 2, or 1.5 under 640 px |
| Slow device | Two checks: the mount, including PMREM generation and the first synchronous draw (which performs the blocking shader first-use checks), takes over 1.5 s; or the median of the first 24 animated frames is over 48 ms. Either disposes the scene and shows the flat map |

## Responsive results

**At every width** (320, 375, 768, 1280 and 1440 px) the page was loaded, scrolled to the section, run with *See it run*, and given a KYC refusal.

| Width | Horizontal overflow | Label overlaps | External requests | Console errors |
|---|---|---|---|---|
| 320 | 0 | 0 | 0 | 0 |
| 375 | 0 | 0 | 0 | 0 |
| 768 | 0 | 0 | 0 | 0 |
| 1280 | 0 | 0 | 0 | 0 |
| 1440 | 0 | 0 | 0 | 0 |

**The 375 px label collision is fixed in three ways:**
- labels are HTML overlays, clamped to the frame and nudged apart;
- under 640 px only the number badges show (the boundary label keeps its text);
- the narrow layout has its own camera, looking from the browser side with a taller canvas (width × 1.12), so it is recomposed rather than shrunk.

**The first screen is unchanged.** The scene lives only inside "Route of every check", well below the first screen (see `*-first-screen.png`). The three judge entry points, the comparison, the request log, the encryption spec, the refusal stamp and the form are untouched.

## Fallbacks (verified)

| Condition | Behaviour |
|---|---|
| WebGL disabled (`--disable-webgl --disable-webgl2 --disable-3d-apis`) | No `scene3d` request. A note says why the route is a flat map. The SVG map and board are shown, the spatial controls are hidden, the mode button is disabled, and the demo works. Screenshot: `1440-no-webgl-fallback.png` |
| Software renderer only | Treated as no WebGL 2: the renderer name is checked for SwiftShader, llvmpipe or similar, because `failIfMajorPerformanceCaveat` does not reject SwiftShader behind ANGLE. The chunk is never fetched. A renderer that hides its name falls through to the slow-mount check below (see Remaining limitation) |
| Slow mount | If mounting takes over 1.5 s, the scene is disposed and the map shown. The time includes PMREM generation and the first synchronous draw, but not the download. The check runs after the mount returns: it limits a slow mount to one occurrence and cannot interrupt it (see Remaining limitation) |
| `?flat` | The scene is never loaded |
| Reader toggles the flat map | The scene is disposed (0 geometries and 0 textures left) and the map shown. Toggling back remounts with exactly one canvas |
| Context lost | The map is shown with a note. On restore the scene remounts (one canvas, verified earlier on this branch) |
| Import fails | "The spatial view could not load, so the flat map is shown." |
| Reduced motion | Every state is placed at once and the camera cuts. No console errors. Screenshot: `1440-reduced-motion.png` |

**Fixed in release review.** The first CI run failed one harness UI check ("a hung server ends the run within its deadline"). The cause: the CI runner's SwiftShader passed the capability check, so the scene mounted during the harness workflow. Under software GL with a 4× CPU slowdown, that mount blocked the main thread for 3.6 s in one task. The fix checks the renderer name, adds the mount-time guard and stops a double toggle mounting two scenes. It also queues shader compilation early with `renderer.compile()`. That call does not make the guard see shader cost: it only queues compilation and linking. The guard sees that cost because `mount()` ends with a synchronous first draw.

**Measured mount breakdown** (temporary instrumented build, name check disabled; times in ms from the start of the mount):

| Run | PMREM done | `compile()` called | First draw | Mount total | `KHR_parallel_shader_compile` | Longest task |
|---|---|---|---|---|---|---|
| SwiftShader, 4× CPU slowdown | 287 | 2096 | 35 ms | 2178 | no | 3007 ms (fell back) |
| SwiftShader | 599 | 2100 | 48 ms | 2162 | no | 2990 ms (fell back) |
| M1 GPU | 56 | 72 | 23 ms | 103 | yes | 104 ms (3D kept) |

The cost is the environment map, not the shaders. On SwiftShader the main thread waits about 1.5–1.8 s for PMREM's GPU work. `compileAsync()` would not help: SwiftShader lacks `KHR_parallel_shader_compile`, so it would stall at first use anyway. On real GPUs, shaders and the first draw already take 23 ms.

**Remaining limitation.** Software rendering is excluded by renderer name. A software-rendered browser that hides its renderer name (for example Firefox with fingerprinting resistance) passes that check. It then mounts the scene: on SwiftShader the environment-map (PMREM) work and the first draw blocked the main thread for about 3 s in one task. Only after that does the mount-time check fall back to the flat map, and it does so for the rest of the visit. No JavaScript check can interrupt a blocking WebGL call. Avoiding this stall would mean dropping the environment map, which would visibly change the materials.

**Fixed in the last build pass.** In flat mode the stage buttons and stage text described scene objects (glass, tablets, chamber) that were not on screen. They now hide whenever the scene is not running; the SVG map and its board carry the same facts in HTML.

## Accessibility

- Every control is a native `<button>` with `aria-pressed`, at least 44 px. Keyboard check: Enter on "2 Bank policy" sets `aria-pressed="true"` and the title "2 · Bank policy"; Tab moves on to "3 Sealed computation".
- The canvas overlay is `aria-hidden`. What the scene shows is also in HTML: in the stage text (live region) and, always, in the route board under it, which reads from the same snapshot.
- Not done: an axe scan, a screen-reader pass and real-device testing.

## Validation

| Check | Result |
|---|---|
| `pnpm build` (strict `tsc --noEmit` and `vite build`) | Pass |
| `pnpm test` | **70 / 70**, 6 files |
| Fuzz: `FUZZ_SEED=7 FUZZ_RUNS=10000 vitest run tests/properties.test.ts` | **13 / 13** properties |
| Privacy harness with the leaky control (`PW_CHROMIUM=<Chrome> pnpm harness`) | **PASS**. 0 / 165 planted values leaked (browser and server), 15 workflows. Control 55 / 55 leaked. 0 external requests. Encrypted against plaintext max abs error 7.98e-9 over 5 runs. `offlineRiskDenied` true, `guardBlocked` true. UI fault checks 8 / 8, including offline queueing, reconnect sending once, a hung server and malformed answers |
| Sample workflow | *See it run* at each width: result shown; live line "ranges 97–99 B, sealed packet 306 KB" (measured) |
| KYC refusal | *Try sending it anyway* at each width: the red route and label appear only afterwards |
| Network | Same origin only. Exactly `POST /api/derived` and `POST /api/encrypted` per run; 0 external at every width; the scene chunk is fetched from the same origin |
| Console | 0 errors at every width, in reduced motion and across the flat and spatial toggles |

## Privacy-critical code: unchanged

`git diff --stat origin/main --` over the paths below printed nothing: `src/egress.ts src/he.ts src/contract.ts src/classify.ts src/compute.ts src/decision.ts src/planner.ts src/queue.ts src/validate.ts src/scoring.ts src/synthetic.ts src/verhoeff.ts src/journey.ts server api vercel.json harness tests`.

SHA-256 (first 16 hex digits), `origin/main` against this branch:

| File | main | branch |
|---|---|---|
| src/egress.ts | 89dc7ae2116176ec | 89dc7ae2116176ec |
| src/he.ts | ed3ac0481b00d5d2 | ed3ac0481b00d5d2 |
| src/contract.ts | b6d380bb06e9b302 | b6d380bb06e9b302 |
| src/validate.ts | 4fc11361e65357c5 | 4fc11361e65357c5 |
| src/queue.ts | 263fa4d0ee0f62e7 | 263fa4d0ee0f62e7 |
| src/decision.ts | 3ac76657a9d06054 | 3ac76657a9d06054 |
| src/compute.ts | 07136f24e1967563 | 07136f24e1967563 |
| src/planner.ts | 56c3e4c8fdf910b5 | 56c3e4c8fdf910b5 |
| src/classify.ts | 6ac053038e3a62c9 | 6ac053038e3a62c9 |
| server/ (tree listing) | 59ee291ea872eefc | 59ee291ea872eefc |

**Other privacy evidence**
- The lines added to `src/main.ts` contain no `send(`, `fetch` or `localStorage` (grep count 0).
- The CSP meta tag is byte-identical to `main`.
- The scene receives only the `Snap`: run states, two measured byte strings and board text with counts. It never receives a form value.

## Screenshots and recording

**Screenshots** (`screenshots/`):
- `{320,375,768,1280,1440}-first-screen.png`
- `{320,375,768,1280,1440}-idle.png` and `-after-run.png` (after a run and a KYC refusal)
- `1440-stage-{browser,policy,compute-sealed-packet,compute-lattice,result,kyc}.png`
- `1440-reduced-motion.png`, `1440-flat-map-toggle.png`, `1440-no-webgl-fallback.png`

**For comparison**, the previous Data Manifest map is at [`../transformation-2026-12-07/screenshots/final/1440-4-route.png`](../transformation-2026-12-07/screenshots/final/1440-4-route.png).

**Recording.** `recording/spatial-route-interactions.webm` (35 s, 960 px, 0.8 MB) shows, in order:
1. Load, then *See it run*.
2. The live choreography, then the Browser, Bank policy and Sealed computation stages.
3. Replay, then the Result stage.
4. *Try sending it anyway*, then the KYC stage, then Overview.

## Honest assessment

**What it adds**
- The SVG map is the more precise diagram: it names every step and size.
- The scene adds something the map cannot: containment you can see. The identity tablets visibly never leave a closed glass box. The red pane is a physical wall. The encrypted packet is a sealed object that goes into a separate chamber and comes back closed.
- Stage by stage, with the text beside it, a judge understands the architecture faster than from the map alone, and it is the thing on the page most likely to be remembered.

**What it costs**
- 142 kB gzip of lazy JavaScript and about 3 MB of heap, paid only by readers who scroll there on a capable GPU.
- +2.7 kB on initial load.
- About 480 lines of presentation code to maintain.

**Where it is weaker**
- The materials are good but not studio-grade. Without transmission the glass is a clearcoat translucency, not refraction, because refraction doubled the frame time.
- At 320–375 px the scene reads as a small model with number badges; the flat board under it does the explaining.
- The policy desk and lattice are abstract: they need the stage text to mean anything.

**Verdict.** A real but modest improvement. It strengthens the "Route of every check" section as a memorable centrepiece and changes nothing that already worked. The product's credibility still comes from the harness, the request log and the measured sizes, not from the scene. If bundle or maintenance cost ever matters more than the demo moment, deleting `src/scene3d.ts` and `src/spatial.ts` returns the page to the SVG map with no other change.
