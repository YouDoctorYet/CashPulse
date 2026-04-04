# Development Phases: Update 5

> **Audience:** Claude Code and Engineering Team
> **Scope:** Projection engine rewrite and related bug fixes. This is the most important feature of the app. Work carefully, test thoroughly, restart after every phase.

---

## Critical Instructions for Claude Code

**This update rewrites the core projection engine.** Every phase involves money logic. Mistakes here cause users to make real financial decisions based on wrong numbers.

- **Read the relevant source files FULLY before making any changes.**
- **Restart the Electron app after every phase.** Kill the dev server, rebuild, relaunch.
- **Run ALL projection-related tests after every phase**, not just the new ones.
- **Do not combine phases.**
- **If something is unclear, ask. Do not guess at financial logic.**

---

## Phase Overview

| Phase | Focus | Size |
|-------|-------|------|
| 16 | Fix description cleanup bug (ID:XXXX still showing) | Tiny |
| 17 | Fix Bilt/transfer double-counting in transaction data | Small |
| 18 | Projection engine rewrite: checking-only model, past mode | Medium |
| 19 | Projection engine rewrite: future mode with pattern detection | Medium |
| 20 | Calendar ledger UI: past dates with recurring + "Other" | Medium |
| 21 | Calendar ledger UI: future dates with projected events | Medium |
| 22 | Calendar event management: Teams-style edit/delete/add on calendar | Medium |

---

## Phase 16: Fix Description Cleanup Bug

### Problem

Phase 13 was supposed to clean raw bank strings like "CHASE CREDIT CRD DES:AUTOPAY ID:XXXXXXXXXXX13529 INDN:WANG ZUN CO ID:XXXX392" from display. The cleanup was implemented but these strings are still appearing in the detected patterns list and possibly other places in the UI.

### Investigation

1. Read the description cleaner function that was created in Phase 13
2. Search the entire renderer codebase for every place that displays transaction descriptions, pattern names, or entry descriptions
3. Identify which display paths are NOT running through the cleaner
4. The detected patterns list in the manage entries section is definitely not cleaned (see user screenshots)

### Fix

- Ensure the description cleaner is applied to ALL display paths: transaction table, detected patterns list, suggestions panel, calendar ledger items, entry cards, and anywhere else a transaction description appears
- The cleaner must handle these patterns:
  - "ID:XXXXXXXXXXX..." (any "ID:" followed by alphanumeric characters)
  - "INDN:..." 
  - "CO ID:..."
  - "DES:" prefixes
  - "PPD", "CCD", "WEB" ACH code suffixes
  - Double spaces and trailing/leading whitespace after stripping
- Raw descriptions stay in the database untouched. Cleaning is display-only.
- Also title-case the result: "chase credit crd autopay" becomes "Chase Credit Crd Autopay"

### Tests

- U074: Description cleaner strips all known patterns from test strings
- U075: Verify every UI display path for descriptions runs through the cleaner (check transaction table, detected patterns, suggestions, calendar ledger, entry cards)

### Verification

- Restart the app
- Go to manage entries, check detected patterns. No "ID:XXXX" or "INDN:" strings visible.
- Go to spending dashboard, check transaction table. All descriptions clean.
- Go to projection calendar, click a date. Ledger items have clean descriptions.

---

## Phase 17: Fix Bilt/Transfer Double-Counting

### Problem

Bilt rent payments appear as two transactions: one on BOA checking (debit of $2,646.59) and one on Bilt card (also $2,646.59). These are one financial event. The same issue can occur with any credit card payment: it shows as a debit on checking AND a credit/payment on the credit card.

Additionally, Bilt shows two events on rent day: "Payment - Bilt Housing" (-$2,646.59) and "Bilt Rewards" (+$2,646.59). These cancel out on the Bilt card but the checking account was only charged once.

### Root Cause

When money moves BETWEEN linked accounts (checking to credit card, checking to Bilt), both sides of the transfer appear as separate transactions in Plaid data. For projection purposes, we only care about the checking account side.

### Fix: Checking-Only Projection Model

**This is a fundamental design change for the projection engine:**

The projection engine must ONLY use transactions from checking accounts to calculate cash flow. Credit card transactions, Bilt card transactions, and any other non-checking account transactions are irrelevant for the "how much cash will I have" calculation.

Why this works:
- Your paycheck deposits into checking. Counted.
- Your rent is pulled from checking by Bilt. Counted (as a checking debit).
- Your Chase CC autopay pulls from checking. Counted (as a checking debit).
- Your Netflix subscription charges to Chase CC. NOT counted (it will be captured when the CC payment hits checking).
- The Bilt card showing a rent payment. NOT counted (already captured when BOA checking was debited).

**Implementation:**
1. Add a filter to the projection engine's data gathering step: only query transactions where the account type is "checking" or "depository" (Plaid's term for checking/savings accounts).
2. All pattern detection for recurring events must also filter to checking accounts only.
3. The spending dashboard can still show all accounts (including credit cards) for spending analysis. This change only affects the projection engine.

**Transfer detection (additional safety):**
Even within checking-only transactions, detect and handle transfers between the user's own accounts:
- If $500 leaves BOA checking and $500 enters Chase checking on the same day, that is a transfer, not an expense + income. The net effect on total cash is zero.
- Detect this by matching: same amount, same date (or within 1 day), one is debit and one is credit, both are checking accounts belonging to the same user.
- Mark these as "Transfer" in the ledger rather than income/expense. They should not affect the projection balance (money moved between pockets, total cash unchanged).

### Tests

- U076: Projection engine only queries checking account transactions, ignores credit card transactions
- U077: Bilt rent payment appears once in projection (from BOA checking), not twice
- U078: CC autopay appears once in projection (from checking), credit card side is ignored
- U079: Transfer between user's own checking accounts detected and netted to zero
- U080: Spending dashboard still shows all accounts including credit cards (this change is projection-only)

### Verification

- Restart the app
- Go to projection calendar, click a past date around rent day
- Verify rent appears ONCE (the BOA checking debit), not twice
- Verify CC payments appear ONCE (the checking debit), not from the CC side
- Go to spending dashboard, verify it still shows CC transactions for spending analysis

---

## Phase 18: Projection Engine Rewrite -- Past Mode

### Goal

When the user clicks a PAST date on the calendar, show what actually happened using real transaction data from checking accounts. No predictions, no estimates. Just facts.

### How Past Mode Works

**Anchor:** Start of the calendar month containing the clicked date.

**Inputs:**
1. Actual checking account balance on the 1st of that month (from Plaid daily balance data, or calculated from transactions)
2. All checking account transactions from the 1st through the clicked date

**Processing:**
1. Start with each checking account's balance on the 1st
2. Categorize each transaction as either "Recurring" or "Other":
   - **Recurring:** matches a detected pattern (paycheck, CC payment, rent, etc.) OR matches a manual entry
   - **Other:** everything else (one-time purchases, small debits, ATM withdrawals, etc.)
3. Build the ledger:
   - Each recurring transaction gets its own line item with: date, clean description, amount, account, running balance
   - All "Other" transactions within the period get lumped into one line: "Other spending: -$XXX.XX" (or "Other deposits: +$XX.XX" if net positive)
   - The "Other" line is expandable. When the user clicks it, it shows the full itemized list of non-recurring transactions.
4. Calculate the final balance for each checking account on the clicked date

**Output format:**
```
{
    mode: 'past',
    anchor_date: '2026-03-01',
    target_date: '2026-03-15',
    accounts: [
        {
            account_id: '...',
            display_name: 'BOA -- Adv Plus Banking',
            starting_balance: 4200.00,     // balance on Mar 1
            ending_balance: 2950.00,       // balance on Mar 15
        }
    ],
    ledger: [
        { date: '2026-03-01', description: 'Bilt Card Housing', amount: -2646.59, type: 'recurring', account: 'BOA -- Adv Plus Banking', running_balance: 1553.41 },
        { date: '2026-03-07', description: 'Paycheck', amount: 2200.00, type: 'recurring', account: 'BOA -- Adv Plus Banking', running_balance: 3753.41 },
        { date: '2026-03-01', description: 'Other spending', amount: -803.41, type: 'other', account: 'BOA -- Adv Plus Banking', running_balance: 2950.00, other_details: [ ...full list of small transactions... ] }
    ]
}
```

### Tests

- U081: Past mode returns actual transactions, not projections
- U082: Past mode anchor is the 1st of the clicked date's month
- U083: Transactions are correctly categorized as "recurring" or "other"
- U084: "Other" lump sum equals the total of all non-recurring transactions in the period
- U085: Starting balance matches actual account balance on the 1st
- U086: Running balance is mathematically correct through every ledger entry
- U087: Only checking account transactions are included (no CC transactions)
- SS011: Full past mode integration test -- seed with realistic data, click a mid-month date, verify complete ledger accuracy

### Verification

- Restart the app
- Click a past date (e.g., March 15)
- Verify starting balance shows BOA and Chase balances on March 1
- Verify recurring events (rent, paycheck, CC payments) each have their own line
- Verify everything else is lumped into "Other" with a total
- Verify the math adds up (starting balance + all events = ending balance)

---

## Phase 19: Projection Engine Rewrite -- Future Mode

### Goal

When the user clicks a FUTURE date on the calendar, project forward using detected patterns and manual entries. Show estimated balances with recurring events projected from actual data.

### How Future Mode Works

**Anchor:** The 1st of the calendar month containing the clicked date.

**For anchor date balance calculation:** If the anchor is in the current month, use the current actual balance. If the anchor is in a future month, project the balance forward from today through the end of the prior month using the same logic described below, then use that projected balance as the starting point.

**Inputs:**
1. Current actual checking account balances (as of today)
2. All detected recurring patterns from checking account transaction history
3. All manual entries (which override matching detected patterns)
4. Average of last 3 occurrences for each recurring pattern's amount

**Pattern detection rules (checking accounts only):**
- Only detect patterns from checking account transactions
- Require at least 3 occurrences at a somewhat consistent interval to be classified as recurring
- Amount tolerance: within 20% of the median to still be considered the same pattern (handles rent variations, CC payment variations, paycheck tax adjustments)
- Interval tolerance: for monthly patterns, allow 23-37 day gaps. For bi-weekly, allow 12-16 day gaps.
- Do NOT auto-expire patterns based on staleness. If a pattern has 3+ historical occurrences, it stays in the projection until the user manually removes it via the calendar or manage entries. The user controls what gets removed, not the algorithm.
- Patterns must be labeled for display (use the clean description from the most recent occurrence)

**Projection calculation:**
1. Start with the anchor date balance for each checking account
2. For each detected recurring pattern that does NOT have a matching manual entry:
   - Calculate the projected amount as the average of the last 3 occurrences
   - Expand the pattern's schedule from anchor date through the clicked date
   - Add each projected event to the ledger
   - Label each as "Estimated"
3. For each manual entry:
   - Use the manual entry's amount and schedule
   - If the manual entry was an override of a detected pattern, the detected pattern is already excluded
   - Expand the schedule from anchor date through the clicked date
   - Add each event to the ledger
   - Label each as "Manual"
4. Sort all events by date
5. Walk through events in date order, applying each to the appropriate checking account's running balance
6. Check thresholds: flag any date where balance drops below $0 (red) or below the configurable threshold (yellow, default $500)

**There is NO "Other" category for future dates.** We cannot predict random one-time spending. The projection only includes recurring events and manual entries.

**Output format:**
```
{
    mode: 'future',
    anchor_date: '2026-05-01',
    target_date: '2026-05-20',
    accounts: [
        {
            account_id: '...',
            display_name: 'BOA -- Adv Plus Banking',
            starting_balance: 3200.00,     // projected balance on May 1
            ending_balance: 2850.00,       // projected balance on May 20
            flag: 'none',
            flag_date: null,
            flag_message: null
        }
    ],
    ledger: [
        { date: '2026-05-01', description: 'Bilt Card Housing', amount: -2646.59, type: 'recurring', source: 'estimated', account: 'BOA -- Adv Plus Banking', running_balance: 553.41 },
        { date: '2026-05-02', description: 'Paycheck', amount: 2200.00, type: 'recurring', source: 'estimated', account: 'BOA -- Adv Plus Banking', running_balance: 2753.41 },
        { date: '2026-05-05', description: 'Chase CC Autopay', amount: -1900.00, type: 'recurring', source: 'estimated', account: 'BOA -- Adv Plus Banking', running_balance: 853.41 }
    ],
    warnings: []
}
```

### Tests

- U088: Future mode uses detected patterns, not actual transactions
- U089: Manual entries override matching detected patterns (no double counting)
- U090: Pattern amount uses average of last 3 occurrences
- U091: Pattern with fewer than 3 occurrences is not projected
- U092: Pattern with 3+ occurrences is projected even if last occurrence was months ago (no auto-expiry)
- U093: Red flag triggered when projected balance drops below $0
- U094: Yellow flag triggered when projected balance drops below configurable threshold
- U095: Future month anchor balance is correctly projected from today's balance through prior months
- U096: Transfer between own checking accounts does not affect projection (net zero)
- U097: Only checking account patterns are used (no CC transaction patterns)
- SS012: Full future projection -- realistic data, project 90 days out, verify all events, amounts, running balances, and flags

### Verification

- Restart the app
- Click a date 2 months in the future
- Verify the starting balance is a projected estimate (not today's balance literally)
- Verify recurring events appear: paychecks, rent, CC payments
- Verify amounts are averages of recent actuals, labeled "Estimated"
- Verify no "Other" category exists for future dates
- Verify red/yellow flags if any balance drops too low

---

## Phase 20: Calendar Ledger UI -- Past Dates

### Goal

Build the UI that displays when the user clicks a past date on the projection calendar.

### What the UI Shows

When a past date is clicked, a detail panel opens showing:

**Header:**
- The clicked date prominently displayed
- "Actual" badge (since this is past data, not a projection)

**Account balances:**
- Each checking account as a card showing:
  - Account name
  - Starting balance (on the 1st of that month)
  - Ending balance (on the clicked date)
  - Net change (green if positive, red if negative)

**Ledger:**
- Each recurring event as its own row: date, clean description, amount (green for income, red for expense), which account, running balance after this event
- One "Other" row at the bottom showing the lump sum of all non-recurring transactions
  - Collapsed by default, showing just "Other: -$XXX.XX"
  - Click to expand and see every individual transaction in the "Other" group
  - Each expanded item shows: date, description, amount, account
- If "Other" transactions are a net positive (refunds, small deposits), show as "Other deposits: +$XX.XX"

**Anchor selection:**
- Small control (dropdown or date picker) that lets the user change the anchor date
- Default: 1st of the clicked date's month
- User can pick any past date as the anchor
- Changing the anchor recalculates the entire ledger from that new starting point

### Tests

- U098: Past date click shows correct account balances and ledger
- U099: "Other" category collapses and expands correctly
- U100: Changing the anchor date recalculates the ledger from the new anchor
- FS008: Visual verification -- click several past dates across different months, verify layout and data accuracy

### Verification

- Restart the app
- Click March 15 on the calendar
- Verify balances show March 1 starting values
- Verify recurring events (rent, paycheck) are individual line items
- Verify "Other" is a collapsed lump sum
- Click "Other" to expand, verify individual transactions appear
- Change anchor to March 10, verify the ledger recalculates

---

## Phase 21: Calendar Ledger UI -- Future Dates

### Goal

Build the UI that displays when the user clicks a future date on the projection calendar.

### What the UI Shows

When a future date is clicked, a detail panel opens showing:

**Header:**
- The clicked date prominently displayed
- "Projected" badge (since this is estimated data)

**Account balances:**
- Each checking account as a card showing:
  - Account name
  - Starting balance (projected on the 1st of that month)
  - Projected ending balance (on the clicked date)
  - Net change
  - Warning indicator if balance drops below threshold at any point

**Ledger:**
- Each projected recurring event as its own row: date, clean description, amount, source ("Estimated" or "Manual"), which account, running balance
- All amounts labeled as "Estimated" (derived from pattern detection) or "Manual" (from user-created entries)
- NO "Other" category (cannot predict random spending)
- Color coding: green for income, red for expenses
- If a warning state exists, the offending event and balance are highlighted in red/yellow

**Calendar visual indicators:**
- Dates with projected income events: green dot
- Dates with projected expense events: red dot
- Dates where balance drops below threshold: yellow border
- Dates where balance drops below zero: red border
- Today's date: highlighted distinctly

### Tests

- U101: Future date click shows projected balances and event ledger
- U102: Events labeled "Estimated" or "Manual" correctly
- U103: Warning dates show correct visual indicators on the calendar
- U104: No "Other" category appears for future dates
- FS009: Visual verification -- click several future dates, verify layout, data, and warning indicators

### Verification

- Restart the app
- Click a date 6 weeks in the future
- Verify projected balances per account
- Verify recurring events with amounts and "Estimated"/"Manual" labels
- Verify calendar dates with events have dots
- Verify warning borders appear if any balance goes low

---

## Phase 22: Calendar Event Management (Teams-Style)

### Goal

Let the user modify projected events directly from the calendar, with Teams-style options for scope (this one, all future, all, etc.).

### Interaction Flow

When the user clicks a projected event in the calendar ledger (future dates only):

**For events sourced from auto-detected patterns ("Estimated"):**

A context menu or modal appears with these options:
- **"Edit this one"** -- Change the amount or date for just this single occurrence. Creates a one-time override stored in the database. The pattern continues normally for all other dates.
- **"Edit this and all future"** -- Change the amount or date starting from this occurrence forward. The pattern updates for this and all future occurrences. Past occurrences are unchanged.
- **"Delete this one"** -- Remove just this single occurrence from the projection. Creates a "skip" record. The pattern continues for all other dates.
- **"Delete all future"** -- Stop the pattern from this date forward. Marks the detected pattern as ended.
- **"Delete all"** -- Remove the entire pattern from all projections. The user is saying "this pattern is wrong."
- **"Convert to manual entry"** -- Takes the detected pattern and creates a manual entry from it, giving the user full control. The detected pattern is then suppressed.

**For events sourced from manual entries ("Manual"):**

A context menu or modal with:
- **"Edit this one"** -- One-time override for this occurrence
- **"Edit this and all future"** -- Updates the manual entry's amount/date from this point forward
- **"Edit all"** -- Opens the full manual entry edit form (same as manage entries tab)
- **"Delete this one"** -- Skip this occurrence
- **"Delete all future"** -- Set an end date on the manual entry
- **"Delete all"** -- Delete the manual entry entirely

**For events on past dates:** Events are read-only. The user cannot edit past actuals. (They can re-categorize transactions in the spending dashboard, but the projection calendar shows what happened.)

### Adding Events from Calendar

- Clicking on an empty date (no events) in the future shows an "Add Event" option
- Clicking it opens the add entry form (same form as manage entries) pre-filled with the clicked date
- The user can create a one-time event or a new recurring pattern starting from that date
- The new entry immediately appears in the projection

### Data Model for Overrides

Create an `event_overrides` table:
- id
- source_type: 'detected_pattern' or 'manual_entry'
- source_id: ID of the detected pattern or manual entry
- override_type: 'edit_single', 'edit_future', 'skip_single', 'end_future', 'delete_all'
- override_date: the specific date this override applies to
- override_amount: new amount (for edit overrides, null for deletes)
- created_at

The projection engine checks this table when building the event list:
- Before adding an event, check if an override exists for that source + date
- If skip_single: exclude this one event
- If edit_single: use the override amount for this one event
- If edit_future: use the override amount for this and all subsequent events
- If end_future: exclude this and all subsequent events
- If delete_all: exclude all events from this source

### Sync with Manage Entries Tab

- Any changes made via the calendar must be reflected in the manage entries tab and vice versa
- "Convert to manual entry" creates a real manual entry visible in manage entries
- "Delete all" on a detected pattern adds it to a suppression list so it does not reappear as a suggestion
- Editing a manual entry from the calendar updates the same database record that manage entries uses

### Tests

- U105: "Edit this one" creates a single-date override, other dates unaffected
- U106: "Edit this and all future" updates amount from the override date forward
- U107: "Delete this one" skips a single occurrence, others remain
- U108: "Delete all future" stops the pattern from the specified date forward
- U109: "Delete all" removes the pattern entirely from projections
- U110: "Convert to manual entry" creates a manual entry and suppresses the detected pattern
- U111: Adding an event from calendar creates the correct entry (one-time or recurring)
- U112: Calendar edits sync with manage entries tab (changes visible in both places)
- U113: Past date events are read-only (no edit/delete options shown)
- SS013: Full interaction test -- edit, skip, end, and delete events from calendar, verify projection updates correctly after each operation

### Verification

- Restart the app
- Go to projection calendar, click a future date with events
- Click on a projected paycheck, verify the context menu appears with all options
- "Edit this one" -- change amount, verify only that date changes, next paycheck is original amount
- "Delete this one" -- verify that date's paycheck disappears, next paycheck still there
- Go to manage entries, verify changes are reflected
- Click an empty future date, add a one-time expense, verify it appears in the projection
- Click a past date, verify events are read-only

---

## General Rules

- **Complete each phase fully before starting the next.** All tests must pass.
- **Restart the Electron app after every phase.** Kill the dev server, rebuild, relaunch, verify visually.
- **Phase 16 is tiny.** Should be quick. Do not overthink it.
- **Phase 17 is a fundamental design change.** The projection engine must only use checking account transactions after this phase. Verify thoroughly.
- **Phases 18 and 19 are the core rewrite.** These must be rock solid. The math must be perfect. Run every test.
- **Phases 20 and 21 are UI only.** No business logic changes, just displaying what Phases 18/19 produce.
- **Phase 22 is the most complex UI phase.** The Teams-style interaction and the override data model need careful implementation.
- **Run ALL projection tests after every phase, not just the new ones.** A fix in one phase must not break another.
- **Ask before installing packages.**
