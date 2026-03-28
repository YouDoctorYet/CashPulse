# Project Requirements

> **Audience:** Claude Code and Engineering Team
> **Scope:** Complete product specification for the CashPulse personal finance application.

---

## Product Overview

CashPulse is a cross-platform desktop application that connects to a user's bank accounts, visualizes spending data, and projects future checking account balances based on income and credit card payment schedules. It is an Electron app with a React frontend, a bundled Node.js backend, and a small hosted backend for authentication and Plaid token exchange.

**Primary Use Case:** "Will I have enough money in my checking accounts to cover all upcoming payments without overdrawing?"

**Secondary Use Case:** "Where is my money going? Show me spending breakdowns by card, merchant, category, and time period."

This is not a budgeting app. There are no budget-vs-actual views, no savings goals, no spending limits. It is a retrospective spending analyzer and forward-looking cash flow projector.

---

## User Model

- Each user creates their own account (email/password or Google Sign-In via Firebase Auth).
- Each user connects their own bank accounts via Plaid and sees only their own data.
- There is no shared/household view.
- The app may be distributed to friends and family initially, with potential for broader distribution later.

---

## Accounts and Institutions

### Supported Account Types

- **Checking accounts** — balance tracking, deposit detection, payment source
- **Credit cards** — transaction history, statement balance detection, payment date detection

### Plaid Integration

- Users link accounts through Plaid Link (Plaid's drop-in UI component).
- The app must use a **provider abstraction layer** so the data provider can be swapped in the future (e.g., from Plaid to MX or Yodlee). All Plaid-specific logic lives behind an interface that the rest of the app calls generically.
- Users can link any institution Plaid supports. There is no institution whitelist.
- The app syncs transaction and balance data on launch and via a manual refresh button. There is no timed polling interval.

### Historical Data

- Pull as much historical transaction data as Plaid provides (typically 1-2 years depending on the institution).
- Store all pulled data locally in the encrypted SQLite database.
- Default the UI to display the past 12 months of data.
- Allow the user to filter to any date range within their stored data.

---

## Feature 1: Spending Visualization

### Dimensions

The user must be able to view spending breakdowns by:

- **Card / Account** — which credit card or checking account the transaction came from
- **Merchant** — normalized merchant name (see below)
- **Category** — Plaid's built-in transaction categories
- **Month** — spending totals per calendar month
- **Year** — spending totals per calendar year

### Merchant Normalization

Plaid returns raw merchant strings that often include store numbers, location codes, and other noise (e.g., "DOORDASH*STORE12345", "AMZN MKTP US*AB1CD2EF3"). The app must normalize these to clean merchant names:

- "DOORDASH*STORE12345" and "DOORDASH*STORE67890" both become "DoorDash"
- "AMZN MKTP US*AB1CD2EF3" becomes "Amazon"
- "UBER *EATS" and "UBER *TRIP" become "Uber Eats" and "Uber" respectively

Implement a merchant normalization module that:

1. Uses Plaid's `merchant_name` field when available (Plaid already does some normalization).
2. Falls back to pattern-matching rules on the raw `name` field when `merchant_name` is absent or unhelpful.
3. Stores normalization overrides in the database so the user can manually correct a merchant name and have it persist for future transactions from that merchant.

### Manual Re-categorization

- Users can change the category of any transaction.
- Users can change the merchant name of any transaction.
- Overrides persist in the local database and apply to future transactions from the same source.

### Visualizations

- **Pie/donut charts** for category and merchant breakdowns within a selected time period
- **Bar charts** for month-over-month spending trends
- **Data tables** with sortable columns showing individual transactions
- All charts and tables must be filterable by date range, account, category, and merchant
- Month-over-month trend comparisons

### UI Behavior

- Default view shows the past 12 months of spending
- User can filter to any date range within their stored data
- Clicking a chart segment (pie slice, bar) should drill down to show the underlying transactions

---

## Feature 2: Cash Projection Engine

### Purpose

Show the user a calendar view of projected checking account balances, accounting for:

- Bi-weekly paychecks (auto-detected from transaction history)
- Credit card statement payments on their respective due dates
- Current checking account balances as the starting point

### Auto-Detection Requirements

The projection engine must automatically detect the following from transaction history:

**Paychecks:**
- Identify recurring direct deposits by amount similarity and bi-weekly cadence
- Detect which checking accounts receive deposits and the typical amount per account
- Handle minor variations in amount (tax adjustments, small raises) by using a rolling average of the last 3 deposits per account
- Detect the pay schedule (every other Friday, etc.) and project future pay dates

**Credit Card Payments:**
- Identify the payment due date for each linked credit card from transaction history (recurring outflows from checking to credit card, typically monthly)
- Detect which checking account each credit card is paid from
- Determine the typical payment amount pattern

### Projection Logic

When the user selects a future date on the calendar:

1. Start with the current balance of each checking account.
2. Walk forward day by day from today to the selected date.
3. On each projected payday, add the estimated deposit amount to the appropriate checking account.
4. On each projected credit card payment date, subtract the payment amount from the appropriate checking account.

**Payment amount determination:**

- If the credit card's statement period for that payment has already closed (we know the statement balance), use the actual statement balance.
- If the credit card's statement period has NOT yet closed (we do not yet know the final balance), use the average of the last 3 monthly statement balances for that card. Clearly label this as "Projected" in the UI.

**Mixed actual/projected scenario:** On any given projection date, some credit card payments may use actual statement balances and others may use projected averages. Each line item must be individually labeled as "Actual" or "Projected."

### Calendar UI

- Display a calendar where the user can click any future date.
- Clicking a date shows the projected balance for EACH checking account individually, with labels (e.g., "BOA Checking: $3,200", "Chase Checking: $1,100").
- Below the balance summary, show the math: a ledger-style breakdown of every projected event between today and the selected date, with:
  - Date of event
  - Description (e.g., "Paycheck", "Chase CC Payment", "Bilt CC Payment")
  - Amount (+/-)
  - Running balance per account
  - "Actual" or "Projected" label on each line item
  - Which checking account is affected

### Threshold Alerts

- **Red flag:** If any checking account's projected balance drops below $0 at any point between today and the selected date. Show a warning message explaining which account would overdraw and on what date.
- **Yellow flag:** If any checking account's projected balance drops below a configurable threshold (default: $500). Same warning format.
- The threshold is user-configurable in settings.
- Red/yellow indicators should also appear on the calendar dates themselves so the user can visually scan for problem dates without clicking each one.

### Other Recurring Expenses

The projection engine should also auto-detect recurring expenses that hit checking accounts directly (e.g., if the user pays rent or utilities via direct debit from checking rather than credit card). These should appear in the projection timeline as additional outflows. Detection works the same way as credit card payment detection: identify recurring outflows by amount similarity and monthly cadence.

---

## Feature 3: Authentication

### Firebase Auth

- Users sign up and log in via Firebase Authentication.
- Supported methods: email/password and Google Sign-In.
- The hosted backend validates Firebase ID tokens on every API request.
- The Electron app stores the Firebase auth token securely using the OS credential store (Keychain on macOS, DPAPI on Windows).

### Session Behavior

- Auto-lock after 5 minutes of inactivity. User must re-authenticate to continue.
- The app clears sensitive in-memory data on lock.
- On app launch, if a valid auth session exists, auto-unlock. Otherwise, show the login screen.

---

## Architecture Summary

### Electron App (Client)

- **Main process (Node.js, CommonJS):** Handles Electron lifecycle, secure credential storage, SQLCipher database access, IPC bridge to renderer, and local Express server for internal API.
- **Renderer process (React, ESM):** UI layer with React components, charts, calendar, and state management. Communicates with main process via IPC and with hosted backend via HTTPS.

### Hosted Backend (Server)

- Lightweight Node.js server hosted on a free-tier platform (Render, Vercel, or similar).
- **Responsibilities:** Firebase Auth token validation, Plaid Link token creation, Plaid token exchange, Plaid webhook handling.
- **Does NOT store:** Transaction data, account balances, or any financial data. All financial data lives locally in the user's encrypted SQLite database.
- The hosted backend exists only because Plaid requires server-side secret keys and Firebase Auth needs server-side token validation.

### Data Flow

1. User opens app, authenticates via Firebase.
2. User links a bank via Plaid Link (Plaid Link talks to Plaid servers; the hosted backend handles the token exchange).
3. App fetches transactions and balances from Plaid via the hosted backend (which proxies requests using the Plaid secret key).
4. Transactions and balances are stored locally in the encrypted SQLite database.
5. All visualization and projection logic runs locally against the SQLite data.
6. Subsequent launches sync new transactions since the last sync.

---

## Settings

The settings page must include:

- **Account management:** Link/unlink bank accounts
- **Projection threshold:** Configurable dollar amount for yellow flag (default $500)
- **Merchant overrides:** View and edit merchant name normalization rules
- **Category overrides:** View and edit category reassignment rules
- **Pay schedule adjustment:** Override auto-detected pay schedule if needed
- **Credit card payment dates:** Override auto-detected payment dates if needed
- **Auto-lock timeout:** Configurable (default 5 minutes)

---

## Design

- Dark mode only (no light mode, no system-match toggle).
- Single-window Electron app.
- Navigation: left sidebar or top tab bar with sections for Dashboard/Spending, Projection Calendar, Accounts, and Settings.
- The layout and navigation pattern should follow conventions common in personal finance applications.

---

## Distribution

- Electron builds for macOS (.dmg) and Windows (.exe installer).
- No Apple Developer code signing for now. Include instructions for macOS users to bypass Gatekeeper (right-click, Open).
- Auto-update via GitHub Releases using electron-updater.
- The hosted backend must be deployable to a free-tier platform with zero ongoing cost.
