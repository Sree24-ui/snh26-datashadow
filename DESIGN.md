---
name: DataShadow
description: A private loan pre-check set as one consignment note.
colors:
  desk: "#d8d5ca"
  sheet: "#f6f5f0"
  ink: "#16130f"
  bone: "#ecebe4"
  vellum: "#d9d5c8"
  graphite: "#4f4b44"
  paper: "#ffffff"
  server: "#161411"
  print: "#b30e29"
  print-soft: "#b30e2926"
  signal: "#8f0a1f"
  signal-d: "#ff8a80"
  flow-local: "#0e5524"
  flow-local-d: "#5fd38a"
  flow-ranges: "#0a4a8f"
  flow-ranges-d: "#7cb8ff"
  flow-encrypted: "#522c9a"
  flow-encrypted-d: "#b99cff"
typography:
  display:
    fontFamily: "Archivo, Helvetica Neue, Arial, sans-serif"
    fontSize: "clamp(40px, 4.6vw + 8px, 76px)"
    fontWeight: 800
    lineHeight: 0.96
    letterSpacing: "-0.035em"
  headline:
    fontFamily: "Archivo, Helvetica Neue, Arial, sans-serif"
    fontSize: "clamp(28px, 1.8vw + 16px, 36px)"
    fontWeight: 800
    lineHeight: 1.05
    letterSpacing: "-0.03em"
  title:
    fontFamily: "Archivo, Helvetica Neue, Arial, sans-serif"
    fontSize: "24px"
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  subtitle:
    fontFamily: "Archivo, Helvetica Neue, Arial, sans-serif"
    fontSize: "20px"
    fontWeight: 800
    lineHeight: 1.35
    letterSpacing: "-0.015em"
  body:
    fontFamily: "Archivo, Helvetica Neue, Arial, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Archivo, Helvetica Neue, Arial, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "0.04em"
  value:
    fontFamily: "Courier Prime, Courier New, ui-monospace, monospace"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.3
  value-strong:
    fontFamily: "Courier Prime, Courier New, ui-monospace, monospace"
    fontSize: "17px"
    fontWeight: 700
    lineHeight: 1.3
rounded:
  button: "0px"
  link: "2px"
spacing:
  s-1: "4px"
  gap-el: "6px"
  s-4: "16px"
  s-5: "20px"
  s-7: "28px"
  s-8: "32px"
  s-10: "40px"
  s-13: "52px"
  section-gap: "64px"
  cell-pad: "clamp(16px, 2.4vw, 28px)"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.sheet}"
    typography: "{typography.body}"
    rounded: "{rounded.button}"
    padding: "10px 18px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
  button-ghost:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.button}"
    padding: "10px 18px"
    height: "44px"
  button-ghost-hover:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.sheet}"
  input-field:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.value}"
    rounded: "{rounded.button}"
    padding: "10px 12px"
    height: "44px"
  field-key:
    textColor: "{colors.print}"
    typography: "{typography.label}"
  service-row:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    padding: "14px 16px"
  service-row-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.sheet}"
---

# Design System: DataShadow

## Overview

**Creative North Star: "The Consignment Note"**

The whole page is one data manifest lying on a desk. Header, main and footer are a single continuous document on sheet stock, framed and divided by the form's own red print. Content sits in ruled cells, not cards: every boundary is a printed rule shared between neighbours. Printed form text (field keys, numbering, document id, the stamp) is red; anything filled in or measured (byte sizes, figures, request bodies, input values) is typewritten in Courier Prime; everything else is one grotesque, Archivo.

Colour beyond the print is reserved for data: green, blue and purple each mean exactly one route, and always sit beside the words that say it. The bank's side of the route map is the only dark plane on the page. Motion is limited to the stamp landing once and to scan states driven by real run state.

**Key Characteristics:**
- One sheet, red-ruled frame, desk-grey margins only beside it.
- Cells divided by rules, never floating cards.
- Red uppercase field keys; typewritten values.
- Three data-class colours, one meaning each.
- One dark plane: the bank server in the route map.
- The drawn tick-box is the page's mark.

## Colors

Warm off-white paper and near-black ink, one print red, and three dark data colours that each name a route.

### Primary
- **Form Print Red** (print): rules, field keys, numbering, document id, the stamp, the privacy-boundary seam, the text caret. Never the only carrier of meaning. Its 15% tint (print-soft) draws the dashed inner rules and the hatch on the conventional-form cell.

### Secondary
- **Stays-Here Green** (flow-local): data that stays in this browser. Lighter twin flow-local-d for the dark plane.
- **Ranges Blue** (flow-ranges): data sent as coarse ranges. Twin flow-ranges-d on the dark plane.
- **Sealed Purple** (flow-encrypted): data sent encrypted. Twin flow-encrypted-d on the dark plane.

### Tertiary
- **Refusal Red** (signal): errors, refusals, blocked and failed states; always paired with a text label. Twin signal-d on the dark plane.

### Neutral
- **Desk Grey** (desk): only the margins beside the sheet.
- **Manifest Sheet** (sheet): the document surface.
- **Carbon Ink** (ink): text, filled entries, primary buttons, hubs.
- **Bone** (bone): the browser plane of the route map.
- **Vellum** (vellum): 1px hairlines between rows and metrics.
- **Graphite** (graphite): secondary text, captions, hints.
- **Paper White** (paper): input boxes, service rows, reverse text.
- **Server Black** (server): the bank plane of the route map.

### Named Rules
**The One Meaning Rule.** Green is "stays in this browser", blue is "sent as ranges", purple is "sent encrypted". No colour takes a second job, and each always appears next to its words (bar swatch, dot, line, chip).

**The One Dark Plane Rule.** The bank's side of the route map is the only dark surface. Every other section, including the send panel, is sheet.

**The Print Is Not Data Rule.** Red marks the form itself. Status is carried by words first; refusal red repeats them.

## Typography

**Display Font:** Archivo 400/600/800 (with Helvetica Neue, Arial)
**Label/Mono Font:** Courier Prime 400/700 (with Courier New, ui-monospace)

Both self-hosted via @fontsource (CSP font-src 'self').

**Character:** A heavy, tight grotesque for the form's voice; a typewriter face only for what was filled in or measured.

### Hierarchy
- **Display** (800, clamp(40px to 76px), 0.96, -0.035em): the single hero line, max 12ch. The result verdict uses the same weight at clamp(40px to 72px).
- **Headline** (800, clamp(28px to 36px), 1.05, -0.03em): section heads.
- **Title** (800, 24px, 1.2): sub-section heads.
- **Subtitle** (800, 20px, 1.35): fieldset legends, step names, disclosure summaries, part states.
- **Body** (400, 16px, 1.5): running text, 46 to 66ch measures; ledes at 17 to 20px.
- **Label** (600, 13px, 0.04em, uppercase, print red): field keys, column heads, table heads.
- **Value** (Courier Prime 400/700, 13 to 24px): inputs, declared sizes, metrics, request bodies, step and limit numbers, map measurements. Tabular lining figures.

### Named Rules
**The Typewriter Rule.** Courier Prime sets only filled-in values, sizes, counts and request bodies. Prose, headings and keys stay in Archivo.

## Layout

A single centred sheet (max 1240px) with cell padding of clamp(16px, 2.4vw, 28px) and 64px section rhythm (52px under 800px), on a 4px spacing base. The first screen is a 2x2 grid of ruled cells (1.3fr / 1fr); the check is a 7fr / 5fr form-plus-sticky-send-panel; the outcome is 7fr / 5fr. Breakpoints: 1080px (nav hides, map switches to the vertical geometry), 900px (cells stack), 800px (check stacks, send panel unsticks), 640px (sheet frame and margins drop, tables become two-column rows), 480px (buttons full-width). Every touch target is at least 44px.

## Elevation & Depth

Flat. Depth is the sheet on the desk and nothing else: one soft lift under the sheet's foot (`box-shadow: 0 30px 40px -34px #0006`). Everything inside the sheet separates by rules and fills (bone panels, the server plane), never shadow.

### Named Rules
**The Sheet Lift Rule.** The only shadow is the sheet's own lift off the desk.

**The Spatial Exception.** Inside the spatial route's canvas (below), light, shadow and translucency are allowed because they carry meaning: depth separates browser from bank, glass shows what is enclosed. They never leave the canvas; the page around it stays flat.

## Shapes

Square corners throughout (0px on buttons, inputs, cells, chips, panels); 2px only on link and focus outlines. Two rule weights: the print rule (1.5px solid print red) for frames and cell boundaries, and the hairline (1px vellum) for rows; 1px dashed print-soft for divisions inside a cell. Rounded forms appear only inside the route map's drawing (round line caps, stadium hubs and seam tag, the ranges pill) and on the 10px route dots.

## Components

### Buttons
- **Shape:** square (0px), 1.5px ink border, min-height 44px.
- **Primary:** ink fill, sheet text, Archivo 600 16px, 10px 18px. Hover inverts to paper.
- **Ghost:** paper fill, ink text; hover inverts to ink.
- **Small:** 36px, 13px text.

### Chips
- **Style:** 1.5px border in currentColor, 13px, square. Local green, derived blue, encrypted purple-filled with paper text; queued and working dashed; deny and failed in refusal red.

### Cards / Containers
- **Cells, not cards:** ruled cells share print-red rules; adjacent fieldsets overlap their borders so parts read as boxes on one form. No radius, no shadow.

### Inputs / Fields
- **Style:** paper box, no side borders, 1.5px ink underline, Courier Prime 17px, print-red caret.
- **Focus:** 2px ink outline, 1px offset.
- **Error:** 3px refusal-red underline, pale red fill, message in refusal red below.

### Navigation
- Archivo 600 15px ink links in the header; hover underlines in print red. Hidden under 1080px. The offline switch is a square ink-bordered track with a square thumb.

### The Tick-Box (signature mark)
A drawn 12px square with a 1.5px currentColor border. Filled means yes or done, a diagonal strike means no or failed, half-filled means partly or in progress, dashed means queued. Used in the protection table and the route board; the service rows carry an empty 20px box, filled for the primary route.

### The Stamp
A double 3px print-red border, Archivo 800 14px uppercase, rotated -7deg, multiply blend. It lands once on load (scale 1.6 to 1, 0.45s, 0.5s delay); static under reduced motion and inline under 640px.

The refusal stamp is the same mark in refusal red (13px, "Refused at origin"). It is set on the KYC row only after the egress guard has actually refused the lookup, sits below the row's status text, and lands in 0.35s with no delay (static under reduced motion). Only these two stamps exist: one states what is kept, the other what was refused.

### The Sealed Packet
The encrypted path's figure in the encryption section: a paper cell with a 1.5px purple border, a purple key "Sealed packet", the five field names in graphite Courier Prime, each followed by a 6px dashed purple bar standing in for ciphertext, and a 56px double-bordered purple seal reading CKKS on the bottom edge. Beside it, a two-column specification list (print-red keys, Courier Prime values) states only parameters read from `src/he.ts`. The packet never shows a value or a size it did not measure.

### Route Map and Scan Bars
An SVG transit map in two hand-laid geometries (horizontal above 1080px, vertical below): bone browser plane, server-black bank plane, a dashed print-red seam labelled PRIVACY BOUNDARY. Lines are 9px in the flow colours (-d twins on the dark plane); active segments march, queued segments dot, failed segments turn refusal red. The route board under it gives each stage a 5px flow-colour bar that fills from 12% as real run state advances. All map and bar motion stops under prefers-reduced-motion.

### The Spatial Route
A lazy-loaded Three.js (0.187.0, pinned) model of the same route, inside "Route of every check", above the route board. It replaces the SVG map only while it runs; the map is the fallback and the default.
- **Ground:** the bone sheet slab (browser) and the server-black slab (bank), on the desk colour. A red glass pane with a print-red frame is the privacy boundary.
- **Objects, one meaning each:** a green-edged glass vitrine holding seven green tablets (identity, retained) and an ink key; a dark metal policy desk with five slots that light only after the policy answered; a violet glass chamber with a pedestal and a five-bar weight lattice; blue capsules for ranges, one purple lidded packet with a seal for the encrypted figures; a red dashed route, barrier and X that exist only after a real refusal.
- **Colour:** every scene colour is read from the CSS tokens at mount. Material tints that have no token are scene-internal only: `#fff6e8` (key light), `#2b2723` (desk metal), `#1d2b3c` (unlit slot), `#ffffff` (glass base).
- **Labels:** HTML overlays (Archivo 600 12px uppercase, sheet fill, 1px print-red rule, ink number badge), projected from 3D anchors, clamped to the frame and nudged apart. Under 640px only the badges show, except the boundary label.
- **Controls:** real buttons above the canvas (six stages, Replay, flat-map toggle), 44px, pressed state in ink. The stage text below is an `aria-live` region; the measured byte line sits outside it.
- **Motion:** renders on demand; tweens of 0.3–1.5s, camera moves of 1.1s; nothing rotates or loops. Under reduced motion every state is placed at once and the camera cuts.
- **Fallbacks:** no WebGL 2, a software renderer (detected by renderer name), `?flat`, a slow mount (over 1.5s, including the environment map and first draw) or slow animated frames (median over 48ms), context loss or an import failure all show the SVG map with a one-line note. A software renderer that hides its name is caught only by the mount check, after a stall of about 3s.

## Do's and Don'ts

### Do:
- **Do** set every boundary as a print rule (1.5px print red) or hairline (1px vellum).
- **Do** put field keys in 13px Archivo 600 uppercase print red, with the value beside them in Courier Prime.
- **Do** pair every flow colour and every refusal-red state with words.
- **Do** drive any scan or progress motion from real run state, and turn it off under prefers-reduced-motion.
- **Do** use the drawn tick-box (filled, struck, half) for yes, no and partly.

### Don't:
- **Don't** use rounded corners or shadows on sheet components.
- **Don't** set prose or headings in Courier Prime.
- **Don't** give green, blue or purple a second meaning.
- **Don't** add a second dark surface outside the route map's bank plane.
- **Don't** add an ornament or entrance animation beyond the two stamps; the refusal stamp appears only on a real refusal.
