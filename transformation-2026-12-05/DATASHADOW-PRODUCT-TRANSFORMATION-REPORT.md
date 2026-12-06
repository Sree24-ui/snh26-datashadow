# DataShadow: product transformation report

Date: 5 Dec 2026. Branch: `feature/product-transformation`, cut from `hardening/operational-excellence` (identical to `main` at `9915c37` for code). All of this work is uncommitted and runs only on this machine. Nothing was pushed, merged or deployed. **Production has not been retested. It still runs `9915c37`, which is the version before these changes.**

Inputs: `audit-2026-12-05/DATASHADOW-COMPREHENSIVE-PROJECT-AUDIT.md` and its screenshots, the source code, and the design brief. Refero MCP was not available in this session and was not used.

## 1. What changed

- **One result instead of two contradictory labels.**
  - Three checks now feed one outcome, and the most cautious check decides:
    - bank policy on the five bands
    - the encrypted risk score
    - affordability, including the new loan's EMI
  - If a check is missing, no outcome is shown.
- **Every server answer is checked before use.** A malformed answer produces "Result unavailable" with a retry button. It never produces a number.
- **Every request has a deadline.** A run can no longer stay on "Checking…" forever.
- **Offline no longer fabricates anything.**
  - The constant estimate is gone.
  - Only one request is queued.
  - Reconnecting sends that request once, and then the waiting encrypted check runs.
- **New interface built on the supplied tokens:**
  - a hero that explains the check, with a "What leaves this browser" summary
  - a grouped form
  - an ink "Before you send" panel beside the button, with a live preview of the exact request
  - a clear result card
  - "Where each part ran"
  - "How it works"
  - plain-language limits
- **Faster first load.** SEAL loads lazily, so first-load JS fell from 1,474 kB to 29.6 kB.

## 2. Bugs fixed

| Audit finding | Root cause | Fix | Test |
|---|---|---|---|
| Eligibility and risk contradicted each other for ~4.6% of profiles. Example: "Likely" beside a high risk score. | Two unrelated models: a band lookup table and a linear encrypted score. The page showed both with no rule for which one decides. | `src/decision.ts`: `decide()` takes the most cautious of the three parts and records which part decided. | `tests/result.test.ts`: both audit profiles; invariant over 20,000 synthetic profiles; every combination of parts; boundaries |
| "Likely" shown beside repayments of 120% of income | The band policy ignores the new loan's EMI | Affordability (FOIR) is now a decision part: ≤ 40% likely, ≤ 55% review, otherwise unlikely | audit case 2 (80k income, ₹5 L over 6 months) |
| `₹NaN`, `undefined–undefined%`, "Likely · 557%" | Answers were used without checking. A string `"11"` concatenated into a rate. | `parseDerivedResponse` / `parseEncryptedResponse` run inside `send()`. They require exact keys, enum values, finite rates between 0.1 and 36, low ≤ high, a ciphertext with a SEAL header, a finite bias and increasing thresholds. Decrypted contributions must be finite and ≤ 1e5. | 13 malformed bodies rejected; encrypted rejections; harness UI check 3 (5 malformed bodies plus a malformed ciphertext in a real browser) |
| Stuck on "Checking…" when the server hangs | `fetch` had no timeout | `AbortSignal.timeout`: 8 s for bands, 20 s for the ciphertext. It also covers reading the body. A timeout is shown as "did not answer within N seconds", with a retry button. | unit test with a hung fetch; harness UI check 4 (finishes in under 12 s) |
| Offline "estimate" was `{review, 11–14%}` for every profile | A fixed fallback table | Removed. The planner now returns `QUEUED`, and the page says "Waiting for the server · No result yet". | planner test; property test "QUEUED ⇒ offline, server policy never LOCAL"; harness UI check 8 |
| Reconnect sent every stale and duplicate profile, and the risk check never retried | An outbox array of every attempt | The outbox holds a single entry for the profile on screen and is cleared when the page loads. Reconnect is single-flight; it applies the answer only if it matches the current request, then retries the waiting risk check. | harness UI check 8 (exactly 1 POST, queue `[]`, risk `[data-score]` present) |
| Age was a day behind in IST before 05:30 | UTC date arithmetic | Local calendar date in `ageYears` | existing age tests |
| A blank ID field showed "invalid"; a runtime failure showed the "not allowed" chip; internal error text appeared on the page | Planner states and runtime states were mixed | A separate failed state; "not given" for blank ID fields; internal errors go to the console only | harness UI checks 2 and 3 |
| A failed key-pair creation was cached for good | The session promise was never reset | The promise is reset when creation fails | manual code path; harness encrypted runs |

**Business rules.** These are documented in `ENGINEERING.md` section 10.

- **Risk thresholds** are [0.5, 1.2]: below 0.5 is low, below 1.2 is medium, anything higher is high.
- **FOIR limits** are 0.40 and 0.55.
- **A value exactly on an edge belongs to the milder class.**
- **All limits are illustrative**, like the band policy itself.

## 3. Design system

- **Source of truth.** All tokens live in `src/theme.css`, as CSS custom properties on `:root`.
  - `src/style.css` uses only these variables. It contains no raw colours, sizes or radii, apart from 1 px hairlines.
- **Tailwind.** The project does not use Tailwind: it is Vite with plain CSS, and Tailwind is not installed. So the supplied `@theme` block is expressed once as custom properties, not in two places.
  - The token JSON and the reference CSS files named in the brief were not on disk. I used the values given in the brief.
- **Colours:**
  - Putty #c4c3b6 is the canvas.
  - Bone #e7e5e4 is used for cards.
  - Chalk #ebebeb is used for the outcome section and the footer.
  - Ink #000 is used for dark sections, text and borders.
  - Vellum #dfdcd5 is used for hairlines.
  - Graphite #595855 is used for secondary text, on Bone and Chalk only.
  - Ash #808080 is unused, because the page has no placeholders.
  - Paper #fff is used for reverse text.
- **The one added colour is Signal #8c1d18**, used for errors and refusals. It is always paired with ✕ or text.
- **Contrast** was measured with WCAG relative luminance:

  | Pair | Ratio | Result |
  |---|---|---|
  | Ink on Putty | 11.8:1 | passes |
  | Graphite on Bone | 5.7:1 | passes |
  | Graphite on Chalk | 6.0:1 | passes |
  | Graphite on Putty | 4.0:1 | fails for body text, so Graphite is not used on Putty |
  | Signal on Bone | 7.3:1 | passes |
- **Type:**
  - Display font: `"Davinci", Georgia, serif`.
  - UI font: `"Helvetica Now", "Helvetica Neue", Helvetica, Inter, Arial, system-ui`.
  - Neither licensed face is in the repository, and none was downloaded, so the page renders in the fallback fonts.
  - The Geist font packages were removed.
  - Scale is 15/1.5, 22/1.33, 26/1.33, 43/1.1 and 52/1. Headings, the lede and the verdict use `clamp()` and reach these sizes at desktop widths.
  - Serif is used only for the hero, section headings and the verdict.
- **Spacing:** 4, 16, 20, 28, 32, 36, 40, 52, 60, 96 and 168 px, plus a section gap of 80, card padding of 24 and an element gap of 6.
- **Radii:** cards 9 px, links 2 px, buttons 28.8 px.
- **Buttons:** the primary pill is black with 9 px × 17 px padding and is used for one action per area.
- **Effects:** none. No gradients and no shadows. Section transitions are hard edges.

## 4. Responsive results

Screenshots are in `transformation-2026-12-05/screenshots/`. They were taken with the Playwright headless shell at 1440, 1280, 768, 375 and 320 px.

- **Shots per width.** Every width has `0-first-screen`, `1-initial` and `2-result`.
- **Extra shots at 1440 and 375:** `3-offline`, `4-invalid`, `5-malformed` and `6-guard-inspector`.
- **At every width:**
  - No horizontal scroll.
  - No element overflows the viewport.
  - No console errors.
  - The final result renders.
- **Layout:**
  - Above 1080 px: the form and the "Before you send" panel sit side by side in a 7:5 split, and the panel stays fixed in view while the form scrolls.
  - From 800 px down: they stack, with the panel and button directly below the form.
  - At 360 px and below: the header's switch label shortens to "Offline".
  - At every width, starting a check scrolls the result into view.
- **Accessibility:**
  - Tab order follows the visual order.
  - There is a skip link.
  - Each field has a label, a hint, and an error linked through `aria-describedby`.
  - Errors move focus to the field.
  - The result area is a polite live region.
  - Reduced motion is respected.
- **Remaining small targets:**
  - the wordmark link (22 px tall)
  - the switch input, which sits inside a 44 px label
  - one inline text link
- **Not done:** a screen-reader pass with VoiceOver.

## 5. Testing

Raw outputs are in the session scratchpad. Copies of the evidence are listed below.

| Command | Result |
|---|---|
| `pnpm exec tsc --noEmit` | passes |
| `pnpm test` | 65 of 65 tests pass, in 6 files. There were 41 before. `tests/result.test.ts` adds 24, the planner and property tests were updated, and no assertion was weakened. |
| `FUZZ_SEED=1 FUZZ_RUNS=10000 vitest run tests/properties.test.ts` | 13 of 13 pass (18.6 s) |
| `pnpm build` | passes |
| `pnpm audit` | no known vulnerabilities |
| `pnpm harness` (local, Chromium headless shell) | **PASS** (details below) |
| `pnpm bench` | see section 7 |

**Harness details:**

- 0 of 165 planted values leaked, in browser requests or on the server.
- The control leaked 55 of 55, as it should.
- 0 external requests.
- The guard blocked the forced attempt.
- Encrypted score error was 7.3e-9.
- The encrypted check was refused while offline.
- 8 of 8 UI checks passed.
- Evidence: `harness/evidence/2026-12-05-local-transformation.json`.

The harness was updated to match the new interface, and it now checks more than before. The UI check count went from 5 to 8, and the pass condition requires all 8. The new checks cover malformed answers, a hung server, and the request preview matching the body sent. The offline check is stricter: exactly one POST, then a final result with a score.

## 6. Security preserved

- `src/egress.ts` is still the only code that calls `fetch`. The contract check, the guard and the log are unchanged. The only addition is response parsing after the request.
- Unchanged:
  - the shared contract and validation
  - the server-side checks
  - the size caps
  - the ciphertext inflation cap
  - the security headers in `vercel.json`
  - the CSP meta tag
- No secrets were read or printed. No Vercel settings or deployment protection were touched.
- The policy weights and `scoreBands` were confirmed absent from both client chunks.
- The response checks narrow what the client accepts. They do not loosen anything.

## 7. Performance

| | Before (`main`) | After |
|---|---|---|
| Render-blocking JS | 1,474 kB (514 kB gzip), one bundle | 29.6 kB (11.7 kB gzip); SEAL is still preloaded about 0.2 s after opening, see DATASHADOW-FINAL-VERIFICATION.md |
| SEAL chunk | in the first-load bundle | 1,456 kB (507 kB gzip), loaded with `import()` after first paint |
| CSS | 6.9 kB source plus self-hosted Geist font files | 13.8 kB built, no font files |
| Encrypted total p50 / p95 | 12.1–13.4 / 15.0–19.6 ms | 13.2 / 19.2 ms (encrypt 4.5 ms, round trip 7.1 ms, decrypt 1.4 ms) |
| Bands p50 | 0.16–0.17 ms | 0.17 ms |
| Decrypted label agreement | 200/200 | 200/200, error 1.8e-8 |

Bench evidence: `bench/out/evidence/2026-12-05-transformation.json`. The cryptography is unchanged. SEAL still runs on the main thread, and a Worker was not added.

## 8. Limitations

- **Production is not retested.** It runs `9915c37`. Every production URL requires a Vercel login, so judges cannot open it. Deciding judge access is still the owner's call.
- **No linting or formatting.** The project has no lint or format tooling, so none was run.
- **Fonts are fallbacks.** Davinci and Helvetica Now are not licensed or present, so the page uses Georgia and Helvetica Neue or Arial.
- **Illustrative limits.** The FOIR limits and band policy are illustrative and fitted to synthetic data, not real lending rules.
- **No result integrity.** A malicious server can return a plausible wrong answer. The parsers reject only grossly wrong answers.
- **Not verified:**
  - VoiceOver screen-reader pass
  - browsers other than Chromium
- **Refero MCP** was unavailable, so no reference research was done through it.

## 9. Files changed

**Modified:**
- Source:
  - `index.html`
  - `src/main.ts`
  - `src/style.css`
  - `src/egress.ts`
  - `src/validate.ts`
  - `src/planner.ts`
  - `src/queue.ts`
  - `src/he.ts`
  - `src/compute.ts`
  - `src/scoring.ts`
- Tests and harness:
  - `tests/core.test.ts`
  - `tests/he.test.ts`
  - `tests/properties.test.ts`
  - `harness/egress-test.ts`
  - `bench/bench.ts`
- Generated: `bench/out/report.json`
- Packages: `package.json` and `pnpm-lock.yaml` (Geist packages removed)
- Docs: `README.md`, `ENGINEERING.md`, `DEMO.md`

**New:**
- `src/decision.ts`
- `src/theme.css`
- `tests/result.test.ts`
- `harness/evidence/2026-12-05-local-transformation.json`
- `bench/out/evidence/2026-12-05-transformation.json`
- `transformation-2026-12-05/`, containing this report and the screenshots

**Untracked from earlier work, preserved untouched:**
- `audit-2026-12-05/`
- `harness/evidence/2026-12-05-preview-acce853.json`
- `harness/evidence/2026-12-05-production-oau4us38b.json`

## 10. Git state

- Branch: `feature/product-transformation`, with no commits of its own.
- `main` is at `9915c37`, unchanged.
- No reset, clean, rebase, push, merge or deploy was done.

## 11. Demo

- Run locally: `pnpm build && pnpm serve`, then open http://localhost:4173. A server from this session is also serving the current build at http://localhost:4175.
- Script: `DEMO.md`. It covers four workflows:
  - sample profile → private check → final result
  - offline → "Waiting for the server" → reconnect → final result
  - "Try sending it anyway" → blocked request in the inspector
  - a malformed or failing server, simulated by the harness
