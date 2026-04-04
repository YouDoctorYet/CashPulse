# Development Phases: Update 4

> **Audience:** Claude Code and Engineering Team
> **Scope:** Bug fixes and feature additions discovered during real-world usage testing after Phase 15.

---

## Phase Overview

| Phase | Focus | Size |
|-------|-------|------|
| 16 | Data layer and projection fixes (4 bugs + 2 implementations) | Medium |

---

## Phase 16: Post-Launch Bug Fixes and Feature Additions

### Bug 1: Cannot Link New Account — "Backend request failed"

**Root Cause:** The hosted backend (`bin/backend_start.sh`) must be running before attempting to link a Plaid account. The Electron app sends requests to `https://localhost:3001` (configured via `BACKEND_URL` env var or default). If the backend is not running, all Plaid-related operations fail with "backend request failed."

**Fix:** No code change needed. This is an operational issue. The hosted backend must be started before linking accounts. Documentation updated.

**Operational Note:** Always run `bash bin/backend_start.sh` before using account linking, sync, or any Plaid-related features.

---

### Bug 2: "Re-sync Full History" Appears Too Fast

**Root Cause:** The resync IS working correctly — it resets all Plaid sync cursors to empty, then re-pulls all transactions from Plaid. However, because `INSERT OR IGNORE` skips transactions that already exist in the database (matched by `plaid_transaction_id`), the operation completes quickly when all transactions are already stored.

**Fix:** Updated `AccountsPage.jsx` to display actual sync counts in the status message: "Full history re-sync complete. X transactions added, Y updated." This gives the user confidence that the sync ran and shows what changed.

**Files Changed:**
- `electron-app/src/renderer/pages/AccountsPage.jsx` — status message now shows added/updated counts from sync result

---

### Bug 3: Cannot Click Past Dates on Projection Calendar

**Root Cause:** The calendar click handler explicitly blocked past and today dates:
- `handleCalendarCellClick` had guard: `if (date_string <= today_string) return;`
- Calendar cells had conditional `onClick`: only attached for future dates
- `getCalendarFlags` skipped past dates with `if (day_string <= today_string) continue;`

**Fix:** 
1. Removed the past-date guard from the click handler — all dates are now clickable
2. Updated `calculateProjection` to handle past dates by querying actual transactions from the `transactions` table and reconstructing historical account balances (current balance + sum of all transactions after target date)
3. Updated `getCalendarFlags` to query actual transaction data for past dates and show income/expense dot indicators
4. Updated calendar UI: past dates show "Transactions on [date]" header, reconstructed balances, and actual transaction ledger

**Balance Reconstruction Formula:** `past_balance = current_balance + SUM(plaid_amounts_after_target_date)` — this works because Plaid amounts are positive for debits (reduce balance) and negative for credits (increase balance).

**Files Changed:**
- `electron-app/src/main/subsystems/projection_engine/projection_engine.js` — past-date branch in `calculateProjection` and `getCalendarFlags`
- `electron-app/src/renderer/pages/ProjectionCalendar.jsx` — removed click restriction, added past-date UI rendering
- `electron-app/src/renderer/styles/global.css` — updated past date cell styling

---

### Bug 4: Pattern Detection Does Not Detect Credit Card Payments

**Root Cause:** The `recurring_detector` module only had two detection functions:
- `detectPaycheckDeposits()` — bi-weekly deposits
- `detectRecurringExpenses()` — monthly recurring debits to merchants

There was no function to detect credit card payments (recurring transfers from checking to pay credit card balances).

**Fix:** Added `detectCreditCardPayments()` function that:
1. Queries positive-amount (debit) transactions from checking/depository accounts
2. Filters using category matching (`CREDIT_CARD`, `LOAN_PAYMENTS`, `Credit Card Payment`) and merchant pattern matching (`AUTOPAY`, `CC PAYMENT`, `CARD PAYMENT`, `STATEMENT PAYMENT`, etc.)
3. Groups by account + merchant to distinguish payments to different credit cards
4. Requires monthly cadence (23-37 day intervals, at least 2 matches)
5. Uses median of last 5 amounts as the typical amount
6. Creates patterns with `pattern_type: 'cc_payment'`

Also added `cc_payment` type handling to `patternMatchesManualEntry()` in the projection engine (maps to `expense` entry type).

**Files Changed:**
- `electron-app/src/main/modules/recurring_detector/recurring_detector.js` — added `isCreditCardPaymentCategory`, `isCreditCardPaymentMerchant`, `buildCcPaymentDescription`, `detectCreditCardPayments`; integrated into `detectRecurringPatterns`
- `electron-app/src/main/subsystems/projection_engine/projection_engine.js` — `cc_payment` handled in `patternMatchesManualEntry`

---

### Implementation 1: New Account Transactions Not Appearing in Projection Calendar

**Root Cause:** After linking a new account and syncing transactions, pattern detection was never triggered automatically. The projection calendar relies on `manual_entries` and `recurring_patterns` for future dates. Without auto-detection, the new account's patterns were never saved to `recurring_patterns`, so the projection showed nothing for the new account.

**Fix:** Added auto-detection of recurring patterns after:
- Successful account linking (`accounts:startHostedLink` handler)
- Sync all accounts (`accounts:syncAll` handler)
- Full history resync (`accounts:backfillData` handler)

Also added CC payment patterns to the `manualEntries:getSuggestions` handler so they appear as manual entry suggestions too.

**Files Changed:**
- `electron-app/src/main/main.js` — passes `recurring_detector` to `registerAccountHandlers`
- `electron-app/src/main/ipc/ipc_accounts.js` — accepts `recurring_detector` parameter; calls `detectRecurringPatterns` after successful link/sync/backfill
- `electron-app/src/main/ipc/ipc_manual_entries.js` — `getSuggestions` now includes CC payment patterns

---

### Implementation 2: Re-detect Patterns Should Not Auto-Save

**Root Cause:** The "Re-detect Patterns" button called `projection:detectAndSave`, which used `detectRecurringPatterns()` — a function that both detects AND upserts patterns directly into the `recurring_patterns` table. The user wanted detected patterns to appear as suggestions first, with an explicit "Add" button to save each one.

**Fix:**
1. Added `detectAllPatterns()` to `recurring_detector` — detect-only, returns pattern array without saving
2. Added `saveDetectedPattern()` to `recurring_detector` — saves a single pattern via upsert
3. Changed `projection:detectAndSave` IPC handler to use `detectAllPatterns` and filter out already-saved patterns, returning only new suggestions
4. Added `projection:saveDetectedPattern` IPC handler for saving individual patterns
5. Added `saveDetectedPattern` to preload API
6. Updated `ProjectionCalendar.jsx`:
   - "Re-detect Patterns" now populates a detected pattern suggestions panel
   - Each suggestion has an "Add" button (saves to `recurring_patterns`) and a "Dismiss" button
   - Suggestions show pattern type, description, amount, and frequency
   - Adding a pattern refreshes calendar flags; dismissing removes it from the list

**Files Changed:**
- `electron-app/src/main/modules/recurring_detector/recurring_detector.js` — added `detectAllPatterns`, `saveDetectedPattern`
- `electron-app/src/main/ipc/ipc_projection.js` — changed `detectAndSave` to return suggestions; added `saveDetectedPattern` handler
- `electron-app/src/preload/preload.js` — added `saveDetectedPattern` API method
- `electron-app/src/renderer/pages/ProjectionCalendar.jsx` — new state for detected pattern suggestions, `handleAddDetectedPattern`, `handleDismissDetectedPattern`, suggestion panel UI

---

### Bug 5: Pattern Detection Misses Most Recurring Expenses (Rent, CC Payments)

**Root Cause:** Three compounding issues in the detection logic:

1. **CC payment detection too narrow**: Only matched 7 merchant patterns (`AUTOPAY`, `CC PAYMENT`, etc.) and 4 category patterns. Real CC payments show up as bank names like "CHASE", "CAPITAL ONE", "CITI" — none of which matched.

2. **Recurring expense detection requires exact merchant match**: `detectRecurringExpenses` groups transactions by `account_id::normalized_merchant_name`. If the same merchant's name varies across transactions, they get split into separate groups each too small to detect.

3. **No fallback for amount-based detection**: If neither merchant-based nor category-based detection catches a pattern, there was no way to detect it.

**Fix (three-pronged):**

1. **Expanded CC merchant patterns**: Added 20+ common bank/CC company names: CHASE, CAPITAL ONE, CITI, DISCOVER, AMEX, WELLS FARGO, BARCLAYS, SYNCHRONY, APPLE CARD, etc. Also added generic patterns like `CARD SERVICES`, `CREDIT CRD`, `ONLINE PAYMENT`.

2. **Expanded CC category matching**: Now also matches `TRANSFER` + `DEBIT` and `TRANSFER` + `ACCOUNT` categories, covering Plaid's `TRANSFER_OUT_ACCOUNT_TRANSFER` categorization.

3. **New `detectLargeRecurringOutflows()` function**: A catch-all detector that finds any monthly outflow >= $50 from checking accounts, regardless of merchant name or category. Groups transactions by amount similarity (±15% tolerance), then checks for monthly cadence (20-40 day intervals). This catches rent, CC payments, and any other large recurring charge even when merchant names are inconsistent.

**Deduplication**: `mergePatterns()` and `isDuplicatePattern()` ensure the same expense isn't detected by both the merchant-based and amount-based detectors. Patterns are considered duplicates if they're on the same account, same type, and amount within ±15%.

**Files Changed:**
- `electron-app/src/main/modules/recurring_detector/recurring_detector.js` — expanded CC patterns, added `detectLargeRecurringOutflows`, `isDuplicatePattern`, `mergePatterns`; updated `detectRecurringPatterns` and `detectAllPatterns`
- `electron-app/src/main/ipc/ipc_manual_entries.js` — `getSuggestions` now includes large outflow patterns with dedup

---

### Bug 6: Projection Calendar Shows Non-Recurring Noise (Venmo, Zelle, Random Purchases)

**Root Cause:** Multiple compounding issues:

1. **Detection thresholds too loose**: `detectCreditCardPayments` only required 2 occurrences and 1 monthly interval match with wide 23-37 day windows. `detectRecurringExpenses` and `detectLargeRecurringOutflows` had similar issues — low minimum occurrences, wide interval windows, and no peer transfer filtering.

2. **Past dates showed ALL transactions**: The `calculateProjection` past-date branch queried all transactions for a given date without filtering. Every Venmo, Zelle, DoorDash, etc. appeared in the ledger alongside actual recurring items.

3. **Calendar flags showed ALL past transactions**: `getCalendarFlags` showed income/expense dots for every transaction on past dates, not just recurring ones.

4. **Stale patterns persisted**: `detectRecurringPatterns` only upserted new patterns but never removed patterns that were no longer detected (e.g., after thresholds were tightened).

**Fix (four-pronged):**

1. **Tightened all detection thresholds**:
   - `detectPaycheckDeposits`: minimum cluster size raised from 2 to 3
   - `detectRecurringExpenses`: added peer transfer filtering, raised min occurrences 2→3, monthly matches 1→2, tightened interval window to 25-35 days, amount consistency range 0.6-1.4→0.8-1.2, consistent count 2→3
   - `detectCreditCardPayments`: raised min occurrences 2→3, monthly matches 1→2, tightened interval to 25-35 days
   - `detectLargeRecurringOutflows`: added peer transfer filtering, raised min amount $50→$100, tightened amount similarity ±15%→±10%, min occurrences 2→3, monthly matches 1→2, interval 25-35 days

2. **Added `isTransactionRecurring()` utility**: Matches a transaction against detected patterns by account, type (income/expense), amount (±30% tolerance), and merchant name/category matching. CC payments matched via category/merchant patterns.

3. **Filtered past dates to recurring-only**: Both `calculateProjection` and `getCalendarFlags` now detect all patterns, then filter past transactions through `isTransactionRecurring` before displaying. Calendar dots and ledger entries only show for recurring items.

4. **Stale pattern purge**: `detectRecurringPatterns` now queries existing patterns after upserting, and deletes any auto-detected patterns (is_user_override=0) that are no longer matched by current detection. This prevents old noisy patterns from persisting.

5. **Updated UI label**: Past dates now show "Recurring Transactions on [date]" instead of "Transactions on [date]".

**Files Changed:**
- `electron-app/src/main/modules/recurring_detector/recurring_detector.js` — tightened all detection thresholds, added `isTransactionRecurring`, exported `isCreditCardPaymentCategory`/`isCreditCardPaymentMerchant`, added stale pattern purge to `detectRecurringPatterns`
- `electron-app/src/main/subsystems/projection_engine/projection_engine.js` — imports `recurring_detector`, filters past-date transactions in `calculateProjection` and `getCalendarFlags` via `isTransactionRecurring`
- `electron-app/src/renderer/pages/ProjectionCalendar.jsx` — past-date label changed to "Recurring Transactions on"

---

## Test Results

All 74 test suites passing, 476 tests total. No regressions.
