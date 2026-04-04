# Development Phases: Update 3

> **Audience:** Claude Code and Engineering Team
> **Scope:** Bug fixes for projection accuracy and entry management, followed by a full UI overhaul. Phases are intentionally small to ensure correctness at each step.

---

## Critical Instructions for Claude Code

**Work slowly and carefully.** These phases involve money logic and visual redesign. Rushing causes regressions.

**After completing each phase:**
1. Run ALL relevant tests (not just the new ones, run existing projection and entry tests too)
2. Restart the Electron app fully (kill the dev server, restart it)
3. Manually verify the fix by walking through the scenario described in the bug
4. Report what you see after restarting, not what you expect to see

**Do not batch fixes.** Fix one thing, test it, restart, verify. Then move to the next.

---

## Phase Overview

| Phase | Focus | Size |
|-------|-------|------|
| 10 | Fix CC payment amount using statement balance not full balance | Small |
| 11 | Fix recurring income detection (BOA showing $700 instead of $2200+) | Small |
| 12 | Fix projection calendar not reflecting income or detected patterns | Small |
| 13 | Fix entry management bugs (duplicate suggestions, editing entries, raw description cleanup) | Small |
| 14 | UI overhaul: plan and design (no code yet) | Design only |
| 15 | UI overhaul: implement new design | Large |

---

## Phase 10: Fix CC Payment Amount in Projections

### Problem

This is NOT a "user-entered amount vs. detected amount" issue. This is a **data source bug.** The projection engine is using the credit card's full current balance (e.g., $5,200 -- everything ever charged including the current billing cycle) instead of the statement balance (what is actually due for payment this month).

The full current balance includes charges from the current billing cycle that have not been billed yet. Using it as the payment amount is wrong. Statement balance is what autopay actually pays.

Additionally, for future months beyond the current statement period, the projection is repeating the current full balance instead of averaging the last 3 actual statement balances as intended.

### Investigation Steps

1. Read the projection engine code. Find where CC payment amounts are determined.
2. Check what Plaid data the app is currently storing for credit cards. Is it storing `current_balance` only, or is it also fetching and storing `statement_balance`?
3. Check whether the app calls Plaid's `/liabilities/get` endpoint at all. This endpoint provides `last_statement_balance` and `last_statement_issue_date` for credit cards. If the app is NOT calling this endpoint, that is the root cause.

### Fix Requirements

**Step 1: Fetch and store statement balance data from Plaid.**

The hosted backend must call Plaid's `/liabilities/get` endpoint (in addition to `/accounts/balance/get`) during each sync. Store the following for each credit card:
- `last_statement_balance` -- the amount due on the most recent statement
- `last_statement_issue_date` -- when the last statement was generated
- `minimum_payment_amount` -- the minimum due (useful context, store it)
- `next_payment_due_date` -- when the next payment is due

Store these in the database alongside the existing account data. Add a migration if needed.

**Step 2: Fix the projection engine amount logic.**

For each CC payment event in the projection:

1. **Current month (statement has closed and we have the statement balance):** Use `last_statement_balance` from Plaid. Label "Actual."
2. **Future months (statement period has not closed yet):** Use the average of the last 3 actual statement balances stored in our history. Label "Projected." If we have fewer than 3 months of history, average whatever we have. If we have zero history, fall back to the user-entered fixed amount.
3. **NEVER use `current_balance`** (the full running balance on the card) as a payment amount. Ever. In any code path.

If the user entered a fixed amount and the entry is NOT linked to a CC account, use the user-entered amount exactly as entered.

**Step 3: Store statement balance history.**

Each time we sync and get a new `last_statement_balance`, store it with its date as a historical record. This builds up the 3-month history needed for averaging. Create a `statement_history` table if one does not exist:
- credit_card_account_id
- statement_balance
- statement_date
- created_at

### Tests

- U046: Verify the app fetches data from Plaid `/liabilities/get` and stores `last_statement_balance`
- U047: CC payment for current month uses `last_statement_balance`, not `current_balance`
- U048: CC payment for a future month (2 months out) uses the average of the last 3 statement balances
- U049: CC payment for a future month with only 1 month of statement history uses that one value
- U050: CC payment entry with fixed amount (no linked CC) uses the exact entered amount
- U051: Verify `current_balance` is NEVER used in any projection calculation path. Search the codebase for any reference to `current_balance` in projection logic and remove it.
- U052: Projection 6 months out shows statement-average-based amounts for all future months, not the same current balance repeated

### Definition of Done

- Restart the app
- Sync accounts (to pull liabilities data)
- Open the projection calendar, pick a date next month
- Verify CC payment amounts reflect statement balances, NOT the full current card balance
- Pick a date 3 months out, verify CC payment uses the average of recent statements
- All tests pass

---

## Phase 11: Fix Recurring Income Detection Amount

### Problem

The recurring income detection for Bank of America direct deposit shows approximately $700 instead of the actual $2,200+. The user receives approximately $2,200 per paycheck to BOA via direct deposit.

### Investigation Steps

1. Read the recurring detector module code
2. Find where deposit amounts are calculated for detected patterns
3. Check the transaction data in the database for BOA deposits -- what amounts are actually stored?
4. The bug is likely one of:
   - The detector is averaging ALL deposits (including small Zelle transfers from friends/parents) instead of isolating the paycheck deposits
   - The detector is looking at net deposits per pay period instead of the individual direct deposit transaction
   - The detector is finding multiple deposit transactions per pay period and picking the wrong one
   - The amount stored in the database is wrong (unlikely if the spending dashboard shows correct amounts)

### Fix Requirements

The recurring detector must distinguish between:
- **Paycheck direct deposits:** Large, consistent, bi-weekly deposits. Usually have a description containing "DIRECT DEP", "PAYROLL", "ACH", or the employer name.
- **Peer transfers:** Zelle, Venmo, Cash App transfers from individuals. Usually have "ZELLE", "VENMO", "CASHAPP" in the description and are inconsistent amounts.
- **Other deposits:** Refunds, interest, etc.

The detector should:
1. Filter to only deposits (positive amounts) in checking accounts
2. Exclude transfers that match Zelle/Venmo/CashApp patterns
3. Group remaining deposits by amount similarity (within 10% tolerance to account for tax variations)
4. Identify the group with bi-weekly cadence and the largest consistent amount -- that is the paycheck
5. Use the median of the last 3-5 paycheck amounts as the suggested amount (median is more robust than average against outliers like bonuses)

### Tests

- U053: Detector correctly identifies paycheck deposits and excludes Zelle/Venmo transfers
- U054: Detector calculates correct paycheck amount using median of recent deposits
- U055: Detector handles mixed deposit types (paycheck + Zelle + refunds) and still isolates paycheck correctly
- U056: Verify detected BOA income amount is within 5% of actual paycheck amount when tested against real transaction data patterns

### Definition of Done

- Restart the app
- Go to the manual entry section and check the suggestions
- BOA direct deposit suggestion should show approximately $2,200 (not $700)
- All tests pass

---

## Phase 12: Fix Projection Calendar Not Showing Income or Patterns

### Problem

The projection calendar does not seem to reflect income entries or detected patterns. When clicking a future date, the ledger may be empty or missing expected events. **The detected patterns are not being used in the projection calendar at all, which defeats the entire purpose of the projection feature.**

### Core Design Issue

The projection engine should use BOTH data sources:
1. **Manual entries** (user-created income, expenses, CC payments) -- these are the primary source of truth
2. **Auto-detected patterns** (from the recurring detector) -- these should be used as a FALLBACK for any pattern the user has not manually entered

If a user has added a manual entry for their paycheck, use the manual entry. If the user has NOT added a manual entry but the detector found their paycheck pattern, use the detected pattern in the projection. This way the projection works even before the user sets up any manual entries.

### Investigation Steps

1. Check if manual entries (from Phase 7) are being queried by the projection engine at all
2. Check if detected patterns from the recurring detector are being queried by the projection engine
3. Check the IPC handler for projection calculation -- is it passing both manual entries AND detected patterns to the engine?
4. Check the calendar UI component -- is it calling the projection IPC with the correct parameters?
5. Check if there is a date filtering bug that excludes entries (e.g., off-by-one on date comparisons, timezone issues)
6. Log the inputs and outputs of the projection engine to see what data it receives and what it returns

### Fix Requirements

When the user clicks a future date on the projection calendar:
1. The projection engine must query ALL active manual entries (income and expenses)
2. The projection engine must ALSO query all detected recurring patterns from the recurring detector
3. For each detected pattern, check if a matching manual entry already exists. If yes, skip the detected pattern (manual entry takes precedence). If no, include the detected pattern in the projection.
4. Expand all recurring entries (both manual and detected) into their specific occurrence dates between today and the target date
5. Include all expanded events in the ledger, clearly labeling each as "Manual" or "Auto-detected"
6. The calendar must display markers on dates that have projected events
7. Clicking a date must show all events for that date and the running balance

**Debugging approach:** Add temporary logging to the projection engine that outputs:
- How many manual entries were found
- How many detected patterns were found
- How many total events were generated after expanding recurrences
- The date range being calculated
- Each event with its date, amount, and source (manual vs. detected)

Read these logs after running a projection to identify exactly where events are being lost.

Remove the temporary logging after the bug is fixed.

### Tests

- U057: Projection engine receives manual income entries and includes them in the ledger
- U058: Projection engine receives manual expense entries and includes them in the ledger
- U059: Projection engine receives auto-detected patterns and includes them in the ledger when no matching manual entry exists
- U060: When a manual entry exists that matches a detected pattern, the detected pattern is excluded (no double-counting)
- U061: Bi-weekly income entry expands to correct dates over a 60-day projection
- U062: Monthly expense entry expands to correct dates over a 90-day projection
- U063: Calendar UI displays markers on dates with projected events
- U064: Ledger items are labeled "Manual" or "Auto-detected" based on their source
- SS009: End-to-end projection flow -- create manual entries AND have detected patterns, trigger projection, verify calendar shows events from both sources, clicking a date shows correct ledger with no duplicates

### Definition of Done

- Restart the app
- Ensure at least one manual income entry and one manual expense entry exist
- Also ensure the recurring detector has found at least one pattern that does NOT have a matching manual entry
- Open the projection calendar and click a date 30 days from now
- Verify the ledger shows events from BOTH manual entries and auto-detected patterns
- Verify no double-counting (a pattern with a matching manual entry should not appear twice)
- Verify each ledger item is labeled "Manual" or "Auto-detected"
- Verify the running balance changes with each event
- Verify calendar dates with events show markers
- All tests pass

---

## Phase 13: Fix Entry Management Bugs and Description Cleanup

### Problem 1: Suggestions Show Already-Added Entries

The "Suggested Entries" panel in the manage entries section shows detected patterns that the user has already added as manual entries. It should filter these out.

### Fix

- When generating suggestions, compare each detected pattern against existing manual entries
- Match on: similar amount (within 15% tolerance), same frequency, same target account
- If a manual entry already exists that matches a suggestion, exclude that suggestion from the list
- If the user deletes or deactivates a manual entry, the suggestion should reappear

### Problem 2: Cannot Edit Entries From Calendar Dates

The user cannot go back to edit entries when viewing them on calendar dates. When clicking a date and seeing the ledger, there is no way to click on an entry to edit it.

### Fix

- In the projection detail panel (shown when clicking a calendar date), each ledger entry that came from a manual entry should be clickable
- Clicking it opens the edit form for that manual entry (pre-filled with current values)
- After saving edits, the projection recalculates and the calendar updates
- Entries that are auto-detected or derived (like statement-based CC amounts) should NOT be clickable for editing since they are not manual entries

### Problem 3: Raw Bank Description Strings With "ID:XXXXXXX" Noise

Transaction descriptions and detected pattern names display raw bank strings like "CHASE CREDIT CRD DES:AUTOPAY ID:XXXXXXXXXXX13529 INDN:WANG ZUN CO ID:XXXX392" and "WF CREDIT CARD DES:AUTO PAY ID:XXXXXXXXXXX6872 INDN:WANG,ZUN CO ID:50260000 PPD" and "BILT CARD DES:HOUSING ID: INDN:zun wang CO ID:XXXXX72402 PPD". These are ugly and useless to the user.

### Fix

Build a description cleaner function (can live in the merchant normalizer module or a new display formatter) that:
- Strips "ID:XXXXXXXXXXX..." patterns (any "ID:" followed by alphanumeric characters)
- Strips "INDN:..." patterns
- Strips "CO ID:..." patterns
- Strips "DES:" prefixes
- Strips "PPD", "CCD", "WEB" ACH code suffixes
- Cleans up resulting double spaces and trailing/leading whitespace
- Apply this cleaner to transaction descriptions displayed in the UI (transaction table, detected patterns, suggestions, calendar ledger)
- Store the original raw description in the database untouched (for debugging). Only clean it for display purposes.

Examples after cleaning:
- "CHASE CREDIT CRD DES:AUTOPAY ID:XXXXXXXXXXX13529 INDN:WANG ZUN CO ID:XXXX392" becomes "Chase Credit Card Autopay"
- "BILT CARD DES:HOUSING ID: INDN:zun wang CO ID:XXXXX72402 PPD" becomes "Bilt Card Housing"
- "Payment to Chase card ending in 7020 02/04" stays as "Payment to Chase card ending in 7020" (already readable, just trim the date fragment if present)

### Tests

- U065: Suggestions list excludes patterns that match existing manual entries
- U066: Deleting a manual entry causes its matching suggestion to reappear
- U067: Clicking a manual entry in the calendar ledger opens the edit form with correct pre-filled values
- U068: Editing an entry from the calendar triggers projection recalculation
- U069: Description cleaner strips "ID:XXX" patterns correctly
- U070: Description cleaner strips "INDN:", "CO ID:", "DES:", "PPD" patterns
- U071: Description cleaner preserves already-clean descriptions unchanged
- U072: Raw descriptions are preserved in database, only cleaned for display

### Definition of Done

- Restart the app
- Verify suggestions do not show entries that already exist as manual entries
- Add a new entry, verify the matching suggestion disappears
- Delete the entry, verify the suggestion reappears
- Open the projection calendar, click a date with manual entries, click an entry, verify edit form opens
- Edit the amount, save, verify the projection updates
- Check transaction table and suggestions -- no raw "ID:XXXXXXX" strings visible anywhere in the UI
- All tests pass

---

## Phase 14: UI Overhaul -- Plan and Design

### Goal

**This phase produces NO code.** It produces a detailed design specification document that Claude Code and the engineer review together before any implementation begins.

### What Claude Code Produces

Create a new file at the project root: `ui_design_spec.md`

This document must contain:

**1. Design Audit of Current UI**
- Describe each current page and its visual problems
- List specific issues: monotone color scheme, lack of visual hierarchy, missing affordances, poor contrast between sections, boring/flat feel

**2. Design System Definition**
- Color palette: define exact hex values for background, surface, card, text, accent colors, and semantic colors (success/green, danger/red, warning/amber, info/blue)
- Typography scale: define font sizes and weights for headings (h1-h4), body text, labels, and large display numbers (like balances)
- Spacing scale: define consistent spacing units (4px, 8px, 12px, 16px, 24px, 32px, 48px)
- Border radius values for cards, buttons, inputs
- Shadow/elevation levels for cards and modals
- Transition/animation specs: what should animate and how (hover states, page transitions, number counting up, skeleton loading pulses)

**3. Component Inventory**
- List every reusable UI component the app needs: balance card, transaction row, chart container, nav item, button variants (primary, secondary, danger, ghost), form inputs, modal, date picker, calendar cell, alert/warning banner, loading skeleton, empty state, badge, tooltip
- For each component: describe its visual appearance, states (default, hover, active, disabled, loading), and where it is used

**4. Page-by-Page Layout Specifications**
- **Dashboard (new home page):** financial snapshot with total checking balance (large prominent number), total CC debt, net position, next payday countdown, next payment due, quick alerts for upcoming warnings, recent transactions list (last 5-10)
- **Spending Dashboard:** filter bar, chart layout (category pie + merchant pie + monthly bar), transaction table with colored amounts and alternating rows, drill-down behavior
- **Projection Calendar:** calendar grid with colored date cells, event markers (green dots for income, red dots for expenses), detail panel on date click, warning borders on flagged dates, manual entry indicators
- **Accounts Page:** account cards with institution branding, balance display, link/unlink buttons
- **Settings Page:** organized sections in cards, clean form inputs
- **Manual Entries Page:** entry list with type indicators, add/edit forms, suggestions panel with "Add" actions

**5. Interaction and Animation Patterns**
- Hover effects on clickable elements (subtle lift/glow)
- Page transitions (fade or slide)
- Chart animations (bars growing, pie slices appearing)
- Number animations (balances counting up/down on load)
- Loading skeletons (pulsing gray blocks that match the shape of real content)
- Toast notifications for success/error after actions
- Modal open/close animations

**6. Design References**
- Name 3-5 existing finance apps (e.g., Copilot Money, Monarch Money, Lunch Money, Mercury, Arc) with excellent UI
- For each, describe specifically what aspect of their design is worth borrowing for CashPulse
- Search the web for current screenshots of these apps to inform the design

### Definition of Done

- `ui_design_spec.md` exists at the project root
- The engineer has reviewed and approved the design spec
- No code has been written or changed in this phase
- Claude Code waits for explicit approval before starting Phase 15

---

## Phase 15: UI Overhaul -- Implement Design

### Goal

Implement the approved design from `ui_design_spec.md` across all pages. This is the largest phase but it is purely visual. No business logic changes.

### Implementation Order

Do these in order, restarting the app and verifying after each sub-step:

**Step 1: Design system foundation**
- Create or update `global.css` with the complete design system: CSS variables for all colors, typography classes, spacing utilities, card styles, button styles, input styles
- Restart and verify: open the app, confirm it still loads (even if it looks partially broken temporarily)

**Step 2: Navigation and layout shell**
- Restyle the navigation sidebar or header
- Set up the page container and layout grid
- Restart and verify: navigation renders correctly, all pages are accessible

**Step 3: Dashboard page**
- Build the dashboard as the new home page with balance cards, alerts, next payment/payday, recent transactions
- Restart and verify: dashboard shows correct data with new styling

**Step 4: Spending Dashboard**
- Restyle filter controls, charts, and transaction table
- Apply color coding (green/red) to amounts throughout
- Apply varied chart colors per category (not monotone blue)
- Apply alternating row shading to tables
- Restart and verify: charts render with new colors, table is readable, drill-down works

**Step 5: Projection Calendar**
- Restyle calendar grid, event markers, detail panel
- Apply red/yellow/green color coding to dates and events
- Make manual entries clickable in the ledger (from Phase 13)
- Restart and verify: calendar renders correctly, clicking dates shows styled detail panel, warnings display

**Step 6: Accounts and Settings pages**
- Restyle account cards, settings sections, form elements
- Restart and verify: both pages render correctly with new design

**Step 7: Manual Entries page**
- Restyle entry list, add/edit forms, suggestions panel
- Restart and verify: entry management works correctly with new styling

**Step 8: Loading states, empty states, animations**
- Add skeleton loaders for all data fetching moments
- Add empty states with clear calls to action ("Link your first account", "Add your income to enable projections")
- Add hover effects, transitions, and subtle animations as defined in the design spec
- Restart and verify: loading states appear during data fetch, empty states show when no data exists, animations feel smooth

### Tests

- FS005: Navigate to every page, verify no layout breaks, no missing data, no JS errors in console
- FS006: Verify color coding consistency -- green for income, red for expenses, amber for warnings across all pages
- FS007: Verify responsive behavior -- resize window to various sizes, verify no content is cut off or overlapping
- U073: Dashboard data accuracy -- verify balance totals, next payment, next payday match database values
- SS010: Full app walkthrough -- launch, login, view dashboard, spending, projection, accounts, settings, manual entries -- all render correctly with new design

### Definition of Done

- Restart the app
- Every page uses the new design system consistently
- Color coding is correct everywhere (green income, red expenses, yellow warnings)
- Charts use varied, distinguishable colors
- Dashboard shows accurate financial snapshot
- Loading states appear during data fetches
- Empty states display when no data exists
- Animations and transitions feel polished and smooth
- No layout breaks at reasonable window sizes
- The app looks and feels like a premium finance application, not a prototype
- All tests pass
- Engineer approves the visual result

---

## General Phase Rules

- **Complete each phase fully before starting the next.** All tests must pass.
- **Restart the Electron app after every phase.** Kill the dev server, restart, and verify visually.
- **Phase 14 produces no code.** It is design only. Wait for engineer approval before Phase 15.
- **Phase 15 is done in sub-steps.** Restart and verify after each sub-step. Do not implement the entire UI in one pass.
- **When fixing bugs (Phases 10-13), read the relevant code first.** Do not guess at fixes. Trace the data flow, identify the exact line causing the issue, then fix it.
- **Run existing tests after every fix.** A bug fix must not break something else.
- **Ask before installing packages.** If the UI overhaul needs new packages (animation library, icon library, etc.), present the list and get approval first.
