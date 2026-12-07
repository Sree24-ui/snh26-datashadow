# Two-minute demo video: script and shot list

Status: **script only. The video has not been recorded.** Record it against the live URL after this branch is merged and deployed, or against `pnpm build && pnpm serve` (http://localhost:4173). Synthetic data only; the sample profile is generated in the page.

Format: 1920×1080 screen recording of a 1440 px browser window, plus one 375 px phone segment. Voice-over, no music under speech. Keep the cursor still while text is on screen.

| # | Time | Shot (what is on screen) | Action | Voice-over |
|---|---|---|---|---|
| 1 | 0:00–0:12 | First screen: "Your identity never leaves this browser.", the three entry points, the declared contents (all "not sent yet"), the *Retained at origin* stamp | None. Let the stamp land | "Loan pre-checks ask for your PAN, Aadhaar, income and debts. DataShadow runs the same check without any of that leaving your browser in readable form." |
| 2 | 0:12–0:20 | Same screen, cursor on *See it run* | Click *See it run* | "This button runs the real workflow on a synthetic profile: same form, same guard, same requests." |
| 3 | 0:20–0:45 | *Route of every check*: route map and scan board filling in | Wait for all five scans to tick | "Green ends here: identity never crosses the boundary. Blue crosses as five broad ranges, about a hundred bytes. Purple is the exact figures, sealed with a CKKS key made in this page. The bank computes on the packet without being able to read it, and the result comes back sealed." |
| 4 | 0:45–1:00 | *Your result* and *Where each part ran* | Scroll slowly | "The assessment is decided here, in the browser. Each part says where it ran: affordability locally, the bank's policy on the ranges, the risk score on ciphertext." |
| 5 | 1:00–1:12 | *Where each part ran* → KYC row | Click *Try sending it anyway* | "A KYC lookup would need name and PAN. Try to send it anyway, and the egress guard refuses it before it leaves." |
| 6 | 1:12–1:27 | Scroll to top: declared contents now show measured sizes and "0 · 1 refused"; then *What leaves, compared* | Scroll | "Everything on this sheet comes from the request log. A conventional form would send twelve readable fields. DataShadow sent five ranges and one sealed packet, and zero of the eleven sensitive values appear in any readable request." |
| 7 | 1:27–1:40 | Header: *Simulate offline* on, run again; result says *Waiting for the server*; switch off; result returns | Toggle, run, toggle | "Offline, nothing is estimated: the ranges wait in a one-slot queue and the encrypted check waits. On reconnect, it sends once and finishes." |
| 8 | 1:40–1:50 | 375 px phone view of the first screen and the vertical route | Cut | "The same sheet on a phone." |
| 9 | 1:50–2:00 | *Engineering evidence* table, then *What the encryption protects* | Scroll | "Against the public deployment, the harness planted 165 identity values and found none in any request, while a deliberately leaky form leaked all 55. What encryption does not protect, the model's weights and integrity, is stated on the page." |

## Checks before recording

- Hard-refresh so the stamp animation plays and the declared contents read "not sent yet".
- Turn system reduced motion off for the recording; check once with it on that every state still reads.
- Close the request inspector before shot 6 so the sheet is clean, and open it once for a second at the end of shot 5 if time allows.
- Do not show the browser's address bar, bookmarks or any account.

## What not to say

- No claim that this is a lending decision, approval or a validated model.
- No numbers other than those on screen or in the evidence table (sizes vary slightly by profile: ranges about 94–99 B, sealed packet about 306–307 KB).
