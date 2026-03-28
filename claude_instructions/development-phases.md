# Development Phases

> **Audience:** Claude Code and Engineering Team
> **Scope:** Defines the phased build plan for CashPulse. Each phase produces a working, testable increment. Claude Code should complete one phase fully (including tests) before starting the next.

---

## Phase Overview

| Phase | Focus | Outcome |
|-------|-------|---------|
| 1 | Project scaffold, Electron shell, database, auth | App launches, user can sign in, encrypted DB works, nav shell renders |
| 2 | Hosted backend, Plaid integration, transaction sync | User can link a bank account and pull transactions into local storage |
| 3 | Spending dashboard | User sees charts and tables of their spending by category, merchant, month |
| 4 | Projection engine and calendar | User picks a future date and sees projected balances with color-coded warnings |
| 5 | Polish, packaging, and distribution | Installable .dmg/.exe with auto-update, security hardening, final UX pass |

---

## Phase 1: Foundation

### Goal

A working Electron app that launches, shows a login screen, authenticates via Firebase, creates an encrypted SQLite database, and renders a navigation shell with placeholder pages. Nothing connects to banks yet. This phase proves the core infrastructure works end to end.

### What Claude Code Builds

**Electron app scaffold:**
- Initialize `electron-app/` with electron-vite, React renderer, CommonJS main process
- Create the `.gitignore` file at the project root using the exact contents specified in project-structure.md
- `main.js` creates the BrowserWindow with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`
- Preload script with `contextBridge.exposeInMainWorld()` exposing an initial minimal API
- Self-signed HTTPS certificates generated and stored in `config/certs/`

**Database module (`src/main/modules/database_access/`):**
- SQLCipher connection initialization
- On first launch: generate a random 256-bit encryption key via `crypto.randomBytes(32)`, store it with `safeStorage.encryptString()`, create the encrypted database
- On subsequent launches: retrieve the key from the credential store, open the database
- Schema migration system (versioned migrations table, apply unapplied migrations in order on startup)
- Initial migration: create the base tables (accounts, transactions, settings, migrations)
- Query wrapper that returns consistent `{ result: 'SUCCESS', data: [...] }` or `{ result: 'ERROR', message: '...' }` format

**Credential store module (`src/main/modules/credential_store/`):**
- Wrapper around Electron `safeStorage` for storing/retrieving encrypted strings
- Functions for storing and retrieving the database key, Plaid tokens (used in later phases), and the Firebase refresh token

**Firebase Authentication:**
- Firebase Auth SDK initialized in the renderer process
- Login page with email/password form and "Sign in with Google" button
- On successful login: store Firebase refresh token via IPC to the credential store
- On app launch: check for existing refresh token, auto-login if valid, show login screen if not
- Auth state communicated to main process via IPC

**Auto-lock:**
- Track mouse movement, keyboard input, and clicks in the renderer
- After the configured timeout (default 5 minutes), send a lock event to the main process
- Main process clears any sensitive data held in memory for the renderer
- Renderer shows a lock screen requiring re-authentication
- Timeout value stored in the settings table and configurable

**Navigation shell:**
- React Router with four routes: Spending Dashboard, Projection Calendar, Accounts, Settings
- Left sidebar or top nav with links to each route
- Each page is a placeholder component that just renders its name
- Dark mode styling applied globally

**Settings page (partial):**
- Auto-lock timeout setting (functional, reads/writes to DB)
- Projection threshold setting (stored in DB, used in Phase 4)
- Placeholder sections for account management, merchant overrides, etc.

**Hosted backend scaffold:**
- Initialize `hosted-backend/` with Express
- `server.js` with middleware stack: helmet, CORS, rate limiter, Firebase auth middleware, JSON parser, dynamic endpoint loading, error handler
- Firebase auth middleware that validates ID tokens and sets `req['validated_user_id']`
- Health check endpoint (`endpoint_health.js`)
- Graceful shutdown via POST /shutdown endpoint
- Start/stop scripts in `bin/`

### Environment Setup

**The engineer is responsible for:**
- Creating a Firebase project and enabling Email/Password + Google Sign-In providers in the Firebase console
- Creating a `.env` file in `hosted-backend/` with Firebase project credentials
- Creating a `.env` file in `electron-app/` with the Firebase web config values

**Claude Code should create `.env.example` files** in both `electron-app/` and `hosted-backend/` showing the required variable names (without real values) so the engineer knows what to fill in:

```
# electron-app/.env.example
FIREBASE_API_KEY=
FIREBASE_AUTH_DOMAIN=
FIREBASE_PROJECT_ID=
```

```
# hosted-backend/.env.example
FIREBASE_PROJECT_ID=
FIREBASE_SERVICE_ACCOUNT_KEY_PATH=
PLAID_CLIENT_ID=
PLAID_SECRET=
PLAID_ENV=sandbox
```

### Plaid Configuration Note

The engineer's Plaid account is currently on the **Sandbox** environment. Sandbox connects only to fake test institutions with fake data, which is correct for development. The `PLAID_ENV` value in `.env` controls which environment the app uses. The engineer will swap `PLAID_SECRET` and `PLAID_ENV` to `development` when ready to test with real banks. Claude Code should never modify `.env` files or assume which Plaid environment is active. Always read `process.env['PLAID_ENV']` at runtime.

Plaid provides separate secret keys for each environment (sandbox, development, production). The code does not change between environments; only the `.env` values change.

### Tests to Write

- U001: database_access module -- create database, run migration, insert/query/verify
- U002: credential_store module -- store a value, retrieve it, verify match
- U003: Firebase auth middleware (hosted backend) -- mock valid token, mock expired token, mock missing token
- U004: Settings read/write -- store a setting, retrieve it, update it, verify
- SS001: Auth flow -- login sets refresh token in credential store, app restart retrieves it, auto-lock clears renderer data

### Definition of Done

- `npm run dev` (or equivalent) launches the Electron app
- Login screen appears, user can create account or sign in with Google
- After login, navigation shell renders with four nav items, dark mode
- Clicking each nav item shows the placeholder page
- After 5 minutes of inactivity, app locks and requires re-auth
- Hosted backend starts, health check returns 200, Firebase auth middleware rejects bad tokens
- All Phase 1 tests pass
- `test_catalog.md` is up to date

---

## Phase 2: Plaid Integration and Transaction Sync

### Goal

User can link bank accounts through Plaid Link and pull transaction + balance data into the local encrypted database. The Accounts page becomes functional. No visualization yet, but the data pipeline works end to end.

### What Claude Code Builds

**Provider abstraction layer (`src/main/subsystems/plaid_integration/`):**
- Provider interface functions: `createProviderLinkToken`, `exchangeProviderToken`, `fetchProviderTransactions`, `fetchProviderBalances`
- Plaid-specific implementation behind the interface
- Plaid Link integration in the renderer (Plaid's drop-in React component)

**Hosted backend Plaid endpoints (`endpoint_plaid.js`):**
- `POST /createLinkToken` -- creates a Plaid Link token for the authenticated user
- `POST /exchangeToken` -- exchanges a public token for an access token after Link completes
- `POST /getTransactions` -- fetches transactions from Plaid using the access token
- `POST /getBalances` -- fetches current balances from Plaid using the access token

**Transaction storage:**
- Database migration: add any additional columns needed for Plaid data (plaid_transaction_id, plaid_account_id, etc.)
- Sync logic: fetch transactions since last sync cursor, deduplicate, store in SQLCipher database
- Store Plaid access tokens in the OS credential store (one per linked institution)

**Accounts page (functional):**
- "Link Account" button that opens Plaid Link
- List of linked accounts with institution name, account name, last four digits, current balance
- Ability to unlink an account (revoke Plaid token, delete local data for that account)
- Manual "Refresh" button that triggers a full sync of all linked accounts
- Sync on app launch (after authentication)

**Merchant normalization module (`src/main/modules/merchant_normalizer/`):**
- Normalize merchant names on ingest (when transactions are stored)
- Use Plaid's `merchant_name` field when available
- Pattern-matching fallback for common merchants (Amazon, DoorDash, Uber, etc.)
- Store normalization overrides in the database for user corrections

### Tests to Write

- U005: Provider abstraction -- mock Plaid responses, verify interface functions return normalized data
- U006: Merchant normalizer -- test known patterns (DoorDash variants, Amazon variants, Uber variants), test unknown merchant passthrough, test user override
- U007: Transaction deduplication -- insert same transaction twice, verify only one stored
- SS002: Full sync flow -- mock Plaid API, link account, sync transactions, verify stored in DB with normalized merchants

### Definition of Done

- User can click "Link Account" and complete Plaid Link flow (with sandbox test bank)
- Linked accounts appear on the Accounts page with balances
- Transactions sync into the local database on link and on manual refresh
- Merchant names are normalized on storage
- Unlinking an account removes its data and revokes the token
- All Phase 2 tests pass

---

## Phase 3: Spending Dashboard

### Goal

User can view their spending data through interactive charts and tables, filtered by date range, account, category, and merchant. The Spending Dashboard page becomes fully functional.

### What Claude Code Builds

**Spending Dashboard page (`SpendingDashboard.jsx`):**
- Date range picker (default: last 12 months)
- Filter controls: by account, by category, by merchant
- All filters apply across all visualizations simultaneously

**Visualizations:**
- Pie/donut chart: spending by category for the selected period
- Pie/donut chart: spending by merchant for the selected period
- Bar chart: monthly spending totals (month-over-month trend)
- Clicking a chart segment (pie slice, bar) drills down to show the underlying transactions

**Transaction data table:**
- Sortable columns: date, merchant, category, amount, account
- Filterable (same filters as charts)
- Shows individual transactions
- Inline editing: click a merchant name or category to override it
- Overrides persist and apply to future transactions from the same source

**Data aggregation (main process):**
- IPC handlers that query the database and return aggregated data
- Group by category, group by merchant, group by month, group by year
- All aggregation happens in the main process against SQLite, not in the renderer

**Category and merchant override system:**
- Database table for overrides (original value -> user-chosen value)
- When user changes a merchant or category on a transaction, store the override
- On future transactions from the same raw merchant/category, apply the override automatically

**Settings page additions:**
- Merchant overrides: view and edit all stored merchant name overrides
- Category overrides: view and edit all stored category overrides

### Tests to Write

- U008: Aggregation queries -- verify group-by-category, group-by-merchant, group-by-month return correct totals
- U009: Category/merchant override -- set override, verify new transactions use it, verify editing override updates future behavior
- U010: Date range filtering -- verify transactions outside range are excluded
- SS003: Spending dashboard data flow -- seed DB with test transactions, request aggregated data via IPC, verify all chart data shapes are correct

### Definition of Done

- Spending Dashboard shows pie charts for category and merchant, bar chart for monthly trends
- All charts respond to date range and filter changes
- Clicking a chart segment shows the relevant transactions
- User can re-categorize and rename merchants inline, overrides persist
- Settings page shows override management
- All Phase 3 tests pass

---

## Phase 4: Projection Engine and Calendar

### Goal

User can view a calendar, click a future date, and see projected checking account balances with a ledger of projected events. Red and yellow warnings flag potential problems.

### What Claude Code Builds

**Recurring detector module (`src/main/modules/recurring_detector/`):**
- Scan transaction history to identify recurring patterns
- Detect bi-weekly paycheck deposits: which accounts, typical amounts, pay schedule
- Detect monthly credit card payments: which checking account pays each card, payment dates
- Detect other recurring expenses hitting checking directly (rent, utilities via direct debit)
- Handle amount variations by using rolling averages
- Store detected patterns in the database for use by the projection engine
- Re-run detection on each sync (new transactions may refine patterns)

**Projection engine subsystem (`src/main/subsystems/projection_engine/`):**
- Input: target date, current checking balances, detected recurring patterns, statement balances
- Walk forward day by day from today to target date
- Apply paycheck deposits on projected pay dates
- Apply credit card payments on projected payment dates
  - Use actual statement balance if the statement period has closed
  - Use average of last 3 months if the statement period has not closed
  - Label each line item as "Actual" or "Projected"
- Apply other detected recurring expenses
- Track running balance per checking account
- Flag any date where a balance goes below $0 (red) or below the configurable threshold (yellow)
- Return the full ledger and summary for the renderer to display

**Projection Calendar page (`ProjectionCalendar.jsx`):**
- Calendar grid showing the current month and ability to navigate to future months
- Calendar dates show color indicators: red dot if overdraw projected, yellow dot if below threshold
- Clicking a date shows:
  - Projected balance for each checking account individually with labels
  - Ledger breakdown: every projected event from today to that date with date, description, amount, running balance, account, and actual/projected label
  - Warning messages if red or yellow thresholds are hit, explaining which account and when

**Settings page additions:**
- Pay schedule override: view auto-detected schedule, allow manual correction
- Credit card payment date override: view auto-detected dates, allow manual correction
- Projection threshold: already built in Phase 1, but verify it integrates with the projection engine

### Tests to Write

- U011: Recurring detector -- paychecks (bi-weekly deposits detected), CC payments (monthly outflows detected), amount variation handling, gap handling
- U012: Projection engine -- single account basic projection, multiple accounts, actual vs. projected statement balance, red flag triggered, yellow flag triggered
- U013: Projection edge cases -- target date falls on payday, target date falls on CC payment date, multiple CC payments same day, projection with no detected patterns
- U014: Recurring detector -- recurring checking expenses (rent/utilities) detection
- SS004: Full projection flow -- seed DB with realistic transaction history, run detection, calculate projection for 60 days out, verify ledger accuracy

### Definition of Done

- Recurring detector correctly identifies paychecks, CC payments, and recurring expenses from test data
- Calendar shows color-coded dates for warning states
- Clicking a future date shows per-account projected balances and the full ledger
- Each ledger item is labeled "Actual" or "Projected"
- Red and yellow warnings display with clear explanations
- Settings page allows override of detected schedules
- All Phase 4 tests pass

---

## Phase 5: Polish, Packaging, and Distribution

### Goal

The app is installable on macOS and Windows, auto-updates work, security is hardened for real-world use, and the UX is polished for non-technical users (friends and family).

### What Claude Code Builds

**Electron packaging:**
- Configure electron-builder for macOS (.dmg) and Windows (.exe / NSIS installer)
- App icon and branding
- Include instructions file for macOS Gatekeeper bypass (right-click, Open)
- Verify the packaged app starts correctly, database initializes, and all features work

**Auto-update:**
- Configure electron-updater to check GitHub Releases for new versions
- On update available: notify user, download in background, install on next launch
- Verify update flow works with a test release

**Security hardening:**
- Audit all log statements: remove any that could log sensitive data in production
- Verify `contextIsolation`, `sandbox`, and `nodeIntegration` settings are correct in the packaged build
- Verify all IPC handlers validate their inputs
- Verify the preload script exposes only the intended API surface
- Verify HTTPS is enforced on all network calls
- Verify rate limiting works on the hosted backend
- Verify CORS is restricted to the Electron app origin on the hosted backend

**Hosted backend deployment:**
- Deployment configuration for Render free tier (or equivalent)
- Environment variable documentation for production deployment
- Health check endpoint for Render's monitoring

**UX polish:**
- Loading states on all data fetches (sync, chart rendering, projection calculation)
- Error states with user-friendly messages (sync failed, auth expired, etc.)
- Empty states (no accounts linked yet, no transactions yet)
- Responsive layout adjustments
- Consistent dark mode styling across all pages
- Smooth transitions between pages and states

**Sync-on-launch UX:**
- On app launch after auth, automatically sync all linked accounts
- Show a progress indicator during sync
- If sync fails (network error, token expired), show a clear message and allow retry

### Tests to Write

- FS001: Full user journey -- launch app, log in, link account (sandbox), view spending dashboard, check projection calendar, adjust settings
- FS002: Auto-lock flow -- log in, wait for timeout, verify lock screen appears, re-auth, verify data reloads
- U015: Security audit -- verify no sensitive data in log output, verify IPC input validation on all handlers
- SS005: Sync failure handling -- mock network error during Plaid sync, verify app handles gracefully

### Definition of Done

- macOS .dmg and Windows .exe install and launch correctly
- App auto-checks for updates from GitHub Releases
- All security hardening checks pass
- Hosted backend is deployed and accessible
- Non-technical user can install the app, create an account, link a bank, and use all features without guidance (beyond Gatekeeper bypass on Mac)
- All tests pass across all phases
- `test_catalog.md` is complete and current

---

## General Phase Rules

- **Complete each phase fully before starting the next.** This includes all tests passing and `test_catalog.md` being updated.
- **Each phase should be a working, demonstrable increment.** After Phase 1, the app launches and authenticates. After Phase 2, it syncs bank data. And so on.
- **Do not skip ahead.** If a Phase 3 task requires something not built in Phase 2, go back and build it in Phase 2 first.
- **The engineer controls phase transitions.** Claude Code does not start the next phase until the engineer says the current phase is complete and approved.
- **Ask before installing packages.** At the start of each phase, Claude Code should present the list of npm packages needed for that phase and get engineer approval before installing.
