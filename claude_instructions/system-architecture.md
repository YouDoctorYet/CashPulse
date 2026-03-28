# System Architecture

> **Audience:** Claude Code and Engineering Team
> **Scope:** Design principles, technology stack, integration patterns, naming conventions, and deployment topology for the CashPulse application.

---

## Core Design Philosophy

The system is built around **vertical isolation**. Every architectural decision should reinforce the ability for a single subsystem, module, or page to be read, modified, tested, and debugged in isolation.

- **Vertical slices over horizontal layers.** Each subsystem owns its full logic from database query to IPC handler where applicable.
- **Explicit over implicit.** Integrations between subsystems must be clearly documented and communicated through defined interfaces.
- **Flat is better than deep.** Prefer wider, shallower architectures over deeply nested dependency chains. Three abstraction layers is the target ceiling.
- **Security by default.** Every data path must be evaluated for what happens if the endpoint, database file, or credential store is compromised. See security-architecture.md.

---

## Technology Stack

| Layer | Technology | Notes |
|-------|-----------|-------|
| Desktop Framework | Electron | Main + renderer process model |
| Build Tool | electron-vite | Handles CommonJS main + ESM renderer |
| Main Process | Node.js (CommonJS) | `require()` — no ESM in main |
| Renderer | React (ESM) | `import`/`export` — required by React/Vite |
| Charting Library | Recharts | React-native charting |
| Database | better-sqlite3 + SQLCipher | Encrypted local storage |
| Auth | Firebase Authentication | Google Sign-In + email/password |
| Bank Data Provider | Plaid | Behind abstraction layer |
| Hosted Backend | Express (CommonJS) | Firebase + Plaid proxy only |
| Package Manager | npm | |

### Technology Decision Rules

- Do not introduce new runtimes, frameworks, or languages without explicit engineer approval.
- Do not introduce new npm packages without explicit engineer approval (see operational-directives.md).
- CommonJS in main process and hosted backend. ESM in renderer only.

---

## Three-Layer Architecture

CashPulse has three distinct runtime layers. Understanding which layer owns what is critical.

### Layer 1: Electron Main Process

**Runs on:** User's machine, inside Electron's Node.js runtime.
**Module system:** CommonJS (`require`)

**Owns:**
- SQLCipher database (all reads and writes)
- Credential storage (Electron safeStorage)
- IPC handlers (responding to renderer process requests)
- Plaid data sync orchestration (calls hosted backend, stores results locally)
- Projection engine (all calculations)
- Recurring transaction detection
- Merchant normalization
- App lifecycle (window management, auto-lock, auto-update)

**Does NOT own:**
- Any UI rendering
- Direct Plaid API calls (those go through the hosted backend)
- Firebase token exchange (Firebase SDK runs in renderer)

### Layer 2: Electron Renderer Process

**Runs on:** User's machine, inside Electron's Chromium-based renderer.
**Module system:** ESM (`import`/`export`)
**Security:** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`

**Owns:**
- All UI rendering (React)
- User interaction handling
- Firebase Auth SDK (login/logout/token refresh)
- Plaid Link UI (Plaid's drop-in component)
- Chart rendering (Recharts)
- Client-side state management (React state/hooks)

**Does NOT own:**
- Database access (requests via IPC)
- Credential storage (requests via IPC)
- Any Node.js APIs (blocked by context isolation)
- Projection calculations (requests via IPC)

### Layer 3: Hosted Backend

**Runs on:** Cloud server (Render free tier or similar).
**Module system:** CommonJS (`require`)

**Owns:**
- Firebase ID token validation
- Plaid API communication (using secret key stored as env var)
- Plaid Link token creation
- Plaid access token exchange
- Rate limiting

**Does NOT own:**
- Any financial data storage
- User preferences or settings
- Session state (stateless, token-validated per request)

---

## Data Flow Patterns

### Bank Account Linking Flow

```
Renderer                    Main Process              Hosted Backend           Plaid
   |                            |                          |                    |
   |-- request link token ----->|                          |                    |
   |                            |-- POST /createLinkToken->|                    |
   |                            |                          |-- create token --->|
   |                            |                          |<-- link token -----|
   |                            |<-- link token -----------|                    |
   |<-- link token -------------|                          |                    |
   |                            |                          |                    |
   | (User completes Plaid Link UI)                        |                    |
   |                            |                          |                    |
   |-- public token ----------->|                          |                    |
   |                            |-- POST /exchangeToken -->|                    |
   |                            |                          |-- exchange ------->|
   |                            |                          |<-- access token ---|
   |                            |<-- access token ---------|                    |
   |                            |                          |                    |
   |                            | (store access token in   |                    |
   |                            |  OS credential store)    |                    |
   |<-- success ----------------|                          |                    |
```

### Transaction Sync Flow

```
Renderer                    Main Process              Hosted Backend           Plaid
   |                            |                          |                    |
   |-- sync request ----------->|                          |                    |
   |                            | (retrieve access token   |                    |
   |                            |  from credential store)  |                    |
   |                            |-- POST /getTransactions->|                    |
   |                            |  (with access token)     |-- fetch --------->|
   |                            |                          |<-- transactions ---|
   |                            |<-- transactions ---------|                    |
   |                            |                          |                    |
   |                            | (normalize merchants,    |                    |
   |                            |  store in SQLCipher DB)  |                    |
   |                            |                          |                    |
   |<-- sync complete ----------|                          |                    |
```

### Projection Calculation Flow

```
Renderer                    Main Process
   |                            |
   |-- get projection(date) --->|
   |                            | (read current balances from DB)
   |                            | (read recurring deposits from DB)
   |                            | (read CC payment schedule from DB)
   |                            | (read statement balances from DB)
   |                            | (calculate day-by-day projection)
   |                            | (apply red/yellow thresholds)
   |<-- projection result ------|
```

All projection logic runs entirely in the main process against local data. No network calls required.

---

## Subsystem and Module Naming

### Subsystems

Subsystem names should be **noun phrases** that describe the domain they own. Use `lowercase_with_underscores` for directory names.

```
// CORRECT
src/main/subsystems/plaid_integration/
src/main/subsystems/projection_engine/

// WRONG
src/main/subsystems/api/
src/main/subsystems/data/
```

### Modules

Module names should describe **what the module does**, as a verb-noun phrase. Use `lowercase_with_underscores` for directory names.

```
// CORRECT
src/main/modules/database_access/
src/main/modules/credential_store/
src/main/modules/merchant_normalizer/
src/main/modules/recurring_detector/

// WRONG
src/main/modules/helpers/
src/main/modules/utils/
```

### When to Create a Subsystem vs. a Module

| Use a **Subsystem** when... | Use a **Module** when... |
|---|---|
| The unit has significant interaction surface area | The unit has a narrow, single-purpose interface |
| It manages its own domain of data and logic | It processes or transforms data passing through it |
| Multiple related operations are grouped together | It provides a utility used across subsystems |
| It maps to a clear product feature | It operates like an isolated worker |

When in doubt, start with a module. Promote to a subsystem if it grows.

**Do not create small helper files.** See coding-guidelines.md for details.

---

## IPC Communication Pattern

The renderer communicates with the main process via Electron IPC. All IPC channels are registered in `src/main/ipc/` files.

### Channel Naming

IPC channels use the format: `<domain>:<action>`

```
transactions:getAll
transactions:getByAccount
transactions:updateCategory
accounts:getLinked
accounts:startLink
projection:calculate
projection:getThresholds
settings:get
settings:update
```

### IPC Handler Pattern

Each IPC handler file exports a function that registers handlers for its domain:

```javascript
const { ipcMain } = require('electron');

function registerTransactionHandlers(database_module)
{
    ipcMain.handle('transactions:getAll', async function(event, filter_params)
    {
        if (!filter_params) return { result: 'ERROR', message: 'missing filter_params' };

        const query_result = await database_module.getAllTransactions(filter_params);
        return query_result;
    });
}

module.exports = registerTransactionHandlers;
```

### Preload Bridge

The preload script exposes IPC channels as a clean API object:

```javascript
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
    getTransactions: function(filter_params) { return ipcRenderer.invoke('transactions:getAll', filter_params); },
    getAccounts: function() { return ipcRenderer.invoke('accounts:getLinked'); },
    calculateProjection: function(target_date) { return ipcRenderer.invoke('projection:calculate', target_date); },
});
```

The renderer calls `window.api.getTransactions(filters)` and receives the response. It never sees IPC channels directly.

---

## Provider Abstraction Layer

The Plaid integration must sit behind a provider abstraction so the data source can be swapped.

### Interface

The abstraction defines the contract that any provider must fulfill:

```javascript
// What the rest of the app calls (provider-agnostic)
async function createProviderLinkToken(user_id) { }
async function exchangeProviderToken(public_token) { }
async function fetchProviderTransactions(access_token, start_date, end_date) { }
async function fetchProviderBalances(access_token) { }
```

### Plaid Implementation

The Plaid-specific implementation lives inside a module and implements the abstraction:

```javascript
// plaid_provider.js — implements the provider interface using Plaid SDK
async function createProviderLinkToken(user_id)
{
    // Plaid-specific logic here
}
```

If the provider is ever swapped (e.g., to MX), only the implementation file changes. The rest of the app calls the same interface functions.

---

## Database Schema Principles

- All tables use auto-incrementing integer primary keys.
- All tables include `created_at` and `updated_at` timestamp columns.
- Foreign keys are enforced (`PRAGMA foreign_keys = ON`).
- Table names use `lowercase_with_underscores`.
- Column names use `lowercase_with_underscores`.
- Schema migrations are versioned and stored in a `migrations` table in the database.
- The database module handles migrations on startup, applying any unapplied migrations in order.

---

## Anti-Patterns

The following patterns are explicitly prohibited:

| Anti-Pattern | Why It's Prohibited |
|---|---|
| Renderer process accessing Node.js APIs | Breaks context isolation; security vulnerability |
| Storing credentials in config files or the database | Must use OS credential store; see security-architecture.md |
| Direct Plaid API calls from the Electron app | Secret key must stay on the hosted backend |
| Subsystem A directly importing files from Subsystem B | Breaks vertical isolation; use IPC or shared modules |
| Deep abstraction chains (wrapper of a wrapper of a wrapper) | Violates shallow stack principle |
| Hardcoded absolute file paths or port numbers | Breaks portability |
| Inline SQL with string concatenation | SQL injection risk; use parameterized queries |
| Class hierarchies | Fragments context; use functional programming |
| Arrow functions or .map()/.filter()/.reduce() | Violates coding standards |
| Logging sensitive data (tokens, balances, account numbers) | Security violation; see security-architecture.md |
