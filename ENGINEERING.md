# Engineering record

One file for the baseline, every change, and the evidence behind it. Numbers here come from commands run on this machine (MacBook Air M1, 8 GB, Node 26.12, pnpm 10.28); raw outputs are named next to each one.

## 1. Baseline (before any change)

Commit `6d3ee38` on `main`, tagged `baseline-2026-12-04`. Work continues on branch `hardening/operational-excellence`.

| Check | Command | Result |
|---|---|---|
| Unit tests | `pnpm test` | 21 / 21 pass (3 files, 1.9 s) |
| Type check + build | `pnpm build` | passes; one warning: main JS chunk 1,471 kB (513 kB gzip), almost all node-seal WASM inlined as base64 |
| Egress harness | `PW_CHROMIUM=<chromium-headless-shell> pnpm harness` | PASS: app leaked 0 / 165 planted values (browser and server), 0 external requests, guard blocked 5 / 5, encrypted score within 1.0e-8 of plaintext 5 / 5, risk refused offline; control leaked 55 / 55 |
| Benchmark | `pnpm bench` | PASS (assertions held); derived p50 0.2 ms; encrypted total p50 18.6 ms / p95 23 ms over 30 runs; first use 276 ms |
| Dependency audit | `pnpm audit` | 5 advisories (2 critical, 3 moderate), all in the dev-only test runner: `vitest` 3.2.7 → `@vitest/mocker`, `tinypool`. Nothing in the shipped bundle. |
| Install scripts | grep of `node_modules` | only `esbuild` (postinstall downloads its platform binary); expected |
| Secret scan | grep over tracked files | no credentials; hits are the words "secret key" (SEAL) and the `VERCEL_OIDC_TOKEN` env var name read at runtime by the harness |
| CI | `.github/` | none |
| Lint / format | | none configured |

Note: the harness needed `PW_CHROMIUM` pointed at an already-installed headless shell, because the installed Playwright (1.65) expects a browser build that is not downloaded on this machine.

Not available in this session: Refero MCP (not connected; no tools exposed), so no Refero design research was done.

## 2. Official requirements (WD-03) → evidence

Source: problem statement captured 2026-10-12 (`~/snh26-preparation/01-problem-statement-audit.md`, verbatim snapshot in `sources/snapshots/web-dev.2026-10-12.txt`).

(filled in below as the audit completes)
