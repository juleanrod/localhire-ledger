# 05 — Frontend Architecture, UI Engineering DNA & Civic Light Token Specification

**Audience:** Frontend Engineers & Coding Agents  
**Scope:** Reusable UI engineering standards, layout mechanics, native web platform primitives, motion restraint, automated static verification (`sloplint`), and the project's **Light-Only Civic Data Ledger** token palette (`§8`).

---

## 1. Design Token & Surface Architecture

### `FE-TOK-1` — Single-Source CSS Token Routing
- All colors, border strokes, radii, and font stacks **MUST** be defined as CSS custom properties in `:root` and mapped into Tailwind CSS (`@theme inline`), never hardcoded as scattered hex values or ad-hoc Tailwind palette utilities in components.
- Surface elevation **MUST** use 3–4 flat stepped background tokens (`--surface-canvas`, `--surface-1`, `--surface-2`, `--surface-3`) paired with 1px structural border tokens (`--stroke-subtle`, `--stroke-default`, `--stroke-strong`) rather than heavy drop-shadows or glassmorphism blur.

### `FE-TOK-2` — Typography & Numeric Stability
- **Primary Sans:** Tight heading tracking (`-0.02em`) with weight contrast instead of decorative display fonts.
- **Technical Monospace:** Every numeric counter, score, price, timestamp, hash, ID, and table metric **MUST** apply `font-variant-numeric: tabular-nums slashed-zero` so digits align vertically and never cause horizontal layout jitter during live updates.
- **Zero External Font Blocking:** Font stacks **MUST** degrade cleanly to local system sans/mono stacks with zero render-blocking CDN requests.

### `FE-TOK-3` — Crisp Geometry
- Border radii **MUST** stay within `2px–6px` (`rounded-sm`, `rounded`, `rounded-md`).
- Puffy consumer-SaaS radii (`rounded-2xl`, `rounded-3xl`) and multi-hue hero/text gradients (`bg-gradient-to-*`) are prohibited in application chrome.

---

## 2. Information Architecture & Anti-Clutter UX

### `FE-UX-1` — Workflow Cockpits Over CRUD Table Tabs
- Top-level navigation **MUST** reflect the user's chronological workflow (*Triage Queue -> Active Execution Workspace -> Tracking Board / History Ledger*), not raw database tables.
- Secondary configuration, credentials, budgets, and audit logs belong in a secondary sidebar section and a global `⌘K` / `Ctrl+K` Command Palette.

### `FE-UX-2` — Centralized "Universe of Discourse" (`discourse.ts`)
- Maintain one canonical vocabulary module that maps every backend enum (`snake_case`) to approved, human-readable UI labels and surface descriptions.
- Raw database enums or `snake_case` strings **MUST NEVER** render directly in badges, table cells, or dropdowns.

### `FE-UX-3` — Eye Symmetry & Uniform Control Horizons
- Every interactive control (input, select, filter button, telemetry pill) sharing a toolbar row **MUST** lock to a single pixel height horizon:
  - `28px` (`h-7`) for dense filter/telemetry bars
  - `32px` (`h-8`) for standard action toolbars
  - `40px` (`h-10`) for symmetric left/right split-pane headers
- Centered steppers or titles flanked by left/right controls **MUST** use `grid-cols-[1fr_auto_1fr]` so center alignment never shifts as sibling widths change.

### `FE-UX-4` — Content-First Noise Reduction & Progressive Disclosure
- **2-Zone Card Budget:** Repeating list and Kanban cards **MUST** collapse to 2 core typographic rows at rest (identity + title/single-line metadata). Secondary actions (`Move`, `History`, `Reminder`) must sit as quiet, borderless-at-rest micro-controls (`24px`, framed on `:hover` / `:focus-visible`) rather than repeating multi-button footers and full-width dropdown boxes on every card.
- **No Nested Card-in-Card Bloat:** Avoid triple-nested bordered cards. Separate sections inside panels and drawers using 1px structural hairline dividers (`divide-y`) instead of nested boxes.
- **Drawers & Disclosures:** Move deep historical timelines into slide-over `Sheet` drawers and raw JSON/logs into native `<details><summary>` disclosures.

---

## 3. Viewport & Layout Mechanics

### `FE-LAY-1` — Selective `100dvh` Split-Pane Containment
- Desktop split-pane workspaces (e.g., list + detail, code editor + live preview) **MUST** lock the desktop shell to `lg:h-dvh` with `flex-1 min-h-0 overflow-hidden` on split containers so each pane scrolls independently and a long left list never stretches the right preview pane.
- Standard ledger, dashboard, and settings views **MUST** release the viewport lock and use natural document scroll (capping internal Kanban column lists with `max-h-[calc(100dvh-...)] overflow-y-auto`).

### `FE-LAY-2` — Sticky Icon-Collapsible Navigation Rail
- The primary left sidebar **MUST** use `sticky top-0 h-dvh`, collapse smoothly between full width (`~240px`) and icon-only mode (`~56px`) via explicit `transition-[width]` (never `transition-all`), persist state in `localStorage`, and support a single-key shortcut (`[`).

### `FE-LAY-3` — Horizontal Overflow Integrity
- `body` **MUST** declare `overflow-x: clip` (never `100vw` width hacks).
- Every flex or grid child containing variable-length text or code **MUST** set `min-w-0` and explicit `truncate` / `line-clamp-*` so long tokens never push sibling controls off-screen.

---

## 4. Native Web Platform Primitives & Accessibility

### `FE-WEB-1` — Native `<dialog>` Modal System
- Modal dialogs **MUST** wrap the native HTML `<dialog>` element opened via `.showModal()` for browser top-layer promotion, native `::backdrop`, `overscroll-behavior: contain`, light-dismiss on backdrop click, and built-in `Esc` + focus restoration.

### `FE-WEB-2` — Top-Layer Custom `<Select>` (`popover`)
- Raw OS `<select>` popups are banned in application UI because their open menus bypass app theming.
- Custom `<Select>` components **MUST** promote their listbox to the browser top layer (`popover="manual"` / `showPopover()`), calculate viewport-aware coordinates (flipping upward near the bottom viewport edge), and implement full `combobox`/`listbox` ARIA roles plus keyboard navigation (`ArrowUp`/`Down`, `Home`/`End`, `Enter`, `Escape`, and character typeahead).

### `FE-WEB-3` — Container-Query Sticky Data Tables
- Data ledgers **MUST** wrap semantic `<table>` markup (`<caption>`, `<thead>`, `<th scope="col">`, `<th scope="row">`) inside a focusable scroll region (`tabIndex={0}`, `role="region"`, `aria-labelledby`, `container-type: inline-size`) with `position: sticky; inset-block-start: 0` on `<thead>`.

### `FE-WEB-4` — Accessible Controls, Tabs & Landmarks
- Wrap filter toolbars in semantic `<search>` elements and announce asynchronous clipboard/toast outcomes via `role="status" aria-live="polite"`.
- Pair every custom `Switch` and `Checkbox` button with an explicit `id` and `<label htmlFor={id}>`.
- Active tabs **MUST NOT** rely on color alone (WCAG 1.4.1); include a structural indicator such as an underline. Never put `display: flex` directly on `[hidden]` tab panels without `data-[state=inactive]:hidden`.
- Provide `@media (forced-colors: active)` fallback borders (`1px solid ButtonText`) on custom surfaces and controls.

---

## 5. Motion Restraint Policy

### `FE-MOT-1` — Rationed Micro-Interactions
- High-attention motion primitives (cursor spotlight borders, animated CTA borders, number count-ups) **MUST** follow strict quotas:
  - Cursor-spotlight cards: reserved strictly for top-tier / priority items.
  - Animated CTA border: at most **one** primary next-action button per screen.
  - Zero WebGL/canvas shaders or looping background animations behind dense reading, tables, or editors.

### `FE-MOT-2` — Explicit Transitions & Reduced Motion
- `transition-all` and `transition: all` are **strictly banned**. Always name exact properties (`transition-colors`, `transition-opacity`, `transition-transform`, `transition-[width]`).
- Global CSS **MUST** include a `@media (prefers-reduced-motion: reduce)` reset collapsing animation/transition durations, and JS motion components **MUST** honor `useReducedMotion()`.

---

## 6. Automated Anti-AI-Slop Verification (`sloplint`)

Ship a zero-dependency Node static checker (`scripts/sloplint.mjs --strict`) wired into pre-commit and CI alongside `tsc -b && vite build`. No PR merges unless `FAIL=0` and `REFLEX=0`.

### Tier 1: Floor Gates (Hard Build Failure)
| Gate | Automated Check |
|---|---|
| `F01` Token Discipline | Verify `:root` exists in `index.css`; fail on default LLM slop classes (`(bg\|text\|border\|ring)-(indigo\|violet\|purple\|fuchsia)-*`). |
| `F02` WCAG Contrast Math | Parse hex tokens directly from `index.css` and compute relative-luminance contrast ratios: primary text `>= 7.0:1`, secondary & muted text `>= 4.5:1`, primary button foreground-on-accent `>= 4.5:1`. |
| `F03` Gradient Ban | Fail on `bg-gradient-to-*` utility classes in UI chrome. |
| `F04` Explicit Transitions | Fail on any occurrence of `transition-all` or `transition: all`. |
| `F05` Reduced Motion | Verify `@media (prefers-reduced-motion: reduce)` exists in `index.css` and every motion component checks `useReducedMotion()` or `prefers-reduced-motion`. |
| `F06` Focus Visibility | Verify `:focus-visible` defines an instant high-contrast `2px solid` outline. |
| `F07` Overflow Integrity | Verify `overflow-x: clip` is set on `html` or `body`. |
| `F08` Zero Emoji Chrome | Regex-scan `.tsx` files (`[\u{1F300}-\u{1FAFF}]`) and fail on decorative emojis in headings, badges, navigation, or buttons (use geometric SVG icons or LED dots). |
| `F09` Honest Telemetry | Zero hardcoded placeholder KPIs or fake metrics; every displayed number binds to live state or renders an explicit empty state. |
| `F10` Safe Redesign Parity | Before refactoring an existing view, inventory every form input, mutation handler, keyboard shortcut, and ARIA landmark; verify 100% parity post-refactor. |

### Tier 2: Reflex Gates (Strict Mode Failure Unless Explicitly Waived)
| Gate | Automated Check |
|---|---|
| `R01` No Puffy Radii | Fail on `rounded-2xl` and `rounded-3xl` across `.tsx`/`.css` files. |
| `R02` No Nested Card Bloat | Reject triple-nested padded card containers during review; require hairline dividers. |
| `R03` No Marketing Eyebrows | Ban decorative uppercase marketing kickers above app headings unless displaying live operational status. |
| `R04` No Raw `<select>` | Fail on `<select` in any `.tsx` file outside the top-layer `Select` primitive. |

---

## 7. Definition of Done (Per Frontend PR)
1. `node scripts/sloplint.mjs src --strict` exits `0` (`FAIL=0 REFLEX=0 STATUS=CLEAN`).
2. `tsc -b && vite build` exits `0` with strict `noUnusedLocals` / `noUnusedParameters`.
3. Keyboard-only pass verified (`Tab` focus ring visibility, `Esc` closes popovers/dialogs/drawers, arrow keys navigate `<Select>` and tables).
4. Tested at `1440px` desktop (split-pane `100dvh` containment holds under 50+ list items) and `375px` mobile (`0px` horizontal overflow).

---

## 8. Project Color Palette: Light-Only Civic Data Ledger (`:root` Tokens & WCAG Matrix)

The project uses a **Light-Only Civic Data Ledger** palette (paper/stone stepped surfaces with deep navy and teal accents). Every token below was mathematically verified against WCAG 2.1 relative-luminance rules for Gate `F02`:

```css
:root {
  /* Stepped Surfaces (Paper / Stone) */
  --surface-canvas: #F7F6F2;
  --surface-1: #FFFFFF;
  --surface-2: #F0EFEA;
  --surface-3: #E6E4DD;

  /* 1px Structural Borders */
  --stroke-subtle: #E2E0D8;
  --stroke-default: #CBC8BE;
  --stroke-strong: #949187;

  /* Typography Ink */
  --text-primary: #111827;
  --text-secondary: #334155;
  --text-muted: #4B5563;

  /* Civic Brand Accents */
  --accent-navy: #0F3D5E;
  --accent-teal: #0D5C63;
  --accent-on-solid: #FFFFFF;
  --focus-ring: #0F3D5E;

  /* Semantic Telemetry Signals */
  --signal-positive: #0F5F3E;
  --signal-warning: #854D0E;
  --signal-critical: #991B1B;

  /* Crisp Geometry & System Font Stacks */
  --radius-sm: 2px;
  --radius-md: 4px;
  --radius-lg: 6px;
  --font-sans: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
}
```

### Pre-Verified Gate `F02` Contrast Ratios (Across All 4 Stepped Surfaces)

| Foreground Token | Hex | Min Ratio (on `#E6E4DD`) | Max Ratio (on `#FFFFFF`) | Gate `F02` Requirement |
|---|---|---|---|---|
| `--text-primary` | `#111827` | `13.94:1` | `17.74:1` | `>= 7.0:1` (PASS) |
| `--text-secondary` | `#334155` | `8.14:1` | `10.35:1` | `>= 4.5:1` (PASS) |
| `--text-muted` | `#4B5563` | `5.94:1` | `7.56:1` | `>= 4.5:1` (PASS) |
| `--accent-navy` | `#0F3D5E` | `8.92:1` | `11.35:1` | `>= 4.5:1` (PASS) |
| `--accent-teal` | `#0D5C63` | `6.05:1` | `7.70:1` | `>= 4.5:1` (PASS) |
| `--signal-positive` | `#0F5F3E` | `6.05:1` | `7.70:1` | `>= 4.5:1` (PASS) |
| `--signal-warning` | `#854D0E` | `5.38:1` | `6.85:1` | `>= 4.5:1` (PASS) |
| `--signal-critical` | `#991B1B` | `6.53:1` | `8.31:1` | `>= 4.5:1` (PASS) |
| `--accent-on-solid` on `--accent-navy` | `#FFFFFF` / `#0F3D5E` | `11.35:1` | `11.35:1` | `>= 4.5:1` (PASS) |
| `--accent-on-solid` on `--accent-teal` | `#FFFFFF` / `#0D5C63` | `7.70:1` | `7.70:1` | `>= 4.5:1` (PASS) |
