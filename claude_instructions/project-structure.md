# Project Directory Structure

> **Audience:** Claude Code and Engineering Team
> **Scope:** Defines the directory layout, naming conventions, and file placement rules for the CashPulse project.

---

## Project Layout

```
cashpulse/
├── CLAUDE.md                         # Bootstrap file — imports claude_instructions/
├── claude_instructions/              # Project standards (do not modify)
│   ├── coding-guidelines.md
│   ├── system-architecture.md
│   ├── project-structure.md          # (this file)
│   ├── project-requirements.md
│   ├── security-architecture.md
│   ├── testing-standards.md
│   └── operational-directives.md
├── .claude/
│   └── settings.json                 # Claude Code auto-approval settings
├── *.md                              # Project-specific design docs, handoffs, diagrams
│
├── electron-app/                     # The Electron desktop application
│   ├── package.json
│   ├── electron.vite.config.js       # electron-vite configuration
│   ├── src/
│   │   ├── main/                     # Electron main process (CommonJS)
│   │   │   ├── main.js               # Electron entry point
│   │   │   ├── subsystems/
│   │   │   │   └── <subsystem_name>/
│   │   │   ├── modules/
│   │   │   │   └── <module_name>/
│   │   │   └── ipc/                  # IPC handler registrations
│   │   │       └── ipc_<group>.js
│   │   ├── preload/                  # Preload scripts (context bridge)
│   │   │   └── preload.js
│   │   └── renderer/                 # React frontend (ESM)
│   │       ├── index.html
│   │       ├── App.jsx
│   │       ├── pages/                # Top-level page components
│   │       │   ├── SpendingDashboard.jsx
│   │       │   ├── ProjectionCalendar.jsx
│   │       │   ├── AccountsPage.jsx
│   │       │   └── SettingsPage.jsx
│   │       ├── components/           # Reusable components (shared across pages)
│   │       │   ├── ChartWrapper.jsx
│   │       │   ├── DataTableView.jsx
│   │       │   └── NavigationSidebar.jsx
│   │       └── styles/               # CSS files
│   │           └── global.css
│   ├── config/
│   │   ├── certs/                    # Self-signed HTTPS certificates
│   │   └── app_config.json           # Non-sensitive app configuration
│   ├── resources/                    # Electron build resources (icons, installers)
│   └── build/                        # electron-builder output (.gitignored)
│
├── hosted-backend/                   # The hosted server (Render/Vercel)
│   ├── package.json
│   ├── src/
│   │   ├── server.js                 # Express entry point
│   │   ├── endpoints/
│   │   │   └── endpoint_<group>.js
│   │   ├── middleware/
│   │   │   ├── firebase_auth.js      # Firebase token validation middleware
│   │   │   └── rate_limiter.js
│   │   └── modules/
│   │       └── <module_name>/
│   └── config/
│       └── server_config.json
│
├── tests/                            # All tests for both codebases
│   ├── unit_tests/
│   │   └── U001/
│   ├── subsystem_tests/
│   │   └── SS001/
│   ├── system_tests/
│   │   └── FS001/
│   └── test_catalog.md
│
├── bin/                              # Executable scripts
│   ├── electron_start.sh
│   ├── electron_stop.sh
│   ├── backend_start.sh
│   ├── backend_stop.sh
│   └── claudecode_run_tests.sh
│
├── logs/                             # .gitignored
├── temp/                             # .gitignored
└── .gitignore
```

---

## Directory Reference

### `electron-app/` — The Desktop Application

This is the Electron application that users download and install. It contains two distinct runtime contexts:

#### `electron-app/src/main/` — Main Process (CommonJS)

The main process is the Node.js backend that runs inside Electron. It owns:

- Database access (SQLCipher)
- Credential storage (Electron safeStorage)
- IPC handlers (responding to renderer requests)
- Plaid data sync orchestration
- Projection engine calculations

**Subsystems and modules follow the same naming rules as the rest of the project** (see system-architecture.md for when to use a subsystem vs. a module).

```
main/
├── main.js                    # Electron app lifecycle, window creation, startup
├── subsystems/
│   └── plaid_integration/     # Plaid Link, token management, transaction sync
│   └── projection_engine/     # Balance projection, auto-detection, calendar data
├── modules/
│   └── database_access/       # SQLCipher connection, query execution, migrations
│   └── credential_store/      # safeStorage wrapper for tokens and keys
│   └── merchant_normalizer/   # Merchant name normalization logic
│   └── recurring_detector/    # Detect recurring transactions (paychecks, bills, CC payments)
└── ipc/
    └── ipc_transactions.js    # IPC handlers for transaction-related renderer requests
    └── ipc_accounts.js        # IPC handlers for account-related renderer requests
    └── ipc_projection.js      # IPC handlers for projection-related renderer requests
```

#### `electron-app/src/preload/` — Preload Script

The preload script bridges the main and renderer processes. It uses `contextBridge.exposeInMainWorld()` to expose a limited API object (`window.api`) to the renderer.

- There is exactly one preload file: `preload.js`.
- It must not contain business logic. It is a thin passthrough.
- See security-architecture.md for the allowed API surface.

#### `electron-app/src/renderer/` — React Frontend (ESM)

The renderer process is a React single-page application. electron-vite builds it and serves it to the Electron window.

```
renderer/
├── index.html                 # Root HTML file (minimal, loads React)
├── App.jsx                    # Root component, routing, layout shell
├── pages/                     # One file per top-level page/view
│   ├── SpendingDashboard.jsx  # Spending visualization page
│   ├── ProjectionCalendar.jsx # Cash projection calendar page
│   ├── AccountsPage.jsx       # Account linking and management
│   └── SettingsPage.jsx       # User preferences and overrides
├── components/                # Reusable components shared across pages
│   ├── ChartWrapper.jsx       # Wraps charting library (Recharts)
│   ├── DataTableView.jsx      # Sortable, filterable data table
│   ├── NavigationSidebar.jsx  # App navigation
│   └── CalendarGrid.jsx       # Calendar display component
└── styles/
    └── global.css             # Global styles, CSS variables, dark theme
```

**Page Isolation Principle:** Each page in `pages/` should be as self-contained as possible. A page owns its layout, state management, and data fetching logic. Shared components in `components/` are for genuinely reusable UI elements (charts, tables, navigation), not for decomposing a page into fragments.

If a component is only used by one page, it belongs in that page's file, not in `components/`.

---

### `hosted-backend/` — The Server

A lightweight Express server deployed to a free-tier platform. Its only responsibilities are Firebase auth validation and Plaid API proxying.

```
hosted-backend/src/
├── server.js                  # Express setup, middleware, dynamic endpoint loading
├── endpoints/
│   └── endpoint_plaid.js      # Plaid Link token, token exchange, transaction fetch
│   └── endpoint_health.js     # Health check endpoint
├── middleware/
│   ├── firebase_auth.js       # Validates Firebase ID tokens, sets req['validated_user_id']
│   └── rate_limiter.js        # Express rate limiting configuration
└── modules/
    └── plaid_client/          # Plaid SDK wrapper (behind provider abstraction)
```

**The hosted backend stores no financial data.** See security-architecture.md for what it does and does not persist.

---

### `tests/` — Test Suites

Tests for both codebases live here. See testing-standards.md for full details.

```
tests/
├── unit_tests/
│   └── U001/
│       └── U001.test.js
├── subsystem_tests/
│   └── SS001/
│       └── SS001.test.js
├── system_tests/
│   └── FS001/
│       └── FS001.spec.js
└── test_catalog.md
```

Test IDs distinguish which codebase they cover by their description in test_catalog.md (e.g., "Electron main: database_access module" vs. "Hosted backend: endpoint_plaid").

---

### `bin/` — Executable Scripts

```
bin/
├── electron_start.sh          # Human: start Electron app in dev mode
├── electron_stop.sh           # Human: stop Electron dev server
├── backend_start.sh           # Human: start hosted backend locally
├── backend_stop.sh            # Human: stop hosted backend
├── claudecode_run_tests.sh    # Claude Code: test runner
└── claudecode_*.sh            # Claude Code: other utility scripts
```

Naming conventions:

- **Human scripts:** `<service>_start.sh` and `<service>_stop.sh` for lifecycle, or descriptive names for other tasks.
- **Claude Code scripts:** Prefixed with `claudecode_`. Claude Code may freely create, modify, or delete these.

---

### `config/` — Configuration

Each codebase has its own `config/` directory:

- `electron-app/config/` — App configuration, self-signed certificates
- `hosted-backend/config/` — Server configuration

Configuration files use flat JSON. Avoid nested keys unless unavoidable.

Sensitive values (API keys, secrets) go in environment variables, never in config files.

---

### `logs/` — Log Files

**This directory is .gitignored.**

`<component_name>_YYYYMMDD.log`

Examples: `electron_main_20260315.log`, `hosted_backend_20260315.log`

---

### `temp/` — Claude Code Scratch Space

**This directory is .gitignored.**

Claude Code may freely create, modify, and destroy anything in `temp/`. Nothing in `temp/` should be relied upon across sessions.

---

## Technology Stack

| Layer | Technology | Notes |
|-------|-----------|-------|
| Desktop Framework | Electron | Cross-platform Mac/Windows |
| Build Tool | electron-vite | Bundles main + preload + renderer |
| Main Process Runtime | Node.js (CommonJS) | Database, IPC, credentials |
| Frontend Framework | React | Functional components, hooks |
| Charting | Recharts | Spending visualizations |
| Database | SQLite via better-sqlite3 | Encrypted with SQLCipher |
| Auth | Firebase Authentication | Google Sign-In + email/password |
| Bank Data | Plaid | Behind provider abstraction layer |
| Hosted Backend | Express (Node.js, CommonJS) | Deployed to Render free tier |
| Package Manager | npm | Both codebases |
| Auto-Update | electron-updater | GitHub Releases |

---

## `.gitignore`

Claude Code must create a `.gitignore` file at the project root during Phase 1 scaffolding with the following contents. This list is comprehensive and intentional. Do not omit entries.

```
# Dependencies
node_modules/
electron-app/node_modules/
hosted-backend/node_modules/

# Environment files (contain secrets, tokens, API keys)
.env
.env.*
!.env.example

# Electron build output
electron-app/build/
electron-app/dist/
electron-app/out/
*.dmg
*.exe
*.AppImage
*.snap
*.deb
*.rpm

# SQLCipher encrypted database files
*.db
*.sqlite
*.sqlite3

# Credential store files (encrypted tokens written by safeStorage)
electron-app/credentials/

# Self-signed certificates (regenerated per machine)
electron-app/config/certs/*.pem
electron-app/config/certs/*.key
electron-app/config/certs/*.cert
electron-app/config/certs/*.crt

# Logs and temp (session artifacts, not source)
logs/
temp/

# OS files
.DS_Store
Thumbs.db
Desktop.ini

# Editor and IDE files
.vscode/
.idea/
*.swp
*.swo
*~

# npm debug logs
npm-debug.log*
yarn-debug.log*
yarn-error.log*

# Vite cache and build artifacts
electron-app/.vite/
electron-app/src/renderer/dist/

# Test coverage output
coverage/

# Firebase service account key (if stored locally for dev)
*service-account*.json
*serviceAccount*.json
firebase-adminsdk*.json
```
