# Preview deployment verification, 2026-12-06

Scope: the Vercel **preview** deployment for PR #3 only. This is not a production verification; production has not been retested since the redesign.

- Deployment: `snh26-datashadow-g1mvrf3pg-…vercel.app` (`dpl_QPHLqgJwdyZV2ouUFFp7L9F7u2qB`), target preview, created 2026-12-06 13:58 IST.
- Commit: `9d77e52`. The Vercel status check on that commit links this deployment, and the served asset names match the local build (`index-CtY80qIQ.js`, `index-DSLUjIZa.css`).
- Access: Deployment Protection stayed on (unauthenticated request → 302). Reached with the short-lived local development OIDC header; no protection settings changed, no bypass secret used, no token recorded here.

## Hosted harness (`HARNESS_URL` mode): PASS

Raw report: [`harness/evidence/2026-12-06-preview-g1mvrf3pg.json`](../../../harness/evidence/2026-12-06-preview-g1mvrf3pg.json); log: [`harness.txt`](harness.txt).

| Check | Result |
|---|---|
| Browser egress, app workflows | 15 runs, 165 planted values, **0 leaked** |
| Leaky control | 55/55 leaked (browser and server): the harness detects leaks |
| Requests to external hosts | 0 |
| Encrypted score accuracy | max abs error 8.47e-9 over 5 encrypted runs |
| Offline risk request refused / KYC guard blocked | yes / yes |

**Not performed in hosted mode:** server-side leak measurement (server logs are not readable on a hosted deployment) and the eight UI fault checks (`uiChecks: {}`). Both passed in the local run only.

## Browser check at 320, 375, 768, 1280, 1440 px

[`interaction.json`](interaction.json): at every width the journey reached 5/5 stages, the result read "Illustrative assessment", sizes shown were measured from real requests (5 ranges 94–99 B, sealed packet 306–307 KB), no console errors, no 4xx, no horizontal overflow.

Screenshots committed: `screenshots/{1440,375}-{journey-done,result}.png`. The other widths were checked but kept out of the repository to save space.
