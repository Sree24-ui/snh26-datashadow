# Product

**What it is.** DataShadow Web: a browser-first loan pre-check built for the SNH'26 WD-03 problem statement. The user's profile is classified and computed on locally; the server receives only contract-declared coarse bands and one encrypted vector.

**Users and moment.** A judge (or a person checking a loan) opening a live URL with DevTools open, wanting to see with their own eyes what left the browser, and understand why, in under a minute.

**Mode.** Operate *and* explain. The proof is the product, and the product should show the proof visually, not only in tables and text.

**Assumptions (labelled).** Synthetic data only. Desktop-first for the demo, fully usable on a phone. Judges read English.

## Design direction (revised 2026-12-06, replaces the earlier lock)

The earlier lock ("typeset terminal on white paper", monochrome, colour only for location and pass/fail) produced a flat text-and-divider page. The user has reopened it. New direction: **a distinctive, visually rich privacy-tech product whose central visual is the privacy journey itself.** Clarity, accessibility and performance stay non-negotiable.

### Foundation that stays

Putty, Ink, Bone, Chalk, Vellum, Graphite, Paper and Signal (errors and refusals) remain the base palette. Monochrome is the canvas, not a rule.

### Semantic flow colours (proposed, not yet in `theme.css`)

One meaning each, used everywhere that meaning appears (field tags, diagram lanes, request rows, result attributions). Never decorative. Always paired with a text label or icon (WCAG 1.4.1).

| Token | Meaning | Recovered draft value | Proposed on light surfaces | Proposed on Ink |
|---|---|---|---|---|
| `--flow-local` | Stays inside the browser | `#1a7f37` | `#0e5524` | `#5fd38a` |
| `--flow-ranges` | Permitted data sent as ranges | `#0b5cad` | `#0a4a8f` | `#7cb8ff` |
| `--flow-encrypted` | Encrypted data sent to the server | `#6639ba` | `#522c9a` | `#b99cff` |

The draft values (`~/snh26-preparation/design-references/draft-tokens.md`) were measured on `#fafafa`. On Putty they fall short (green 2.86:1, blue 3.76:1, purple 4.14:1), so the proposed light values are deepened versions of the same hues. Measured (WCAG 2.x): on Putty 5.05 / 4.95 / 5.41; on Bone 7.14 / 7.00 / 7.65; white text on each ≥ 8.79. The Ink variants measure 11.2 / 10.2 / 9.3 on black. Exact values are finalised only after a direction is chosen.

### Principles

Explicitly permitted and encouraged:

1. **Custom SVG illustrations and diagrams**, inline and code-native (CSP-safe, no external assets).
2. **Rich, layered compositions**: panels that overlap or nest, a dark "server" plane against the light "browser" plane, and depth from tone and layering.
3. **Meaningful colour**: the three flow colours carry the story; Signal carries refusals.
4. **Interactive privacy visualisations** driven by live application state.
5. **Purposeful motion and transitions**: data moving along a lane, a ciphertext sealing, a result decrypting. Every animation must explain a step. `prefers-reduced-motion` gets an instant, static equivalent.
6. **Distinctive component treatments**: field tags, request "envelopes", sealed ciphertext blocks, the blocked KYC attempt.
7. **Expressive information hierarchy**: one dominant visual per screen; scale contrast; not uniform rows of equal weight.
8. **Visual storytelling**: the page reads as browser → ranges → encryption → server → return → decrypt.
9. **Designed processing and result states**: processing shows which stage is running and where; the result shows what decided it and where each part ran.

Gradients, shadows and 3D effects are **not banned, but not default**. Use them only when they clarify something (for example, depth separating browser from server). No decorative glows, blobs or gradient text.

### The privacy journey (central visual feature)

One SVG visual, reused in compact form on mobile, shows the six stages:

1. Sensitive identity fields stay in the browser (local).
2. Approved ranges are extracted and sent (ranges).
3. The encrypted score vector is sent (encrypted).
4. The server computes on ciphertext without a key.
5. The encrypted result returns.
6. The browser decrypts and presents the assessment.

It is driven by the app's real state: which stage is running, the request records, and the egress guard's refusals.

**Measurement rule.** Byte counts, request sizes, timings and leak counts shown in the interface must come from actual runtime measurement (the request inspector's records) or be visibly labelled *illustrative*. Never hard-code a number that looks live. Before a run, show stages without numbers or with an *illustrative* tag.

### Exploration workflow (mandatory before any visual implementation pass)

1. Propose **three materially different visual directions**, not variants of one layout.
2. For each, a quick mockup of: hero / first screen, main form, privacy-flow visualisation, processing state, result screen, mobile composition.
3. The user picks one (or combines specific parts) before any code or token change.
4. Only then update `theme.css` and implement, then verify against the chosen mockup, accessibility (contrast, focus, reduced motion) and the existing harness.

Mockups are working files and are not committed. For this round: three directions were compared, and a hybrid was chosen (transit map identity, two-plane structure, a sealed packet for encrypted data only), implemented in `src/journey.ts`.

### Unchanged constraints

Decision logic and privacy behaviour are out of scope for design work. The CSP stays as is: bundle everything, with no external fonts, images or scripts. Fonts must be self-hosted and openly licensed. The bundle budget stays small. One exception was adopted on 7 Dec: Three.js (pinned) for the spatial route, loaded only near its section, never needed to use the product, and backed by the SVG map. No other 3D or animation library. The demo must run on a MacBook Air M1 with 8 GB.
