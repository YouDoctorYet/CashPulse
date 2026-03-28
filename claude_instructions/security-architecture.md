# Security Architecture

> **Audience:** Claude Code and Engineering Team
> **Scope:** Security, encryption, and data protection standards for the CashPulse application. This document governs how sensitive financial data is stored, transmitted, and accessed.

---

## Core Security Principle

This application handles real banking credentials and financial data. Every design decision must assume that the user's machine could be compromised, the database file could be stolen, and network traffic could be intercepted. Defense in depth at every layer.

---

## Data Classification

| Classification | Examples | Storage Rule |
|----------------|----------|-------------|
| **Critical** | Plaid access tokens, Firebase auth tokens, encryption keys | OS credential store only (Keychain / DPAPI). Never written to disk in any file. |
| **Sensitive** | Transaction data, account balances, account numbers, merchant names, user preferences | Encrypted SQLite database (SQLCipher). Never stored in plaintext files. |
| **Internal** | App configuration, UI state, window position | Standard config files. No encryption required. |

---

## Encryption at Rest

### SQLCipher Database

All financial data is stored in a SQLCipher-encrypted SQLite database.

- **Algorithm:** AES-256-CBC (SQLCipher default)
- **Key derivation:** PBKDF2 with 256,000 iterations (SQLCipher default)
- **Database key:** A randomly generated 256-bit key, stored in the OS credential store (not derived from a user password).
- **Key generation:** On first launch after account creation, generate a cryptographically random key using `crypto.randomBytes(32)` and store it via `safeStorage.encryptString()` in the OS credential store.
- **Key retrieval:** On subsequent launches, retrieve the key from the OS credential store via `safeStorage.decryptString()` and use it to open the database.

### What Goes in the Database

- All transaction records (date, amount, merchant, category, account)
- Account metadata (account name, type, institution, last four digits)
- Plaid item metadata (item ID, institution ID, sync cursors)
- User preferences (thresholds, overrides, display settings)
- Merchant normalization rules and category overrides

### What Does NOT Go in the Database

- Plaid access tokens (OS credential store only)
- Firebase auth tokens (OS credential store only)
- Full account numbers (Plaid provides masked numbers; store only the masked version)
- The database encryption key itself

---

## Credential Storage

### Electron safeStorage API

Use Electron's `safeStorage` module for all credential storage:

- **macOS:** Uses the system Keychain
- **Windows:** Uses DPAPI (Data Protection API)
- **Linux:** Uses the system's secret service (e.g., GNOME Keyring, KWallet)

### Stored Credentials

| Credential | Storage Method | Rotation |
|-----------|---------------|----------|
| SQLCipher database key | `safeStorage.encryptString()` written to a local file | Never rotated unless database is re-encrypted |
| Plaid access tokens (one per linked institution) | `safeStorage.encryptString()` written to a local file | Rotated by Plaid automatically |
| Firebase refresh token | `safeStorage.encryptString()` written to a local file | Rotated on each use by Firebase SDK |

The encrypted credential file lives in the Electron app's userData directory. The file itself is encrypted by the OS; even if the file is copied to another machine, it cannot be decrypted without the original OS user account.

---

## Encryption in Transit

- All communication between the Electron app and the hosted backend must use HTTPS (TLS 1.2+).
- All communication between the hosted backend and Plaid servers uses HTTPS (enforced by Plaid SDK).
- All communication between the Electron app and Firebase uses HTTPS (enforced by Firebase SDK).
- The local Express server inside Electron (used for IPC between main and renderer processes) must also use HTTPS with a self-signed certificate.
- No HTTP endpoints anywhere. No exceptions.

---

## Authentication Flow

### Login

1. User enters credentials or clicks "Sign in with Google."
2. Firebase Auth SDK authenticates the user and returns an ID token + refresh token.
3. The refresh token is stored in the OS credential store via `safeStorage`.
4. The ID token is held in memory only (short-lived, ~1 hour).
5. On each API call to the hosted backend, the ID token is sent in the `Authorization: Bearer <token>` header.
6. The hosted backend validates the ID token using the Firebase Admin SDK.
7. If the ID token is expired, the app uses the stored refresh token to obtain a new one.

### Auto-Lock

- After 5 minutes of no user interaction (mouse movement, keyboard input, clicks), the app locks.
- On lock:
  - Clear all sensitive data from the renderer process memory (transaction arrays, balance data, account details).
  - Keep the database connection open but do not serve any data to the renderer until re-authenticated.
  - Keep the Firebase refresh token in the credential store (do not require full re-login, just re-verification).
- On unlock: User enters their password or re-authenticates via Google. The app reloads data from the encrypted database.
- The auto-lock timeout is configurable in settings (default: 5 minutes).

---

## Hosted Backend Security

### Plaid Secret Key

- The Plaid secret key lives as an environment variable on the hosted backend. It is never sent to the client, never stored in source code, and never logged.
- The hosted backend is the only component that communicates directly with Plaid's API using the secret key.

### API Security

- Every API endpoint on the hosted backend requires a valid Firebase ID token.
- The backend validates the token using Firebase Admin SDK before processing any request.
- Rate limiting must be applied to all endpoints (use a library like `express-rate-limit`).
- CORS must be configured to allow requests only from the Electron app's origin.

### What the Backend Stores

The hosted backend is stateless with respect to financial data. It stores:

- Nothing in a database. No transaction data, no balances, no account info.
- Plaid access tokens are encrypted and stored locally on the user's machine, not on the server. The backend receives the access token from the client (encrypted in transit via HTTPS) for each Plaid API call, or alternatively, the backend can store Plaid tokens server-side associated with the Firebase user ID. The decision on which pattern to use should prioritize security: if the backend is compromised, what is exposed?

**Recommended pattern:** Store Plaid access tokens locally on the user's machine (in the OS credential store). The Electron app sends the access token to the hosted backend with each request. The backend uses it to call Plaid, returns the data, and does not persist the token. This way, a backend breach exposes zero user financial data or credentials.

---

## Renderer Process Security

### Context Isolation

Electron's renderer process must run with:

- `contextIsolation: true` (mandatory)
- `nodeIntegration: false` (mandatory)
- `sandbox: true` (recommended)

The renderer process communicates with the main process exclusively via a preload script that exposes a limited IPC API. The renderer never has direct access to Node.js APIs, the file system, the database, or the credential store.

### Preload Script

The preload script uses `contextBridge.exposeInMainWorld()` to expose a narrow, explicitly defined API to the renderer. Example surface:

- `window.api.getTransactions(filters)` — returns filtered transaction data
- `window.api.getBalances()` — returns current account balances
- `window.api.getProjection(targetDate)` — returns projection data for a date
- `window.api.syncAccounts()` — triggers a Plaid sync
- `window.api.linkAccount()` — opens Plaid Link

No raw database access. No file system access. No credential access. The main process validates all inputs from the renderer before acting on them.

---

## Data Lifecycle

### On Account Creation

1. Generate a random SQLCipher encryption key.
2. Store the key in the OS credential store.
3. Create the encrypted SQLite database with the key.
4. Store Firebase refresh token in the OS credential store.

### On Account Deletion (if implemented)

1. Delete the encrypted SQLite database file.
2. Remove all credentials from the OS credential store.
3. Revoke Plaid access tokens via the Plaid API.
4. Delete the Firebase account via Firebase Admin SDK.

### On App Uninstall

- The encrypted database and credential store entries remain (OS-level cleanup handles credential store; database file remains in userData directory).
- Document this behavior so users know to manually delete their data if desired.

---

## Development vs. Production

| Concern | Development | Production |
|---------|-------------|------------|
| Plaid environment | Sandbox (fake data, no real banks) | Development (real banks, 100 item limit) |
| Firebase project | Separate dev Firebase project | Production Firebase project |
| HTTPS | Self-signed certificates acceptable | Self-signed for local Electron server; real certs for hosted backend |
| Database encryption | Always on (no plaintext mode) | Always on |
| Logging verbosity | High (log request/response bodies for debugging) | Low (never log tokens, account numbers, or transaction amounts) |

### Production Logging Restrictions

In production builds, the following must NEVER appear in log files:

- Plaid access tokens or any token string
- Firebase ID tokens or refresh tokens
- Full account numbers (masked numbers like "****1234" are acceptable)
- Transaction amounts or balances
- The SQLCipher encryption key
- Any personally identifiable information (name, email, address)

Log only: event types, timestamps, success/failure status, error messages (sanitized), and performance metrics.
