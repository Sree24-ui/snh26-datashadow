# Verification, 2026-12-07 (branch `feature/final-product-transformation`)

**Setup**
- Local only: production was not touched and still serves `main` @ `80ebc72`.
- Machine: Apple M1, Chrome (Playwright `channel: chrome`).
- Server: `pnpm serve` on the built `dist/`.
- Data: synthetic only.

## Results

| # | Check | Result |
|---|---|---|
| 1 | `pnpm build` (`tsc --noEmit` strict + `vite build`) | Pass |
| 2 | `pnpm test` | **70 / 70** passed, 6 files |
| 3 | Fuzz: `FUZZ_SEED=7 FUZZ_RUNS=10000 vitest run tests/properties.test.ts` | **13 / 13** properties passed. Run before the final CSS-only review fixes, which cannot affect it: it tests `src/` logic that did not change |
| 4 | Privacy harness + leaky control: `PW_CHROMIUM=<Chrome> pnpm harness` | **PASS** on the final build (re-run after the last CSS cleanup). See the list below |
| 5 | Sample workflow through the new *See it run* button | Result in about 0.2 s once the encryption library is loaded. The declared contents showed `97 B sent`, `306 KB sent`, `0 ever`; the comparison listed the same two requests; `0 of 11 sensitive values in any readable request` |
| 6 | KYC refusal | *Try sending it anyway* → `.chip.blocked`; the declared identifiers changed to `0 · 1 refused`; the comparison lists "Refused before sending … never sent" |
| 7 | Offline, then reconnect (app toggle) | Offline: the result read *Waiting for the server*, and the declared sizes read `not sent`. After reconnect: *Illustrative assessment* with the measured sizes |
| 8 | Widths 320 / 375 / 768 / 1280 / 1440 | Horizontal overflow 0 at every width; no console errors; exactly `POST /api/derived` and `POST /api/encrypted` per run |
| 9 | Keyboard | Tab order: skip link → brand → nav (5) → offline switch → *See it run* → *Try your own figures* → *Engineering evidence* → *Inspect every request* → *Use a sample profile* → form. Visible focus on every stop |
| 10 | Reduced motion (`reducedMotion: 'reduce'`, 375 px) | Stamp `animation-name: none`; scan-bar transitions off; the route-map packets are placed without `animateMotion` (existing code); the demo completes |
| 11 | Network | Same-origin only: the HTML, one JS file, one CSS file, five woff2 fonts, the lazy encryption chunk, and the two API POSTs. No external requests (the harness also counts 0) |
| 12 | Sensitive values in requests | Harness 0 / 165 (browser and server). The on-page check reports 0 of 11 for the demo profile |
| 13 | Bundle and load | See [REPORT.md §6](REPORT.md#6-bundle-and-load-impact): +3.2 kB gzipped of HTML, CSS and JS, +80.4 kB of fonts. On slow 4G: FCP 688–760 → 820–928 ms; load event 755–843 → 1,304–1,315 ms |
| 15 | Refinement pass (sealed packet, refusal stamp, copy) | Re-ran build, 70 / 70 tests and the harness (PASS, above). Five widths: overflow 0, no console errors; after *Try sending it anyway* the KYC row gets `.refused` and the stamp sits below the status text at every width. The stamp animation is off under reduced motion. Packet parameters checked against `src/he.ts` (8192, 60/40/60, 2^40, tc128) |
| 14 | 3D / WebGL | No 3D shipped. The Three.js prototype's no-WebGL fallback was tested in isolation (`?nogl` → the static SVG scene) |

Harness details (row 4):
- `appLeakedBrowser` 0 and `appLeakedServer` 0 of 165 planted values, over 15 workflows.
- Control: 55 / 55 leaked.
- `external`: 0.
- Encrypted against plaintext score: max abs error 2.5e-9 over 5 runs (earlier runs today: 8.5e-9 and 8.8e-9).
- `offlineRiskDenied` and `guardBlocked`: both true.
- UI fault checks: 8 / 8.
- Raw report: [`harness/evidence/2026-12-07-local-final-transformation.json`](../harness/evidence/2026-12-07-local-final-transformation.json).

## Privacy-critical code: before and after

`git diff --stat origin/main --` over the paths below printed nothing (no changes): `src/egress.ts src/he.ts src/contract.ts src/classify.ts src/compute.ts src/decision.ts src/planner.ts src/queue.ts src/validate.ts src/scoring.ts src/synthetic.ts src/verhoeff.ts src/journey.ts server api vercel.json harness tests`.

SHA-256 (first 16 hex), `origin/main` against this branch:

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
| api/ (tree listing) | 1b886930e782d04b | 1b886930e782d04b |

In `src/main.ts`, the diff adds no `send(`, `fetch` or `localStorage` (grep count 0 over changed lines). The two additions are:
- `refreshDeclared()`, which reads `egressLog` and the form and writes text into the page;
- the `#demo` click handler, which calls the existing `loadSynthetic()` and `form.requestSubmit()`.

The CSP meta tag in `index.html` is byte-identical to `main`.

## Not done

- No hosted run of this branch: no deployment was made.
- No axe scan, screen-reader pass or real-device testing.
