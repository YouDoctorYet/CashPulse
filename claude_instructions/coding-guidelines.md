# Coding Guidelines

> **Audience:** Claude Code and Engineering Team
> **Scope:** Coding standards for the CashPulse project.
> **Runtime:** Node.js (Electron main process, CommonJS), React (renderer process, ESM), SQLite/SQLCipher.

---

## Core Philosophy

Every guideline traces back to one test: **"Can your 5-years-ago self read this?"** If not, simplify.

- **Readability** — Favor clarity over cleverness. Code should be self-documenting through descriptive variable phrases, function phrases, early exits, and reduced nesting.
- **Shallow Stack** — No more than 3-5 layers of abstraction. No wrapper-of-a-wrapper patterns.
- **Early Exit** — Validate at the top of every function. Return as soon as the remaining code is irrelevant.
- **No else / else-if** — Use early returns instead. This naturally reinforces the early-exit pattern.
- **No Deep Nesting** — 3+ layers of nested `{}` means it needs refactoring.

## Module System Split

This project uses two module systems. This is unavoidable because Electron's main process runs in Node.js (CommonJS) while React requires ESM.

| Context | Module System | Syntax |
|---------|--------------|--------|
| Electron main process | CommonJS | `const x = require('x')` / `module.exports = x` |
| Hosted backend | CommonJS | `const x = require('x')` / `module.exports = x` |
| React renderer process | ESM | `import x from 'x'` / `export default x` |

Do not mix module systems within a single file. electron-vite handles the boundary.

## File Organization: No Small Helper Files

Do not break subsystems, modules, or other project files into small helper files. Helper functions belong **in the same file** as the code that uses them.

- A subsystem's logic, including its helper functions, should be readable within a single file so that the full context is immediately available.
- Do not create `utils.js`, `helpers.js`, or similar fragmented files to hold supporting functions.
- If a function is only used by one file, it lives in that file.
- This keeps each file self-contained and makes it easy for both humans and Claude Code to understand the full behavior of a subsystem or module without chasing across multiple files.

**Exception for React:** A React component that is reused across multiple pages (e.g., a chart wrapper, a data table, a modal) may live in its own file under `src/renderer/components/`. But one-off UI pieces that only appear on a single page belong in that page's file.

## Functional Programming Over Object-Oriented Programming

**Avoid object-oriented programming.** Do not create classes, inheritance hierarchies, or patterns that scatter logic across multiple small files.

- Prefer **functional programming** — plain functions that take inputs and return outputs.
- Keep small functions within the same source code file that uses them.
- Do not use `class`, `new`, `extends`, `prototype`, or `this`-dependent patterns.

**Exception for React:** React functional components are functions that return JSX. They are acceptable and required. Do NOT use React class components (`class MyComponent extends React.Component`). Use function components with hooks exclusively.

## Self-Documenting Code: No Comments

**Do not write code comments.** All code in this project is written, debugged, and tested by GenAI (Claude Code). Humans provide direction, design, and guidance.

Comments are prohibited because:

- They waste tokens for Claude Code to read and generate.
- They can become stale and mislead Claude Code about what the code actually does.
- They are unnecessary when code follows our conventions.

If a section of code is unclear without a comment, the code must be rewritten to be clearer.

## Naming Conventions

### Functions

- Function names must be **two or more words** using `camelCase`. Single-word function names are not allowed.
- The name should describe what the function does as a verb-noun phrase.
- **Functions must be globally unique within a codebase** (within the Electron app codebase, and within the hosted backend codebase separately). No two functions across any file should share the same name.

```javascript
// CORRECT
async function fetchAccountBalances(account_id) { }
function normalizemerchantName(raw_name) { }
function calculateProjectedBalance(start_date, end_date) { }

// WRONG — single word
function fetch() { }
function normalize() { }

// WRONG — not a phrase
function data() { }
```

### React Components

- Component names must be **two or more words** using `PascalCase`.
- The name should describe what the component displays or does.

```javascript
// CORRECT
function SpendingChart(props) { }
function ProjectionCalendar(props) { }
function AccountSummaryCard(props) { }

// WRONG — single word
function Chart(props) { }
function Calendar(props) { }
```

### Variables

- Variable names must be **two or more words** using `lowercase_snake_case`.
- The name should clearly describe what the variable holds.

```javascript
// CORRECT
const account_list = await fetchAllAccounts();
const monthly_totals = buildMonthlyTotals(transaction_list);
const projected_balance = calculateProjectedBalance(start_date, target_date);

// WRONG — single word
const accounts = await fetchAllAccounts();
const totals = buildMonthlyTotals(transactions);

// WRONG — camelCase variables
const accountList = await fetchAllAccounts();
const monthlyTotals = buildMonthlyTotals(transactionList);
```

**Exception for React:** React state variables from `useState` follow React convention with camelCase for the getter and setter, but the initial value and any derived variables must still use snake_case:

```javascript
const [accountList, setAccountList] = useState([]);
const filtered_accounts = filterByType(accountList, 'checking');
```

---

### Variable Declarations

- Always `const`. Only `let` when reassignment is required. Never `var`.

### Object / JSON Access

- **Bracket notation only.** Never dot notation on JSON data or API response objects.
- When initializing an object, do **not** use inline object literals. Create an empty object, then assign keys individually.

```javascript
// WRONG
const api_params = { account_id: id, start_date: date };
api_params.account_id = id;

// CORRECT
const api_params = {};
api_params['account_id'] = id;
api_params['start_date'] = date;
```

**Exception for React:** JSX props use standard React syntax. Do not use bracket notation for passing props to components:

```javascript
// CORRECT — standard JSX props
<SpendingChart data={monthly_totals} title="Monthly Spending" />

// WRONG — do not use bracket notation in JSX
<SpendingChart {...{ 'data': monthly_totals, 'title': 'Monthly Spending' }} />
```

### Equality

- Use `==` (loose equality) by default.
- Only use `===` when there is a specific reason (e.g., distinguishing `null` from `undefined`).

### Loops and Iteration

- Use traditional `for` loops or `for...of` when it improves readability.
- Do **not** use `.map()`, `.forEach()`, `.filter()`, `.reduce()`, or other array method chains.
- Do **not** use arrow functions (`=>`).

```javascript
// CORRECT — traditional
const display_names = [];
for (let i = 0; i < merchant_list.length; i++)
{
    display_names.push(merchant_list[i]['normalized_name']);
}

// CORRECT — for...of
const display_names = [];
for (const merchant_item of merchant_list)
{
    display_names.push(merchant_item['normalized_name']);
}

// WRONG
const display_names = merchant_list.map(item => item.normalized_name);
```

**Exception for React JSX rendering:** When rendering a list of elements in JSX, a `for` loop that pushes to an array is the required pattern. Do NOT use `.map()` inside JSX:

```javascript
// CORRECT — build array with loop, then embed in JSX
function TransactionList(props)
{
    const row_elements = [];
    for (const transaction_item of props.transactions)
    {
        row_elements.push(
            <TransactionRow
                key={transaction_item['id']}
                data={transaction_item}
            />
        );
    }

    return (
        <div className="transaction-list">
            {row_elements}
        </div>
    );
}

// WRONG — .map() in JSX
function TransactionList(props)
{
    return (
        <div className="transaction-list">
            {props.transactions.map(t => <TransactionRow key={t.id} data={t} />)}
        </div>
    );
}
```

### Function Declarations

- Use `function` keyword declarations. Never arrow functions.
- This applies everywhere: React components, event handlers, callbacks, utility functions.

```javascript
// CORRECT
function handleRefreshClick()
{
    syncAllAccounts();
}

// CORRECT — async
async function fetchTransactionData(account_id)
{
    const response_data = await window.api.getTransactions(account_id);
    return response_data;
}

// WRONG — arrow functions
const handleRefreshClick = () => { syncAllAccounts(); };
const fetchTransactionData = async (id) => { ... };
```

### Async Patterns

- Use `await`. Do **not** use `.then()` unless absolutely necessary.
- Do **not** use `try-catch` unless absolutely unavoidable (e.g., JSON.parse on untrusted input, or a third-party library that throws). Use if-checks with early exit instead.

```javascript
// CORRECT
const balance_data = await fetchAccountBalances(account_id);
if (!balance_data) return;

// WRONG — .then()
fetchAccountBalances(account_id).then(function(data) { ... });

// WRONG — try-catch for flow control
try {
    const balance_data = await fetchAccountBalances(account_id);
} catch (err) {
    handleError(err);
}

// ACCEPTABLE — try-catch for genuinely throwing operations
let parsed_json = null;
try { parsed_json = JSON.parse(raw_string); } catch (e) { parsed_json = null; }
if (!parsed_json) return;
```

### Curly Brace Style

- Opening and closing braces go on **their own lines** for multi-line blocks.
- One-liner early exits are acceptable on a single line.

```javascript
async function loadAccountData(account_id)
{
    if (!account_id) return null;

    const account_record = await fetchAccountById(account_id);
    if (!account_record) return null;

    return account_record;
}
```

---

## Error Handling

- Validate inputs at the top of every function with early-exit returns.
- **Input validation must go beyond presence checks.** Every parameter must be validated for:
  - **Presence** — is the parameter provided?
  - **Type** — is it the expected data type (string, number, boolean, array)?
  - **Range / Expected Values** — is it within acceptable bounds or part of an allowed list?
- If any validation fails, early-exit immediately and return a clear error.
- Return a consistent JSON error response for all API error responses: `res.json({ result: 'ERROR', message })`.
- Check results with `result['result'] != 'SUCCESS'` and early-exit on failure.
- No try-catch for flow control. No .then(). If something can fail, check the return value with an `if` statement.

---

## SQLite / SQLCipher Standards

### Query Style

- Use parameterized queries with `?` placeholders. Never concatenate user input into SQL strings.
- Right-align SQL keywords for readability.
- Use short, meaningful table aliases.

```javascript
const transaction_sql = `
     SELECT t.transaction_id, t.amount, t.merchant_name, t.category
       FROM transactions t
      WHERE t.account_id = ?
        AND t.date >= ?
        AND t.date <= ?
   ORDER BY t.date DESC
`;

const transaction_rows = await runDatabaseQuery(transaction_sql, [account_id, start_date, end_date]);
```

### Database Access Pattern

- One database connection per application lifecycle, initialized at startup in the main process.
- All database queries go through a single database module that wraps SQLCipher operations.
- The renderer process NEVER accesses the database directly. It requests data via IPC to the main process.
- Every database function must validate its inputs before executing the query.
- Return a consistent result format: `{ result: 'SUCCESS', data: [...] }` or `{ result: 'ERROR', message: '...' }`.

---

## API Endpoints (Hosted Backend)

### File Structure

Endpoint files live in the hosted backend's endpoints directory, named `endpoint_<group_name>.js`.

### Endpoint Function Pattern

- Function name: `replyTo<ActionDescription>(req, res)`
- Validate Firebase auth token first.
- Validate required parameters with early-exit.
- Execute business logic.
- Return consistent JSON response.

```javascript
async function replyToGetTransactions(req, res)
{
    if (!req['validated_user_id']) return res.json({ result: 'ERROR', message: 'unauthorized' });
    if (!req.body['account_id']) return res.json({ result: 'ERROR', message: 'missing account_id parameter' });

    const plaid_response = await fetchPlaidTransactions(req.body['account_id'], req.body['start_date'], req.body['end_date']);
    if (!plaid_response) return res.json({ result: 'ERROR', message: 'plaid request failed' });

    const response_payload = {};
    response_payload['result'] = 'SUCCESS';
    response_payload['transactions'] = plaid_response['transactions'];
    return res.json(response_payload);
}
```

---

## React Component Standards

### Component Structure

Every React page component follows this structure:

1. Imports at the top
2. Component function declaration
3. State declarations (useState hooks)
4. Effect hooks (useEffect)
5. Event handler functions (declared inside the component)
6. Data preparation (loops to build arrays for rendering)
7. Return statement with JSX

```javascript
import { useState, useEffect } from "react";

function SpendingDashboard()
{
    const [transactionList, setTransactionList] = useState([]);
    const [selectedMonth, setSelectedMonth] = useState(null);
    const [loadingState, setLoadingState] = useState(true);

    useEffect(function()
    {
        async function loadInitialData()
        {
            setLoadingState(true);
            const fetched_data = await window.api.getTransactions();
            if (fetched_data && fetched_data['result'] == 'SUCCESS')
            {
                setTransactionList(fetched_data['data']);
            }
            setLoadingState(false);
        }
        loadInitialData();
    }, []);

    function handleMonthSelect(month_value)
    {
        setSelectedMonth(month_value);
    }

    if (loadingState) return <div className="loading-indicator">Loading...</div>;

    const month_cards = [];
    for (const month_item of available_months)
    {
        month_cards.push(
            <MonthCard
                key={month_item['key']}
                data={month_item}
                onSelect={handleMonthSelect}
            />
        );
    }

    return (
        <div className="spending-dashboard">
            {month_cards}
        </div>
    );
}

export default SpendingDashboard;
```

### Key React Rules

- Functional components only. No class components.
- No arrow functions anywhere, including in JSX event handlers. Use named function declarations.
- Build JSX arrays with `for` loops, not `.map()`.
- State variable names use camelCase (React convention for useState). All other variables use snake_case.
- useEffect callbacks must use a named inner async function (not an async callback directly on useEffect).
- Props accessed with bracket notation when reading data: `props['data']`. Standard JSX prop passing syntax when rendering: `<Component data={value} />`.

---

## Logging Standards

### Log File Naming

`<component_name>_YYYYMMDD.log` — written to `logs/`.

Examples:
- `electron_main_20260315.log`
- `hosted_backend_20260315.log`
- `plaid_sync_20260315.log`

### Log Line Format

```
HH24:MI:SS [Tag] <logging_text_content>
```

- **HH24:MI:SS** — 24-hour timestamp (e.g., `14:32:01`)
- **[Tag]** — Short label identifying the source or event type (e.g., `[STARTUP]`, `[SHUTDOWN]`, `[PLAID]`, `[AUTH]`, `[PROJECTION]`, `[ERROR]`)
- **logging_text_content** — Human-readable description of the event

### Security-Sensitive Logging

See security-architecture.md for what must NEVER appear in production logs. In development, sensitive data may be logged for debugging but must be stripped before any production build.

### What to Log

| Component | Required Events |
|-----------|----------------|
| **Electron main process** | Start, stop, database open/close, IPC requests received |
| **Plaid sync** | Sync start, sync complete (with count of new transactions), sync errors |
| **Auth** | Login success, login failure (no credentials in log), lock, unlock |
| **Projection engine** | Projection calculated (date range, account count), detection results |
| **Hosted backend endpoints** | Entry (request type, user ID), exit (success/failure) |
| **Errors** | What was attempted, what input was provided (sanitized), what went wrong |

---

## Express Server Configuration (Hosted Backend)

The hosted backend uses Express with the following middleware stack in order:

1. **`helmet()`** — Security headers. Always first.
2. **`cors()`** — Configured to allow only the Electron app origin.
3. **`express-rate-limit`** — Rate limiting on all endpoints.
4. **Firebase auth middleware** — Validates the Firebase ID token on every request. Sets `req['validated_user_id']`.
5. **`express.json()`** — Parse JSON request bodies.
6. **Dynamic endpoint loading** — Load all `endpoint_*.js` files.
7. **Error-handling middleware** — Catch-all error handler (registered last).

### Key Rules

- CORS is restricted to the Electron app origin only.
- Every request must be authenticated via Firebase before reaching any endpoint function.
- Session secrets and Plaid keys are stored in environment variables, never in source code.
- `helmet()` must not be removed or weakened.
- Each endpoint function handles its own error responses. The catch-all middleware is a safety net.
