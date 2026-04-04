# Development Phases: Update 2

> **Audience:** Claude Code and Engineering Team
> **Scope:** Phased plan for the second major update to CashPulse. Covers bug fixes, projection engine improvements, manual entry system, and UI/UX overhaul. Each phase must be fully tested before moving to the next.

---

## Phase Overview

| Phase | Focus | Outcome |
|-------|-------|---------|
| 6 | Data layer bug fixes | Full transaction history with proper categories and account names |
| 7 | Manual entry system | User can add/edit income, recurring bills, and one-time payments |
| 8 | Projection engine rebuild | Accurate projections using manual entries + auto-detected patterns |
| 9 | UI/UX overhaul and dashboard | Polished interface with a financial snapshot home page |

---

## Phase 6: Data Layer Bug Fixes

### Goal

Fix the foundational data issues that break downstream features. After this phase, the app pulls full transaction history with correct categories and readable account names.

### Bug 1: Categories Showing as "Unknown"

**Problem:** All transaction categories display as "Unknown" even though Plaid provides categorization data with every transaction.

**Root Cause (likely):** The transaction sync is not reading or storing Plaid's category fields. Plaid provides two category systems:
- `category` (legacy, array of strings like `["Food and Drink", "Restaurants"]`)
- `personal_finance_category` (newer, structured object with `primary` and `detailed` fields like `{ primary: "FOOD_AND_DRINK", detailed: "FOOD_AND_DRINK_RESTAURANTS" }`)

The app should use `personal_finance_category` as the primary source, falling back to the legacy `category` field if the newer one is not present.

**Fix:**
- Update the transaction sync logic to extract and store the category from Plaid's response
- The `personal_finance_category.primary` field should map to the stored category (convert from SCREAMING_SNAKE_CASE to readable format: "FOOD_AND_DRINK" becomes "Food & Drink")
- Store the `personal_finance_category.detailed` field as a subcategory for potential future use
- Backfill: after fixing the sync, re-sync all existing transactions to populate their categories. Do NOT delete and re-pull. Update the existing records in place to preserve any user overrides.
- Verify that user category overrides still take precedence over Plaid categories

**Test Requirements:**
- U016: Verify category extraction from Plaid response (both `personal_finance_category` and legacy `category` fallback)
- U017: Verify category formatting (SCREAMING_SNAKE_CASE to readable)
- U018: Verify backfill updates categories without destroying user overrides

### Bug 2: Limited Transaction History (Only Feb/Mar Data)

**Problem:** The app only shows February and March 2026 transactions despite the user having years of transaction history at their banks.

**Root Cause (likely):** The Plaid sync is using a short default date range (possibly 30 or 60 days) instead of requesting maximum history. Plaid's Transactions API can return up to 24 months of history on the first sync.

**Fix:**
- On initial sync (first time linking an account), request the maximum date range Plaid allows. Use a start date of 24 months ago from today.
- On subsequent syncs (manual refresh or app launch), use the Plaid sync cursor or the date of the most recent stored transaction as the start date. Only pull new transactions, not the full history again.
- If using Plaid's `/transactions/sync` endpoint (cursor-based), make sure the initial call passes no cursor so Plaid returns the full history. Then store the cursor for incremental syncs.
- If using Plaid's `/transactions/get` endpoint (date-based), paginate through all available results. Plaid returns max 500 per call. Loop until all pages are fetched.
- After fixing, prompt the user to re-sync their accounts to pull full history (or trigger it automatically on next app launch).

**Test Requirements:**
- U019: Verify initial sync requests max date range
- U020: Verify incremental sync only fetches new transactions (no duplicates)
- U021: Verify pagination handles accounts with 500+ transactions

### Bug 3: Account Names Displaying as Raw IDs

**Problem:** Account names display as "ins_56 -- CREDIT CARD" instead of readable names like "Chase Sapphire" or "BOA Checking."

**Fix:**
- When storing account metadata, use Plaid's `official_name` field (e.g., "Sapphire Preferred") or `name` field (e.g., "Plaid Checking") for the display name
- Prepend the institution name (from Plaid's institution metadata) so the display reads: "Chase -- Sapphire Preferred" or "Bank of America -- Advantage Checking"
- Allow users to set custom display names for accounts in the Accounts page or Settings (stored in the database, overrides the Plaid-provided name)
- Update all UI references (spending dashboard, transaction table, projection calendar) to use the display name

**Test Requirements:**
- U022: Verify account display names use institution + account name format
- U023: Verify custom display name overrides persist and display correctly

### Bug 4: Amount Column Alignment

**Problem:** The amount column in the transaction table is right-aligned or left-aligned inconsistently. Should be center-aligned.

**Fix:**
- Center-align the amount column in the transaction data table CSS
- Also verify that amounts are consistently formatted: negative for debits (spending), positive for credits (refunds, deposits), with proper currency formatting ($X,XXX.XX)

This is a one-line CSS fix but verify the formatting while touching it.

### Definition of Done

- Full transaction history (up to 24 months) syncs from all linked accounts
- All transactions display correct Plaid categories (not "Unknown")
- Account names display as "Institution -- Account Name" format
- Amount column is center-aligned and consistently formatted
- User category overrides are preserved through the backfill
- Pattern detection now has enough data to work (verified in Phase 8)
- All Phase 6 tests pass

---

## Phase 7: Manual Entry System

### Goal

Build a system for the user to manually enter income sources, recurring bills, and one-time payments. These entries become the primary data source for projections in Phase 8.

### What Claude Code Builds

**Database schema additions:**
- `manual_entries` table with columns: id, entry_type (income/expense), description, amount, frequency (one-time/weekly/bi-weekly/monthly/yearly), day_of_month or day_of_week (for scheduling), start_date, end_date (null for ongoing), source_account_id (which checking account it affects), is_active, created_at, updated_at
- Migration to add this table

**Manual entry UI (new section in the Projection Calendar page or a dedicated sub-tab):**

**Income entries:**
- "Add Income" form with fields: description (e.g., "Paycheck"), amount, frequency (bi-weekly, monthly, etc.), next occurrence date, which checking account it deposits into
- For bi-weekly: select the day of week (e.g., "Every other Friday") and the next pay date so the app can calculate future occurrences
- For monthly: select the day of month (e.g., "1st", "15th")
- List of all income entries with ability to edit, deactivate, or delete

**Expense entries (recurring):**
- "Add Recurring Payment" form with fields: description (e.g., "Rent", "Netflix", "Chase CC Payment"), amount, frequency (monthly, yearly, etc.), day of month, which checking account it comes from
- A "recurring" checkbox that is checked by default. Unchecking it makes it a one-time payment.
- For credit card payments specifically: option to link it to a specific credit card account so the projection can use actual/estimated statement balances instead of a fixed amount
- List of all recurring entries with ability to edit, deactivate, or delete

**One-time entries:**
- Same form as recurring but with the recurring checkbox unchecked
- Only requires: description, amount, date, which checking account
- These are for things like "vacation flight on April 15" or "tax payment on April 18"

**Auto-detection suggestions:**
- When the user opens the manual entry section, show a "Suggested Entries" panel
- Run the recurring detector on the full transaction history and present detected patterns as suggestions
- Each suggestion has an "Add" button that pre-fills the manual entry form with the detected values
- The user reviews, adjusts if needed, and confirms
- This replaces the old approach of auto-detection feeding directly into projections. Now auto-detection is a suggestion engine, not the source of truth.

**Calendar integration:**
- All manual entries (income and expenses) should display on the projection calendar as icons or markers on their scheduled dates
- Income entries show as green markers, expense entries show as red markers
- Clicking a date still shows the projection details, now including manual entries in the ledger

### Test Requirements

- U024: Manual entry CRUD (create, read, update, delete) for income entries
- U025: Manual entry CRUD for recurring expense entries
- U026: Manual entry CRUD for one-time expense entries
- U027: Bi-weekly frequency calculation (given a start date and "every other Friday", verify the next 10 occurrence dates are correct)
- U028: Monthly frequency calculation (given day of month, verify correct dates including months with fewer days)
- U029: Deactivating an entry excludes it from future projections but preserves the record
- U030: Recurring detector suggestion generation (given test transaction history, verify it suggests reasonable entries)
- SS006: Manual entry full flow -- create entries of each type, verify they appear in the entry list and on the calendar

### Definition of Done

- User can add, edit, deactivate, and delete income entries with various frequencies
- User can add recurring and one-time expense entries
- Credit card payment entries can optionally link to a CC account for statement-based amounts
- Auto-detected patterns appear as suggestions that the user can accept or ignore
- Manual entries display on the calendar as colored markers
- All Phase 7 tests pass

---

## Phase 8: Projection Engine Rebuild

### Goal

Rebuild the projection engine to use manual entries as its primary data source, produce accurate day-by-day projections, and clearly distinguish actual vs. projected amounts. This is the most important feature of the app and must be heavily tested.

### What Claude Code Builds

**Projection engine rewrite (`projection_engine.js`):**

The projection engine takes a target date and calculates what each checking account balance will be on that date. The calculation must be deterministic and auditable.

**Input data (gathered from database):**
1. Current balance of each checking account (from last Plaid sync)
2. All active manual income entries
3. All active manual expense entries (recurring and one-time)
4. For CC payment entries linked to a credit card account: the latest statement balance or average of last 3 months

**Calculation steps:**
1. Start with the current balance of each checking account as of today
2. Generate a list of all projected events between today and the target date:
   - Income deposits: expand each income entry's frequency into specific dates
   - Recurring expenses: expand each expense entry's frequency into specific dates
   - One-time expenses: include if their date falls within the range
   - CC payments: on each projected payment date, determine the amount:
     - If the statement period for that CC has closed and we have the actual statement balance in our transaction data, use the actual amount. Label as "Actual."
     - If the statement period has NOT closed, use the average of the last 3 months of statement balances for that card. Label as "Projected."
3. Sort all projected events by date
4. Walk through events in date order, applying each to the appropriate checking account's running balance
5. At each step, check if any account drops below $0 (red flag) or below the configured threshold (yellow flag)
6. Return the full ledger and per-account final balances

**Projection response format:**
```
{
    result: 'SUCCESS',
    accounts: [
        {
            account_id: '...',
            display_name: 'BOA -- Advantage Checking',
            starting_balance: 4200.00,
            ending_balance: 2950.00,
            flag: 'none' | 'yellow' | 'red',
            flag_date: null | '2026-04-10',
            flag_message: null | 'Balance drops to -$200 on April 10 after Chase CC payment'
        }
    ],
    ledger: [
        {
            date: '2026-04-04',
            description: 'Paycheck',
            amount: 1500.00,
            account_display_name: 'BOA -- Advantage Checking',
            running_balance: 5700.00,
            amount_type: 'Actual',
            entry_type: 'income',
            source: 'manual'
        },
        {
            date: '2026-04-10',
            description: 'Chase CC Payment',
            amount: -1800.00,
            account_display_name: 'BOA -- Advantage Checking',
            running_balance: 3900.00,
            amount_type: 'Projected',
            entry_type: 'expense',
            source: 'manual_linked_cc'
        }
    ],
    warnings: [
        {
            type: 'red',
            account: 'BOA -- Advantage Checking',
            date: '2026-04-10',
            balance: -200.00,
            message: 'Account will overdraw by $200 after Chase CC payment on April 10'
        }
    ]
}
```

**Calendar UI updates:**
- Dates with projected events show markers (green for income, red for expenses)
- Dates that trigger red/yellow flags show the corresponding colored border or background
- Clicking a date opens a detail panel showing:
  - Per-account projected balances with labels
  - The full ledger from today to that date
  - Each line item labeled "Actual" or "Projected"
  - Warning messages if any flags are triggered
- The user should be able to scan the calendar visually and immediately see problem dates without clicking

**Edge cases that MUST be handled:**
- Target date is today (projection should just show current balances)
- Target date is tomorrow (one day of events)
- Multiple events on the same day (paycheck and CC payment on the same day -- order matters: income first, then expenses)
- A CC payment entry linked to a card with zero statement history (use the manual fixed amount instead)
- No manual entries exist (show current balances with no events)
- An account goes red mid-range but recovers by the target date (still flag the red date)
- Leap year dates (Feb 29)
- Monthly payment on the 31st in a month with 30 days (should fall on the 30th)

### Test Requirements

**These tests are critical. The projection engine handles money. Incorrect projections could cause the user to overdraw their real bank accounts.**

- U031: Single checking account, single bi-weekly paycheck, no expenses -- verify balance increases correctly over 60 days
- U032: Single checking account, single paycheck, single monthly CC payment (actual statement balance) -- verify correct deduction
- U033: Single checking account, single paycheck, single monthly CC payment (projected average) -- verify average calculation and "Projected" label
- U034: Two checking accounts with different income sources and different CC payments -- verify account isolation
- U035: Projection that triggers red flag -- verify flag is raised on the correct date with correct message
- U036: Projection that triggers yellow flag -- verify threshold check works with custom threshold value
- U037: Account goes red mid-range but recovers -- verify red flag still raised for the interim date
- U038: Multiple events on the same day -- verify income is applied before expenses
- U039: Monthly payment on the 31st in a 30-day month -- verify date adjustment
- U040: One-time expense included in projection -- verify it appears once and only once
- U041: Deactivated manual entry excluded from projection -- verify it does not appear
- U042: Mixed actual and projected CC payments in the same projection -- verify each is labeled correctly
- U043: No manual entries -- verify projection returns current balances with empty ledger
- U044: CC payment entry linked to a card with no statement history -- verify fallback to fixed amount
- SS007: Full projection integration test -- seed database with realistic data (2 checking accounts, 3 CCs, paycheck, rent, subscriptions), calculate 90-day projection, verify every ledger entry and all flag states

### Definition of Done

- Projection engine produces correct, auditable results for all test scenarios
- Calendar shows visual indicators for projected events and warning states
- Clicking a date shows per-account balances, full ledger, and warnings
- All amounts labeled "Actual" or "Projected" correctly
- All Phase 8 tests pass with ZERO failures (this is money logic, no tolerance for bugs)

---

## Phase 9: UI/UX Overhaul and Dashboard

### Goal

Transform the app from a functional prototype into a polished financial tool. Add a dashboard home page and apply proper finance-app design patterns.

### What Claude Code Builds

**Dashboard home page (new page, becomes the default landing page):**
- **Total checking balance:** Sum of all checking account balances, prominently displayed
- **Total credit card debt:** Sum of all credit card balances (as a negative number or "Amount Owed")
- **Net position:** Checking minus CC debt
- **Next payday:** Date and amount from the next upcoming income entry
- **Next payment:** Date, amount, and description of the next upcoming expense entry
- **Quick alerts:** If any projection flags exist within the next 30 days, show them prominently
- **Recent transactions:** Last 5-10 transactions across all accounts as a quick-glance list

**UI/UX improvements across all pages:**

The current UI is monotone dark blue. Finance apps typically use:
- A dark background with clear visual hierarchy through contrast (not just different shades of the same blue)
- Green for income/positive, red for expenses/negative, yellow/amber for warnings
- Card-based layouts for distinct data sections (balance cards, chart cards, table cards)
- Subtle borders or shadows to separate content areas
- Clear typography hierarchy: large bold numbers for balances, medium for headers, smaller for details
- Consistent spacing and alignment throughout

**Specific improvements:**
- **Color coding:** Income/deposits always green, expenses/debits always red, warnings amber/yellow. Apply this consistently in all charts, tables, calendar markers, and the dashboard.
- **Balance cards:** Each checking account and credit card gets a card-style display with the account name, institution logo or icon, and current balance. Use in both the dashboard and accounts page.
- **Chart improvements:** The pie/donut charts should use a varied color palette (not all the same shade of blue). Each category gets a distinct color. Add hover tooltips showing exact amounts and percentages.
- **Transaction table improvements:** Alternate row shading for readability. Subtle color tint on the amount (green for credits, red for debits). Better column sizing so account names are not cut off.
- **Calendar improvements:** Cleaner date grid. Today's date highlighted. Projected event markers should be small dots or icons, not overwhelming. Color-coded borders on dates with warnings.
- **Navigation:** If using a sidebar, add icons next to each nav item. Highlight the active page clearly. Consider adding the total checking balance in the sidebar as a persistent quick-reference.
- **Loading and empty states:** Skeleton loaders instead of blank screens while data loads. Friendly empty states with clear calls to action ("Link your first account to get started", "Add your income to enable projections").
- **Responsive spacing:** Ensure the app looks good at different window sizes. Electron windows can be resized and the layout should not break.

**Settings page cleanup:**
- Organize settings into clear sections with headers
- Each section in a card-style container
- Form inputs styled consistently

### Test Requirements

- FS003: Visual regression -- launch app, navigate to each page, verify no layout breaks, no missing data, no cut-off text
- FS004: Dashboard accuracy -- verify dashboard numbers match the actual data in the database (total balances, next payment date, etc.)
- SS008: Color coding consistency -- verify green/red/yellow are applied correctly across dashboard, spending charts, transaction table, and calendar
- U045: Dashboard data aggregation -- verify total checking balance, total CC debt, and net position calculations

### Definition of Done

- App opens to a dashboard showing a financial snapshot
- All pages use consistent color coding (green income, red expenses, yellow warnings)
- Charts use varied, distinguishable colors per category
- Transaction table is readable with proper alignment, alternating rows, and colored amounts
- Calendar is clean with clear event markers and warning indicators
- No layout breaks at reasonable window sizes
- Loading and empty states exist on all pages
- All Phase 9 tests pass
- The app looks and feels like a real finance tool, not a prototype

---

## General Phase Rules (same as Update 1)

- **Complete each phase fully before starting the next.** All tests must pass and test_catalog.md must be updated.
- **Each phase should produce a working, demonstrable increment.**
- **Do not skip ahead.** If a Phase 8 task requires something not built in Phase 7, go back and build it first.
- **The engineer controls phase transitions.** Claude Code does not start the next phase until the engineer approves.
- **Ask before installing packages.** Present the list of npm packages needed for each phase and get approval before installing.
- **Projection engine tests have zero tolerance.** All projection-related tests in Phase 8 must pass. This is money logic. A bug in the projection engine could cause the user to make real financial decisions based on incorrect data.
