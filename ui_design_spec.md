# CashPulse UI Design Specification — Phase 14

> **Status:** Design only. No code changes until engineer approves this document.
> **Author:** Claude Code (Phase 14)
> **Date:** 2026-04-02

---

## 1. Design Audit of the Current UI

### What Exists Today

The current UI was built incrementally across Phases 1–13 as functional scaffolding. It works correctly but looks like a prototype. Below is a page-by-page diagnosis.

---

### 1.1 Global / Shell Issues

**Background is blue-tinted, not true dark.**
The root background is `#1a1a2e` — a deep indigo-navy — and the sidebar is `#16213e`. Both are blue-shifted, which gives the entire app a dated "gaming dashboard" quality rather than a premium finance tool feel. Modern dark-mode finance apps (Mercury, Copilot) use neutral near-black backgrounds (`#0d0f12` range) so the accent colors pop rather than blend into the chrome.

**Cards have almost no contrast against the page.**
Cards use `#1e2a4a` on a `#1a1a2e` page background. The difference in perceived lightness is minimal — approximately 5–6% — so cards do not visually "lift" off the surface. Users cannot scan which region is an actionable card vs. ambient background.

**No elevation system.**
The CSS defines zero box-shadow values. Everything is flat: cards, modals, dropdowns, the sidebar. A shadow hierarchy (page → card → raised card → modal) is a fundamental signal of depth and interactability that the app currently lacks entirely.

**Border radius is dated.**
Cards use `8px` radius, buttons and inputs use `4px`. This gives everything a slightly boxy, utilitarian feel. Cards in modern finance apps use `12–16px` radius; inputs `8px`; badges `6px` (pill-style).

**Typography has no display scale.**
The largest defined type (`font-size-xxl`) is `2rem`, used only for `page-title` headings like "Dashboard." Balance numbers — the most important data in a finance app — are displayed at the same size as body text inside `.dash-summary-value`. A hero balance like `$14,230.55` should be visually dominant. There is currently no typographic distinction between "important financial number" and "supporting label."

**Navigation sidebar is nearly invisible against the page.**
At 240px wide, the sidebar background (`#16213e`) is 4 luminance points away from the page background (`#1a1a2e`). The separator border (`#2a3050`) adds the only visual signal. There is no depth or personality to the sidebar — no gradient, no micro-texture, nothing that says "this is navigation, that is content."

**No transition between pages.**
Clicking a nav item causes an instant hard-cut between pages. There are no entrance animations. Combined with the flat colors, the app feels static and unresponsive.

---

### 1.2 Dashboard Page

**"Dashboard" H1 wastes prime real estate.**
The page opens with a large `h1` that says "Dashboard" in bold — a label that tells the user nothing they do not already know since they just clicked "Dashboard." Modern dashboards eliminate the page-title header and instead use the freed space for a financial hero panel.

**Summary cards are uniform — no visual hierarchy.**
All three summary cards (Checking, CC Debt, Net Position) have identical styling. The net position is the most important number on the screen but receives no visual emphasis. It uses the same card size, background, and font size as the other two.

**Color-coded amounts are correct but weak.**
`.dash-amount-positive` (green) and `.dash-amount-negative` (red) are applied correctly, but the green is `#2ecc71` — saturated and slightly garish against the dark navy background. The red is `#e74c3c` — a classic "Bootstrap red" that reads aggressive rather than informational.

**Upcoming events cards are underdesigned.**
The "Next Income" and "Next Payment" cards are functional but plain: a `+` or `−` character as the "icon," a small title, and the amount. There is no visual distinction between these cards beyond color class names. They do not convey urgency, timing, or the relative proximity of the event.

**Recent transaction list has no merchant icon or color indicator.**
Each transaction row shows only text: merchant name, category, amount, date. There is no color-coded category dot, no type indicator, nothing that allows the eye to scan quickly without reading every word.

**Two-column layout works but feels cramped.**
The 70/30 main/side column split is appropriate. However, both columns share the same `#1a1a2e` background with borderless cards that visually blend together. The content areas are not distinct enough.

---

### 1.3 Spending Dashboard Page

**Chart area uses UI accent blue as the first chart color.**
`CHART_COLORS[0]` is `#4e8cff` — the same blue used for active nav items, primary buttons, and links. This means the first pie slice or bar segment is visually confused with UI chrome elements. The chart color palette should be completely separate from the UI accent palette.

**Both donut charts are the same size, placed identically.**
The category breakdown and merchant breakdown donut charts are rendered at the same scale side by side. Neither is given prominence. In apps like Copilot Money, the primary spending breakdown is given prominent positioning with the secondary chart as a subordinate view.

**Filter controls are functional but not polished.**
The filter row (date range, account selector) uses plain `input` and `select` elements with minimal styling — the native OS appearance leaks through. There are no custom-styled dropdowns, no calendar popup for date input, no filter chip pattern to show active filters at a glance.

**Transaction table lacks visual rhythm.**
The table has alternating row shading (added in Phase 9), which is good. But there are no column separators or clear field-type formatting: dates use one format, amounts another, and the edit affordance (clicking merchant/category inline) has no hover state that telegraphs clickability before the user discovers it.

**No indication of what "drill-down" means.**
When the user clicks a pie slice, the table filters. But there is no visual connection between the chart interaction and the table update — no highlight, no label, no clear call-to-action explaining that chart segments are clickable.

---

### 1.4 Projection Calendar Page

**Calendar cells are uniform and hard to read.**
All calendar date cells have the same size, padding, and background. The current day is not visually distinct enough. Past dates look the same as future dates except for small dots. The dots (green/red income/expense markers) are single 6px circles — too small to scan at a glance.

**Warning styling is text-only.**
Dates with red-flag projections show a red dot. But there is no visual treatment on the cell itself — no colored border, no background tint — to make dangerous dates immediately obvious without reading the dots closely.

**The "Calendar / Manage Entries" tab bar is plain text tabs.**
The tab switcher between calendar and entry management has no visual weight. On the Manage Entries tab, the entry list is a raw list of form-like rows with no type-coloring, no visual grouping of income vs. expense entries, no empty state illustration.

**Suggestions panel is an afterthought.**
The suggestions panel for auto-detected patterns is a plain card with a list of text items and "+ Add" buttons. There is no explanation of what a "suggestion" is, no visual cue that differentiates it from the manual entry list, and no visual priority between confirmed entries and suggested ones.

**The detail panel (date click) has no animation.**
Clicking a date shows the projection detail panel as an instant appear. For a panel that shows complex financial ledger data, an entrance animation (slide from right, or fade-in) would give the user a cognitive cue that a new context has opened.

---

### 1.5 Accounts Page

**Account rows are functional but generic.**
Each account is a rectangle with a left-side colored indicator dot and text on the right. There is no institution branding (colors, initials), no visual distinction between checking and credit accounts beyond a label, and the balance amount is right-aligned with the same font size as the account name.

**The "Link Account" button is not a prominent CTA.**
On an empty-state accounts page, the entire purpose of the screen is to get the user to click "Link Account." The current empty state renders a text message followed by a standard `.btn-primary` button — correct but not compelling. The button should feel inviting.

**Edit-in-place for account names is hidden.**
The rename functionality (click a pencil icon to edit the account display name) is present but visually buried. The pencil icon appears as a small text character with no hover state or tooltip.

---

### 1.6 Settings Page

**Settings sections use border-bottom-only dividers.**
Each `.settings-section-title` has only a bottom border as the section separator. There is no card grouping, no background separation between sections. All settings items run together visually into one long scroll of labels and inputs.

**Form inputs are not visually distinct from read-only text.**
The settings inputs (auto-lock timeout, projection threshold) use the same styling as every other input in the app. When a setting is saved, the feedback is a text message via `.save-message` — which fades in/out with no entrance animation and is easy to miss.

**Pattern list in settings is a dense raw table.**
The recurring patterns list (detected income/expense patterns) is rendered as a plain data table with small text, no type-coloring, and inline edit/delete buttons. For non-technical users, the pattern names (raw cleaned bank strings) can still be confusing without any visual context for what kind of pattern each is.

---

## 2. Design System Definition

### 2.1 Color Palette

The new palette moves away from blue-tinted dark backgrounds to a neutral near-black with distinct surface layers. Accent colors are slightly desaturated to reduce eye strain in dark mode without losing vibrancy.

```
/* === BACKGROUNDS (neutral, no blue tint) === */
--color-bg-base:        #0d0e12;   /* Page background — almost black */
--color-bg-surface:     #13141a;   /* Primary content surface */
--color-bg-card:        #1a1b23;   /* Card background — clear lift above surface */
--color-bg-card-raised: #22232d;   /* Hover, nested cards, secondary cards */
--color-bg-input:       #1e1f28;   /* Form inputs */
--color-bg-hover:       #252630;   /* Hover state on interactive rows */
--color-bg-selected:    #1c2640;   /* Selected row, active item (blue-tinted accent) */

/* === BORDERS === */
--color-border:         #25263100; /* Primary border — subtle neutral */
--color-border-muted:   #1e1f27;   /* Very subtle — inner card dividers */
--color-border-strong:  #35364a;   /* Emphasized — active state outlines */
--color-border-focus:   #4f8ef7;   /* Input focus ring */

/* === TEXT === */
--color-text-primary:   #f0f0f4;   /* Body text — near white, no blue cast */
--color-text-secondary: #8e8ea8;   /* Subtext, labels */
--color-text-muted:     #525268;   /* Placeholders, disabled, metadata */
--color-text-inverse:   #0d0e12;   /* Text on bright backgrounds (button labels) */

/* === ACCENT — BLUE (primary action, navigation, info) === */
--color-accent-blue:        #4f8ef7;   /* Primary buttons, links, active nav */
--color-accent-blue-dim:    #1e3870;   /* Blue background tint (selected states) */
--color-accent-blue-muted:  #2a4a99;   /* Blue border on selected cards */

/* === ACCENT — GREEN (income, positive balance, success) === */
--color-accent-green:       #22c55e;   /* Income amounts, positive values */
--color-accent-green-dim:   #0f3320;   /* Green background tint */
--color-accent-green-muted: #15803d;   /* Green border */

/* === ACCENT — RED (expenses, danger, overdraft) === */
--color-accent-red:         #ef4444;   /* Expense amounts, danger warnings */
--color-accent-red-dim:     #3a0f0f;   /* Red background tint */
--color-accent-red-muted:   #991b1b;   /* Red border */

/* === ACCENT — AMBER (warnings, near-threshold) === */
--color-accent-amber:       #f59e0b;   /* Yellow-flag warnings */
--color-accent-amber-dim:   #362808;   /* Amber background tint */
--color-accent-amber-muted: #92400e;   /* Amber border */

/* === ACCENT — PURPLE (projections, future-looking) === */
--color-accent-purple:      #a78bfa;   /* Projection calendar accents */
--color-accent-purple-dim:  #2d1f5e;   /* Purple background tint */

/* === SEMANTIC ALIASES (use these in components, not raw hex) === */
--color-income:    var(--color-accent-green);
--color-expense:   var(--color-accent-red);
--color-warning:   var(--color-accent-amber);
--color-danger:    var(--color-accent-red);
--color-info:      var(--color-accent-blue);
--color-projected: var(--color-accent-purple);
```

**Design rationale:**
- No blue tint on page/surface backgrounds. The blue belongs exclusively to accents.
- Three-layer background depth: `bg-base` → `bg-surface` → `bg-card` → `bg-card-raised`. Each step is ~5–7% lighter.
- Semantic aliases decouple meaning from literal values. "Income" is always green regardless of shade.

---

### 2.2 Sidebar Accent

The sidebar gets a subtle gradient to differentiate it from the flat content area, drawing inspiration from Arc's signature sidebar treatment.

```
/* Sidebar gradient — darker at top, slightly blue-shifted toward bottom */
background: linear-gradient(180deg, #0f1018 0%, #121420 60%, #141626 100%);
```

Active nav items use the blue accent background `rgba(79, 142, 247, 0.12)` with a 2px left accent bar in `--color-accent-blue`.

---

### 2.3 Typography Scale

```css
/* Display — hero balance numbers, net position */
--font-size-display:    2.75rem;   /* 44px */
--font-weight-display:  700;
--font-variant-display: tabular-nums;   /* Numbers align in columns */

/* Headline 1 — page section headers */
--font-size-h1:        1.5rem;    /* 24px */
--font-weight-h1:      600;

/* Headline 2 — card titles, section titles */
--font-size-h2:        1.0625rem; /* 17px */
--font-weight-h2:      600;

/* Headline 3 — subsection titles, group headers */
--font-size-h3:        0.875rem;  /* 14px */
--font-weight-h3:      600;
--text-transform-h3:   uppercase;
--letter-spacing-h3:   0.06em;

/* Body — default paragraph and list text */
--font-size-body:      0.875rem;  /* 14px */
--font-weight-body:    400;

/* Label — form labels, small captions */
--font-size-label:     0.75rem;   /* 12px */
--font-weight-label:   500;

/* Mono / Amount — financial amounts in tables */
--font-size-amount:    0.875rem;  /* 14px */
--font-weight-amount:  600;
--font-variant-amount: tabular-nums;

/* Badge / Tag text */
--font-size-badge:     0.6875rem; /* 11px */
--font-weight-badge:   600;
--text-transform-badge: uppercase;
--letter-spacing-badge: 0.04em;
```

**Font family (unchanged):** System font stack. The system stack already renders as San Francisco on macOS and Segoe UI on Windows — both are excellent choices. No external font loading is needed.

---

### 2.4 Spacing Scale

All spacing uses a base-4 grid. Named tokens map to multiples of 4px.

```css
--space-1:   4px;
--space-2:   8px;
--space-3:   12px;
--space-4:   16px;
--space-5:   20px;
--space-6:   24px;
--space-8:   32px;
--space-10:  40px;
--space-12:  48px;
--space-16:  64px;
```

**Usage guidelines:**
- Between badge/label and its container content: `--space-1` or `--space-2`
- Between a card's content items: `--space-2` or `--space-3`
- Card padding: `--space-6` (24px) on all sides
- Page-level padding: `--space-8` (32px)
- Gap between sibling cards in a grid: `--space-4` (16px)
- Section margin (between major sections): `--space-8` to `--space-10`

---

### 2.5 Border Radius

```css
--radius-sm:     6px;    /* Badges, tags, chips, small buttons */
--radius-md:     10px;   /* Inputs, secondary buttons */
--radius-lg:     14px;   /* Cards, primary action containers */
--radius-xl:     20px;   /* Modals, overlays, large panels */
--radius-pill:   9999px; /* Fully rounded pills */
--radius-icon:   10px;   /* Icon containers, avatar placeholders */
```

---

### 2.6 Shadow / Elevation System

Four levels. All shadows use `rgba(0,0,0,…)` without color tinting.

```css
/* Level 0 — No elevation. Flat surfaces, inline elements. */
--shadow-0: none;

/* Level 1 — Cards at rest. Slight lift from background. */
--shadow-1: 0 1px 2px rgba(0,0,0,0.40),
            0 1px 4px rgba(0,0,0,0.25);

/* Level 2 — Cards on hover, dropdowns, tooltips. */
--shadow-2: 0 4px 12px rgba(0,0,0,0.45),
            0 2px 4px  rgba(0,0,0,0.30);

/* Level 3 — Modals, overlays, the entry form panel. */
--shadow-3: 0 16px 48px rgba(0,0,0,0.55),
            0  4px 16px rgba(0,0,0,0.35);

/* Sidebar right edge */
--shadow-sidebar: 2px 0 8px rgba(0,0,0,0.35);
```

---

### 2.7 Transitions and Animation Specs

```css
/* Instant micro-interactions: active state changes */
--transition-instant:  80ms ease;

/* Fast: hover effects, button states */
--transition-fast:    120ms ease;

/* Default: card shadow changes, color transitions, nav item states */
--transition-default: 180ms ease;

/* Medium: panel slides, overlay fade-ins */
--transition-medium:  250ms ease;

/* Slow: page-level fade-ins, skeleton-to-content swaps */
--transition-slow:    350ms ease;
```

**What animates and how:**

| Interaction | Animation | Duration | Easing |
|---|---|---|---|
| Nav item hover | Background color fade | 120ms | ease |
| Card hover | `box-shadow` step up to level 2 | 180ms | ease |
| Button hover | Background lighten + translate-y: -1px | 120ms | ease |
| Page entrance | Fade in from opacity 0 + translateY 8px | 250ms | ease-out |
| Detail panel open (calendar) | Slide in from right 24px + fade | 200ms | ease-out |
| Entry form overlay | Scale from 0.96 + fade | 200ms | ease-out |
| Balance count-up | JavaScript counter, 600ms total | — | ease-out cubic |
| Skeleton pulse | Gradient shimmer | 1.6s infinite | linear |
| Toast notification | Slide in from bottom-right, auto-dismiss | 200ms in / 180ms out | ease |
| Chart bars entry | Height grow from 0 | 400ms | ease-out |
| Pie/donut entry | Arc draw from 0 | 500ms | ease-out |
| Modal backdrop | Opacity 0→0.6 | 200ms | ease |
| Modal panel | Scale 0.95→1.0 + fade | 200ms | ease-out |

---

### 2.8 Chart Color Palette

The chart palette is entirely separate from the UI accent system to avoid confusion between data visualization and interactive chrome.

```js
const CHART_COLORS = [
    '#6366f1',  // Indigo
    '#22c55e',  // Green
    '#f59e0b',  // Amber
    '#ec4899',  // Pink
    '#06b6d4',  // Cyan
    '#a78bfa',  // Purple
    '#fb923c',  // Orange
    '#14b8a6',  // Teal
    '#f43f5e',  // Rose
    '#84cc16',  // Lime
    '#3b82f6',  // Blue
    '#e879f9',  // Fuchsia
];
```

These 12 colors are perceptually distinct, all work on dark backgrounds, and none overlap with the four semantic accent colors (blue, green, red, amber) to avoid signal confusion.

---

## 3. Component Inventory

### 3.1 BalanceCard

**Purpose:** Displays a single financial metric with a label and hero number.

**Visual description:** Bordered card with `--radius-lg`. A 3px top-edge accent bar in the semantic color (green for assets, red for debt, blue for net position). Label in `--font-size-h3 / uppercase / muted` text. Value in `--font-size-display / bold / tabular-nums`. Optional delta indicator (small arrow + percentage change vs. last month).

**States:**
- Default: `--shadow-1`, `--color-bg-card` background
- Positive value: top accent bar in `--color-income`
- Negative value: top accent bar in `--color-expense`
- Loading: skeleton replacing label and value

**Used on:** Dashboard hero row.

---

### 3.2 AccountCard

**Purpose:** Displays one linked bank account with its balance and actions.

**Visual description:** Card with `--radius-lg`. Left side: a `36×36` icon container (`--radius-icon`) with institution initials and a color derived from the institution name hash (deterministic, pleasant colors). Right side: account display name in body weight, type badge (pill-shaped, "Checking" in blue, "Credit" in amber), and balance in `--font-size-h2 / tabular-nums`. Balance is green for checking, red for credit. Bottom row: last sync timestamp in muted text, and action buttons (Sync, Rename, Unlink).

**States:**
- Default: `--shadow-1`, standard background
- Hover: `--shadow-2`, background steps to `--color-bg-card-raised`
- Syncing: balance area replaced by a thin progress bar

**Used on:** Accounts page (grid layout), Dashboard sidebar column.

---

### 3.3 TransactionRow

**Purpose:** One row in any transaction list.

**Visual description:** Full-width row. Left column: a `28×28` category color dot (circle, color from chart palette based on category). Center column: merchant name in body weight + category text in `--font-size-label / muted`. Right column: amount in `--color-income` or `--color-expense`, right-aligned in tabular-nums; date in muted text below. Alternating row background every other row (`--color-bg-card` vs. `--color-bg-hover`).

**States:**
- Default: standard alternating rows
- Hover: row background steps up, edit cursor appears on merchant/category
- Inline editing: merchant or category text becomes an input field in place
- Credit (income): amount in `--color-income`
- Debit (expense): amount in `--color-expense`

**Used on:** Dashboard recent transactions, Spending Dashboard transaction table.

---

### 3.4 TypeBadge (tag/chip)

**Purpose:** Small label indicating a category, account type, or status.

**Visual description:** Pill-shaped (`--radius-pill`) with colored background tint and matching text color. Uppercase text at `--font-size-badge`. Variants: income (green tint), expense (red tint), cc-payment (amber tint), projected (purple tint), actual (blue tint), checking (blue), credit (amber), warning (amber).

**States:** Default only. Not interactive.

**Used on:** Transaction rows, ledger items, account cards, projection detail panel.

---

### 3.5 ButtonPrimary

**Visual description:** `--radius-md`, `--color-accent-blue` background, white text, `--font-size-body / weight 600`, horizontal padding 20px, height 36px. Icon optional (left-aligned).

**States:**
- Default: `background: --color-accent-blue`
- Hover: background lightens 10%, `translateY(-1px)`
- Active: `translateY(0px)`, background darkens slightly
- Disabled: 40% opacity, no cursor
- Loading: text hidden, spinner centered

---

### 3.6 ButtonSecondary

**Visual description:** Same dimensions as primary. Transparent background, `1px solid --color-border-strong`, text in `--color-text-primary`.

**States:** Same as primary but inverse colors on hover (background fills with `--color-bg-card-raised`).

---

### 3.7 ButtonDanger

**Visual description:** `--color-accent-red` background or red-outlined ghost variant. Used for unlink/delete actions only.

**Pattern:** Always paired with a confirmation step. Danger buttons should not trigger irreversible actions immediately on first click.

---

### 3.8 ButtonGhost

**Visual description:** No background, no border. Appears as colored text. Used for inline secondary actions (cancel, dismiss, less important links). Hover reveals a subtle background.

---

### 3.9 FormInput

**Visual description:** `--radius-md`, `--color-bg-input` background, `1px solid --color-border` border, `--color-text-primary` text, `14px` font size. Height 36px. Placeholder in `--color-text-muted`.

**States:**
- Default: as described
- Focus: border color transitions to `--color-border-focus`, no outline
- Error: border turns `--color-accent-red`, error message appears below in red text
- Disabled: 50% opacity

---

### 3.10 FormSelect

Identical appearance to FormInput. Custom arrow indicator (SVG chevron in `--color-text-muted`) replaces OS-native arrow.

---

### 3.11 CalendarCell

**Purpose:** One day cell in the projection calendar grid.

**Visual description:** Square cell (equal width/height based on grid). Date number in top-left, small and muted for past dates / normal weight for future dates. Event indicator row at the bottom: colored dots (8px circles, spaced 3px apart). Income dot: `--color-income`. Expense dot: `--color-expense`. Today: date number has a filled circle background in `--color-accent-blue`.

**States:**
- Past: muted text, no interaction, reduced opacity
- Today: blue filled dot behind number
- Future (no events): standard weight
- Future (with income): green dot(s) at bottom
- Future (with expense): red/amber dot(s) at bottom
- Warning (red flag): cell gets a 2px red border and a subtle red background tint `rgba(239,68,68,0.06)`
- Warning (yellow flag): 2px amber border and amber background tint
- Selected (clicked): blue border, elevated background
- Hover: `--color-bg-card-raised` background

---

### 3.12 ProjectionDetailPanel

**Purpose:** Slides in when a calendar date is clicked. Shows per-account balances and ledger.

**Visual description:** Panel slides in from the right side of the calendar grid (or opens as a bottom sheet at narrower widths). Background `--color-bg-surface`, shadow level 3. Top section: date heading + per-account balance cards (compact BalanceCard). Below: full-width ledger table (date, description, source badge, amount, running balance). Each ledger row clickable if it's a manual entry (shows pencil icon on hover).

**States:**
- Loading: skeleton rows replacing ledger
- Empty: illustration + "No events on this date" message
- Open: slide-in animation from right

---

### 3.13 ManualEntryRow

**Purpose:** One row in the manual entries management list.

**Visual description:** Card-style row with a 4px left border colored by type (green = income, red = expense, amber = CC payment). Icon container on left. Description + frequency detail in center. Amount on the right. Status toggle (active/paused) as a small pill toggle. Edit/delete action buttons appear on hover.

**States:**
- Active: full opacity, left border colored
- Paused: 50% opacity, left border muted gray
- Hover: background steps up, action buttons appear

---

### 3.14 SuggestionCard

**Purpose:** Auto-detected entry suggestion the user can add with one click.

**Visual description:** Card with a dashed border (signals "not yet confirmed"). Icon showing detection source (lightning bolt for "auto-detected"). Description, amount, frequency. "Add as Entry" primary button + "Dismiss" ghost button.

**States:**
- Default: dashed border, slightly muted background
- Hover: border becomes solid, shadow level 1
- Adding: button shows spinner, then transitions to "Added" state

---

### 3.15 AlertBanner

**Purpose:** Inline warning or error message within page content.

**Visual description:** Full-width bar with a colored left border (4px) and background tint. Icon (warning triangle for amber, X circle for red, check for green, info circle for blue). Title in `--font-size-body / weight 600` + optional body text. Optional dismiss button on right.

**States:** Variants: danger (red), warning (amber), success (green), info (blue).

---

### 3.16 ToastNotification

**Purpose:** Ephemeral feedback after an action (save, sync, error).

**Visual description:** Small card in bottom-right corner. `--radius-lg`, shadow level 2. Icon + message. Auto-dismisses after 3 seconds. Manual dismiss X button. Animates in from bottom-right (slide + fade), animates out (fade).

**Variants:** success, error, info.

---

### 3.17 SkeletonLoader

**Purpose:** Placeholder content during data loading.

**Visual description:** Gray rectangle (`--color-bg-card-raised`) with a shimmer animation (gradient moving left-to-right at 1.6s). Shapes match the content being loaded: short rectangles for labels, taller for balance numbers, full-width for table rows. Rounded with `--radius-sm`.

---

### 3.18 EmptyState

**Purpose:** Shown when a list or section has no data.

**Visual description:** Centered in its container. Icon (SVG illustration, 64px, muted). Heading in `--font-size-h2 / --color-text-secondary`. Subtext in `--font-size-body / --color-text-muted`. Optional primary CTA button below.

**Used on:** Dashboard (no accounts linked), Accounts (empty), Spending (no transactions), Projection (no entries), Settings (no overrides).

---

### 3.19 StatusBar (sync bar)

**Purpose:** Persistent narrow bar at top of main content showing last sync status and in-progress sync.

**Visual description:** 32px tall bar in `--color-bg-card` background, borderless except for a bottom border. Left: "Last synced: Mon, Mar 30 at 2:14 PM" in muted label text. Right: "Sync Now" ghost button. During sync: animated spinner replaces the Sync button, text shows "Syncing…".

---

### 3.20 TabBar

**Purpose:** Switches between sibling views within a page (e.g., Calendar / Manage Entries).

**Visual description:** Horizontal tab row. Active tab: white text, `2px solid --color-accent-blue` underline. Inactive tab: muted text. Background: none (tabs float on the page). Hover: text color steps to primary.

---

## 4. Page-by-Page Layout Specifications

### 4.1 Dashboard Page

**Overall layout:** Two zones — a top hero band and a lower two-column grid.

```
┌────────────────────────────────────────────────────────────┐
│  [Balance Card: Checking] [Balance Card: CC Debt] [Balance Card: Net Position]  │
├────────────────────────────────────────────────────────────┤
│  [Next Income card]  [Next Payment card]  [Alert Banner row]               │
├─────────────────────────────┬──────────────────────────────┤
│                             │  Checking & Savings          │
│  Recent Transactions        │  [AccountCard x N]           │
│  (last 10 rows)             ├──────────────────────────────┤
│                             │  Credit Cards                │
│                             │  [AccountCard x N]           │
└─────────────────────────────┴──────────────────────────────┘
```

**Hero row details:**
- Three `BalanceCard` components in equal-width flex row with `--space-4` gap
- Checking & Savings: top border `--color-income`, value in green
- CC Debt: top border `--color-expense`, value in red
- Net Position: top border changes dynamically (green if ≥ 0, red if < 0)
- Balance values animate from 0 to their final value (600ms count-up) on page load

**Next Income / Next Payment cards:**
- Two cards in a flex row, each ~50% width
- Contain: icon (arrow up/down), title, amount (large, color-coded), description, relative date ("in 3 days")
- These cards have a subtle left border in their semantic color
- If no upcoming event: show `EmptyState` mini-version with hint text

**Alert banners (30-day alerts):**
- If any red/amber warnings exist, show them as `AlertBanner` components below the upcoming cards
- Red flag: "BOA Checking drops to -$320 on Apr 12" with a danger banner
- Yellow flag: "Chase Checking drops to $180 on Apr 19" with a warning banner
- If no warnings: this section is hidden entirely (do not show "no alerts" placeholder)

**Recent Transactions:**
- Section header: `h3` uppercase label + "View all →" ghost link to Spending Dashboard
- 10 `TransactionRow` components
- Alternating row backgrounds

**Account sidebar cards:**
- Compact `AccountCard` variant (no sync/unlink buttons, just name + type + balance)
- Grouped: checking/savings above, credit cards below

---

### 4.2 Spending Dashboard Page

```
┌─────────────────────────────────────────────────────────────┐
│  [Date Range Picker]  [Account Filter]  [Category Filter]  [Reset] │
├───────────────────────┬─────────────────────────────────────┤
│   Category Donut      │   Merchant Donut                    │
│   (larger, center)    │   (same size)                       │
├───────────────────────┴─────────────────────────────────────┤
│   Monthly Trend Bar Chart (full width)                      │
├─────────────────────────────────────────────────────────────┤
│   [Active Drill Filter chip: "×  Food & Dining"]            │
│   Transaction Table                                         │
│   Date | Merchant | Category | Amount | Account             │
└─────────────────────────────────────────────────────────────┘
```

**Filter bar:**
- Four controls in a horizontal row: date range (two inputs with calendar icon), account dropdown, category dropdown, "Reset Filters" ghost button
- When a filter is active (non-default), a colored chip appears below the filter bar showing what's filtered with an × to clear it

**Chart section:**
- Two equal-column donut charts in a flex row
- Each chart: centered label inside the donut showing total spend, legend to the right with color dot + category name + amount + percentage
- Chart segments are interactive: hover highlights the segment, tooltip shows amount + %
- Click a segment → the transaction table filters and a drill-filter chip appears above the table

**Monthly bar chart:**
- Full-width `BarChart` from Recharts with `ResponsiveContainer`
- Each bar is a single solid color (`--color-accent-blue`) for consistency — this chart is about trend, not category breakdown
- X axis: abbreviated month labels ("Jan", "Feb", etc.)
- Y axis: dollar amounts, formatted as "$1,200" not "1200"
- Clicking a bar filters the transaction table to that month

**Transaction table:**
- Header row with sortable column titles (click to sort, arrow indicator)
- Columns: Date | Merchant | Category | Amount | Account
- Alternating row background: every even row uses `--color-bg-card`, odd rows use `--color-bg-surface`
- Amount column: right-aligned, `--font-variant-amount`, color-coded green/red
- Merchant and Category cells: hover reveals edit affordance (pencil icon + cursor change)
- Inline editing: clicking opens a text input or dropdown in-place with save/cancel on Enter/Escape

---

### 4.3 Projection Calendar Page

**Tab layout:** A `TabBar` at the top switches between "Calendar" and "Manage Entries."

#### Calendar Tab

```
┌─────────────────────────────────────────────────────────────┐
│  ← March 2026          [Calendar tab] [Manage Entries tab]  →  │
├─────────────────────────────────────────────────────────────┤
│  Sun  Mon  Tue  Wed  Thu  Fri  Sat                          │
│  [  ] [  ] [  ] [  ] [  ] [03] [04]                        │
│  [05] [06] [07] [08] [09] [10] [11]                         │
│  ...                                                        │
├─────────────────────────────────────────────────────────────┤
│  [Legend: • income  • expense  □ warning]                   │
└─────────────────────────────────────────────────────────────┘
```

When a date is clicked, the `ProjectionDetailPanel` slides in from the right (or expands below on narrower widths):

```
┌──────────────────────┐  ┌──────────────────────────────────┐
│                      │  │  April 15, 2026                  │
│   Calendar grid      │  │                                  │
│   (shrinks to 60%)   │  │  BOA Checking  $3,420            │
│                      │  │  Chase Checking  $1,180          │
│                      │  │                                  │
│                      │  │  ─────── Ledger ──────────────   │
│                      │  │  Apr 5  Paycheck  +$2,200  ●    │
│                      │  │  Apr 10 Chase CC  -$840    ●    │
│                      │  │  Apr 15 Bilt CC   -$320    ●    │
└──────────────────────┘  └──────────────────────────────────┘
```

**Calendar cell details:**
- 7-column CSS grid, cells have `aspect-ratio: 1` or fixed `min-height: 64px`
- Date number in top-left (body size, secondary color for past, primary for future)
- Today: date number wrapped in a small filled circle (`--color-accent-blue`)
- Event dots: 8px circles anchored to the bottom-center of the cell, 4px gap between dots
- Warning border: `2px solid` in red or amber, inset
- Hover (future dates only): background steps to `--color-bg-hover`, cursor pointer

**Projection detail panel:**
- Account balance mini-cards at top (compact, 2-column if multiple accounts)
- Ledger table: Date | Description | Source badge | Amount | Running Balance
- Source badge uses `TypeBadge`: "Manual · Actual" (blue), "Auto-detected · Projected" (purple)
- Manual entry rows show pencil icon on hover; clicking opens the edit form overlay
- "Close" button in top-right of panel

#### Manage Entries Tab

```
┌─────────────────────────────────────────────┬─────────────────────┐
│  Active Entries                             │  Suggestions        │
│                                             │                     │
│  [ManualEntryRow: Paycheck, income]         │  [SuggestionCard]   │
│  [ManualEntryRow: Chase CC, cc-payment]     │  [SuggestionCard]   │
│  [ManualEntryRow: Rent, expense]            │                     │
│                                             │                     │
│  + Add Entry                                │                     │
└─────────────────────────────────────────────┴─────────────────────┘
```

- Left column (65%): entry list grouped by type (Income, Expenses, CC Payments). Each group has a section header.
- Right column (35%): suggestions panel with `SuggestionCard` items
- "+ Add Entry" is a `ButtonPrimary` that opens the entry form overlay
- Entry form overlay: centered modal over the full page, `--radius-xl`, shadow level 3, backdrop at 60% opacity. Fields: Type (segmented control: Income / Expense / CC Payment), Description, Amount, Frequency (monthly/bi-weekly/weekly/once), Day of month / Day of week, Account selector, optional linked CC.

---

### 4.4 Accounts Page

```
┌─────────────────────────────────────────────────────────────┐
│  Accounts   [Link New Account]                              │
├─────────────────────────────────────────────────────────────┤
│  [AccountCard]   [AccountCard]                              │
│  [AccountCard]   [AccountCard]                              │
├─────────────────────────────────────────────────────────────┤
│  Status bar: Last synced 2 min ago  [Sync All]             │
└─────────────────────────────────────────────────────────────┘
```

**AccountCard full variant (used on Accounts page):**
- `--radius-lg` card with `--shadow-1`
- Top row: institution icon container + display name + type badge
- Middle: large balance in display font size (`--font-size-h1`), color-coded
- Statement balance (for credit): smaller muted text below balance — "Statement: $840" with a purple badge "Due Apr 15"
- Bottom row: last sync time + three action buttons (Sync, Rename, Unlink)
- Rename: in-place text editing of display name

**Empty state:**
- Large `EmptyState` component with bank icon, "Link your first account to get started," and a prominent `ButtonPrimary` "Link Account"

---

### 4.5 Settings Page

```
┌─────────────────────────────────────────────────────────────┐
│  Settings                                                   │
├─────────────────────────────────────────────────────────────┤
│  ┌───────────────────────────────────────────────────────┐  │
│  │  ⚙ General                                           │  │
│  │  Auto-lock timeout    [input: 5 min]                 │  │
│  │  Projection threshold [input: $500]                  │  │
│  └───────────────────────────────────────────────────────┘  │
│  ┌───────────────────────────────────────────────────────┐  │
│  │  🏷 Merchant Overrides                                │  │
│  │  [override rows...]                                  │  │
│  └───────────────────────────────────────────────────────┘  │
│  ┌───────────────────────────────────────────────────────┐  │
│  │  📂 Category Overrides                                │  │
│  │  [override rows...]                                  │  │
│  └───────────────────────────────────────────────────────┘  │
│  ┌───────────────────────────────────────────────────────┐  │
│  │  🔁 Recurring Patterns                                │  │
│  │  [pattern rows...]                                   │  │
│  └───────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

**Each section is a standalone card (`--radius-lg`, `--shadow-1`).**
- Section header: icon + section name in `--font-size-h2`, no border-bottom (the card contains it instead)
- Settings rows: label on left + input/control on right, with `--space-4` vertical padding and a subtle divider between rows
- Save feedback: `ToastNotification` in bottom-right ("Settings saved") rather than inline text
- Override table rows: original value → arrow → override value, with a delete button on hover
- Pattern rows: colored left border by type, description + frequency details, amount on right, edit/delete on hover

---

### 4.6 Login and Lock Screens

**Login:**
- Full-screen centered card (`400px` wide, `--radius-xl`)
- "CashPulse" logo/wordmark at top, centered
- Email + password inputs
- Primary "Sign In" button (full width)
- "Or" divider
- "Sign in with Google" secondary button with Google icon
- "Create account" link below card

**Lock screen:**
- Full-screen overlay in `--color-bg-base` (matching base background, not a semi-transparent overlay)
- Lock icon (48px SVG)
- "App locked" heading
- "Enter your password to unlock" subtext
- Password input + "Unlock" button
- "Sign out" ghost link

---

## 5. Interaction and Animation Patterns

### 5.1 Hover Effects on Clickable Elements

Every clickable element must have a clear hover state before the user clicks it. No element should require a click to discover it is interactive.

**Cards and rows:**
- Background color transitions from resting to `--color-bg-card-raised` over 180ms
- Box shadow transitions from level 1 to level 2 over 180ms

**Buttons:**
- Background lightens approximately 10%
- `transform: translateY(-1px)` over 120ms
- On active (mousedown): `translateY(0)` immediately

**Inline editable cells (merchant, category):**
- A pencil icon appears to the right of the text on hover
- Cursor changes to `text`

**Calendar dates:**
- Background tints to `--color-bg-hover` on hover
- Cursor shows `pointer`

**Navigation items:**
- Background fills to `--color-bg-hover` over 120ms

---

### 5.2 Page Transitions

Navigating between pages via the sidebar triggers a page-level fade:

```css
.page-enter {
    opacity: 0;
    transform: translateY(8px);
}
.page-enter-active {
    opacity: 1;
    transform: translateY(0);
    transition: opacity 250ms ease, transform 250ms ease;
}
```

Implementation: React state-based conditional rendering with a CSS class toggle, or a lightweight transition library such as `react-transition-group` (already a Recharts peer dependency).

---

### 5.3 Balance Count-Up Animation

When the Dashboard page loads and balance data arrives, balance numbers animate from zero to their final values over 600ms. This makes the moment of data load feel intentional rather than a flash of numbers.

**Implementation approach:**
```javascript
function animateValue(element_ref, final_value, duration_ms)
{
    const start_time = performance.now();
    function updateFrame(current_time)
    {
        const elapsed = current_time - start_time;
        const progress = Math.min(elapsed / duration_ms, 1);
        const eased = 1 - Math.pow(1 - progress, 3); // cubic ease-out
        element_ref.current = final_value * eased;
        if (progress < 1) requestAnimationFrame(updateFrame);
    }
    requestAnimationFrame(updateFrame);
}
```

---

### 5.4 Loading Skeleton Pattern

When a page is fetching data, skeleton loaders replace content. Skeletons match the shape of what they are replacing:

- A `BalanceCard`: two horizontal skeleton bars (label height, then value height)
- A `TransactionRow`: one short bar (merchant name) + one shorter bar (amount) on the right
- A calendar grid: 35 gray squares

Skeleton shimmer: a `background: linear-gradient(90deg, transparent, rgba(255,255,255,0.04), transparent)` animated horizontally at 1.6s to create a traveling light effect.

---

### 5.5 Toast Notifications

All save confirmations, sync completions, and errors surface as `ToastNotification` components in the bottom-right corner. They:
- Animate in from `translateY(20px)` + `opacity: 0` to full visibility in 200ms
- Auto-dismiss after 3000ms for success, 6000ms for errors
- Include an X dismiss button
- Stack if multiple toasts are active (new ones appear above)
- Animate out with `opacity: 0` in 180ms

This replaces all in-place status message patterns currently in the code (`.save-message`, `.status-message`, inline error text that users miss).

---

### 5.6 Modal Animations

Entry form overlay and confirmation dialogs:
- Backdrop fades from `opacity: 0` to `opacity: 0.6` in 200ms
- Panel scales from `scale(0.96)` to `scale(1.0)` with opacity in 200ms
- Close: reverse in 150ms (slightly faster than open)

---

### 5.7 Chart Animations

Recharts supports animation natively. Configure:
- Bar chart: `isAnimationActive={true}` with `animationDuration={400}` and `animationEasing="ease-out"`
- Pie chart: `isAnimationActive={true}` with `animationBegin={0}` and `animationDuration={500}`

---

## 6. Design References

### 6.1 Copilot Money

**What it is:** iOS-native personal finance app built by ex-Apple designers. The most visually polished finance app currently available.

**Relevant design elements for CashPulse:**

**Donut chart as a drill-down anchor.** Copilot's spending view centers on a large donut chart. Tapping a segment causes it to expand outward and reveal subcategories, then individual transactions. This progressive disclosure makes the chart interactive rather than decorative. CashPulse should adopt a similar pattern where clicking a pie segment filters the transaction table below it (already implemented) but should also visually communicate the connection — the selected segment should remain highlighted while the filtered table is showing.

**Desaturated category colors on dark backgrounds.** Copilot uses a specific tone of category colors — vivid enough to be distinct, slightly desaturated to avoid the "neon on black" harshness. The chart palette in Section 2.8 adopts this principle.

**Count-up animations on balance numbers.** Every balance card in Copilot counts up from zero when it enters the viewport. This animation creates a moment of reveal that makes users feel like they are receiving information rather than having it dumped on them. Specified in Section 5.3.

**Merchant recognition at a glance.** Copilot shows a merchant icon (logo or color-coded initial) on every transaction row. CashPulse should implement a color-coded category dot (Section 3.3) as a visual proxy since merchant logos require an external service.

---

### 6.2 Monarch Money

**What it is:** Household finance management web/mobile app. Strong data density and customizable dashboard. Recently underwent a significant brand refresh.

**Relevant design elements for CashPulse:**

**Green = income, blue = chrome.** Monarch's color grammar maps green exclusively to income and positive values, blue to UI navigation and neutral chrome. This mapping is intuitive to users of finance apps and is replicated exactly in CashPulse's semantic color system (Section 2.1).

**Condensed transaction row height.** Monarch explicitly reduced row height in their 2024 refresh to show more transactions without scrolling. The CashPulse `TransactionRow` specification (Section 3.3) targets a height of approximately 44px — tall enough to click comfortably, short enough that 10+ rows are visible at once.

**Functional collapsed sidebar.** Monarch's sidebar collapses to an icon-only rail but remains fully navigable — icons remain visible with tooltips. CashPulse should target the same behavior at widths below 900px: sidebar collapses to 60px with only icons, tooltips on hover reveal the label. (This is already partially implemented per Phase 9 responsive work but needs the icon-only state to be visually polished.)

**Breadcrumb on drill-down.** When Monarch filters to a specific category, a breadcrumb trail shows the current filter context ("All Spending > Food & Dining > Restaurants"). CashPulse should implement the drill-filter chip pattern described in Section 4.2 as a simpler version of this.

---

### 6.3 Lunch Money

**What it is:** Solo-developed, web-first personal finance tracker with a focus on data integrity and clean presentation. Popular with technically-minded users.

**Relevant design elements for CashPulse:**

**Data tables as a first-class citizen.** Lunch Money treats the transaction table as the hero view rather than subordinating it to charts. Column headers are clickable for sort. Rows support bulk selection. CashPulse should ensure the transaction table in the Spending Dashboard is fully featured: multi-column sort, visible sort indicators (↑↓ arrows), potentially bulk category assignment.

**Design restraint — the UI gets out of the way.** Lunch Money's aesthetic is deliberately simple. No gratuitous gradients, no marketing noise, no decorative elements that do not carry data. This restraint is what makes the data scannable. CashPulse should apply the same principle: any visual element that does not communicate information about the user's finances should be eliminated or made very subtle.

**Inline dual-value display.** Lunch Money shows two values side-by-side for multi-currency transactions. CashPulse can borrow this pattern for displaying "Projected" vs. "Actual" amounts in the ledger — showing both the projected estimate and the actual confirmed amount when both are available, inline, in a compact format.

---

### 6.4 Mercury Bank

**What it is:** Business banking platform targeting startups. Widely praised for being the most design-conscious bank product available to consumers. Added dark mode in 2022.

**Relevant design elements for CashPulse:**

**Semantic color token architecture.** Mercury's design system names colors by role (`Background/Primary`, `Surface`, `Text/Primary`) rather than by their hex value. This is exactly the architecture CashPulse should adopt — see Section 2.1 where semantic aliases (`--color-income`, `--color-expense`, `--color-warning`) are layered above literal color tokens. This approach makes theming and dark mode maintenance correct by construction.

**Muted accent green for positive values.** Mercury uses a desaturated green (`#22c55e` range, approximately 65% saturation) rather than a saturated lime green. This registers as "positive and healthy" without feeling alarming or neon. Adopted directly as `--color-accent-green: #22c55e` in Section 2.1.

**Inline cashflow graph above transaction list.** Mercury's 2025 redesign placed a small cashflow bar chart at the top of the transactions page — it shows the current month's income vs. spending before listing individual transactions. CashPulse can adopt this pattern on the Spending Dashboard: a narrow summary bar above the transaction table showing total credits vs. debits for the current filter period.

**Status chips on transaction rows.** Mercury uses color-coded status chips ("Completed", "Pending", "Failed") on transaction rows for instant scanability. CashPulse should use `TypeBadge` components in the projection ledger to show "Actual" (blue) vs. "Projected" (purple) on each event row, and "Manual" vs. "Auto-detected" as source indicators.

---

### 6.5 Arc Browser

**What it is:** Desktop browser by The Browser Company. Considered one of the most influential pieces of desktop UI design in the past five years. Not a finance app — its relevance is in desktop app UX patterns.

**Relevant design elements for CashPulse:**

**Sidebar as an identity surface, not just a utility.** Arc's sidebar has a subtle gradient (user-configurable) that makes it feel personal and distinct from the content pane. CashPulse should give the navigation sidebar a gradient (specified in Section 2.2) rather than a flat color. The gradient is subtle — 10–15% luminance variation — but it creates a clear visual separation between navigation and content that makes the app feel more intentional.

**Generous negative space = quality signal.** Arc uses more padding than strictly necessary. The sidebar items have breathing room. Cards have internal whitespace. The app communicates quality through what it does not do (cram everything together) as much as what it does. CashPulse's `--space-6` (24px) card padding and `--space-4` (16px) grid gaps enforce this principle.

**Rounded corners throughout.** Arc uses consistent large border radii on panels, cards, and overlay menus — creating a cohesive visual language where every container is "soft." CashPulse's `--radius-lg: 14px` for cards and `--radius-xl: 20px` for modals adopt this approach.

**Per-section signature color.** Arc assigns each Space a distinct color identity. CashPulse can borrow a lighter version of this: each navigation section could have a subtle signature accent in its page header or icon. For example: Dashboard = blue, Spending = green, Projections = purple, Accounts = teal, Settings = gray. This gives each section a recognizable color identity without being heavy-handed.

---

## Summary: Key Principles for Phase 15 Implementation

1. **Neutral backgrounds.** Replace blue-tinted `#1a1a2e` with neutral `#0d0e12`. Establish a clear three-layer elevation system.

2. **Typography hierarchy.** Balance numbers get display-size treatment. Section titles use uppercase small-caps. Body text is 14px — readable without dominating.

3. **Color grammar is consistent.** Green = income. Red = expense. Amber = warning. Purple = projected. Blue = UI chrome. These never swap.

4. **Every card has a shadow.** No flat surfaces. The elevation system is always applied.

5. **Sidebar gets a gradient.** Not colorful — just slightly darker at top, slightly blue-shifted at bottom. 10% variation.

6. **Charts use a separate color palette.** Never the same colors as UI accents.

7. **Animations are present but subtle.** Count-up on balances, fade on page enter, slide on panels. Nothing gratuitous.

8. **Toast replaces inline status messages.** Every save/sync feedback goes through the toast system.

9. **Active nav item has a left accent bar.** 3px colored bar on the left edge of the active nav item (stronger signal than just background tint).

10. **Empty states are designed, not afterthoughts.** Every zero-data state gets an icon + heading + CTA, not just placeholder text.

---

*This document is complete. Phase 15 implementation should not begin until the engineer has reviewed and approved this specification.*
