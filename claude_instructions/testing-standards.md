# Testing Standards

> **Audience:** Claude Code and Engineering Team
> **Scope:** How to create, organize, execute, and catalog tests for the CashPulse project.

---

## Core Testing Philosophy

Tests are written to **verify behavior, not implementation**. A test should answer the question "does this do the right thing?" -- not "does this call this function in this order?"

- **Proactive, not reactive.** Claude Code writes tests when implementing new features or functions, not only when asked.
- **Isolated by default.** No test should leave behind state that affects another test.
- **No production credentials.** Tests never use real Plaid tokens, real Firebase accounts, or real bank data.
- **Logs are the truth.** A test's pass/fail result is only official when written to a log file.
- **Reusable over disposable.** Always create tests as saved files in `tests/` rather than running ad-hoc terminal commands. Saved tests are reusable across sessions and reduce total token usage.

---

## When to Write Tests

Claude Code writes tests **proactively** after implementing any new feature or function:

- New subsystem created -> create a `subsystem_test` for it.
- New IPC handler created -> create a `unit_test` for it.
- New module created -> create a `unit_test` for it.
- New hosted backend endpoint created -> create a `unit_test` for it.
- Bug fixed -> create or update a test that would have caught the bug.

Do not wait for the engineer to ask. Write the test as part of the implementation, then update `test_catalog.md`.

---

## Test Categories

| Directory | ID Prefix | Scope | Framework |
|-----------|-----------|-------|-----------|
| `unit_tests/` | U### | Single function, module, or IPC handler in isolation | Jest |
| `subsystem_tests/` | SS### | Full subsystem behavior including database and IPC | Jest |
| `system_tests/` | FS### | End-to-end flows across both codebases | Playwright |

### Choosing a Category

- If it tests one function or one IPC handler -> `unit_test`.
- If it tests a subsystem end-to-end (e.g., the projection engine reading from DB and returning results via IPC) -> `subsystem_test`.
- If it drives the Electron renderer and tests a user workflow -> `system_test`.

---

## Test Directory Structure

Each test lives in its own numbered subdirectory:

```
tests/
├── unit_tests/
│   ├── U001/
│   │   ├── U001.test.js
│   │   ├── mock_data.json
│   │   └── README.md
│   └── U002/
│       └── U002.test.js
├── subsystem_tests/
│   └── SS001/
│       ├── SS001.test.js
│       └── test_transactions.json
├── system_tests/
│   └── FS001/
│       ├── FS001.spec.js
│       └── FS001_data.json
└── test_catalog.md
```

### Test ID Assignment

- IDs are auto-incremented within each category (U001, U002, ... SS001, SS002, etc.).
- Before creating a new test, read `test_catalog.md` to find the next available ID.
- IDs are never reused, even if a test is deleted.

---

## Frameworks and Tools

### Jest (Unit and Subsystem Tests)

All unit and subsystem tests use **Jest**.

- Test files are named `<ID>.test.js`.
- Use `describe()` blocks to group related assertions.
- Use `test()` or `it()` for individual assertions.
- Do not use arrow functions for callbacks. Use regular `function` declarations.

```javascript
describe('calculateProjectedBalance', function()
{
    test('returns correct balance with one paycheck and one CC payment', async function()
    {
        const mock_balances = {};
        mock_balances['boa_checking'] = 3000;

        const mock_deposits = [];
        mock_deposits.push({ account: 'boa_checking', amount: 1500, date: '2026-04-04' });

        const mock_payments = [];
        mock_payments.push({ account: 'boa_checking', amount: -800, date: '2026-04-10', label: 'Chase CC' });

        const projection_result = await calculateProjectedBalance('2026-04-15', mock_balances, mock_deposits, mock_payments);

        expect(projection_result['boa_checking']).toBe(3700);
    });
});
```

### Playwright (System Tests)

System tests that drive the Electron renderer use **Playwright**.

- Spec files are named `<ID>.spec.js`.
- Chrome browser profile lives in `temp/chrome_home/`.
- Tests must run headlessly.
- Use `page.waitForSelector()` and explicit waits. Never `page.waitForTimeout()` with arbitrary delays.

---

## Testing Financial Logic

The projection engine and recurring transaction detector contain critical financial logic. These require extra testing rigor:

### Projection Engine Tests

Must cover at minimum:

- Single checking account with one paycheck cycle
- Multiple checking accounts with split deposits
- Credit card payment using actual statement balance
- Credit card payment using projected average (statement period not closed)
- Mixed actual and projected payments in the same projection
- Projection that triggers a red flag (overdraw)
- Projection that triggers a yellow flag (below threshold)
- Edge case: projection date falls on a payday
- Edge case: projection date falls on a CC payment date
- Edge case: multiple CC payments on the same day

### Recurring Detector Tests

Must cover at minimum:

- Detecting bi-weekly paycheck deposits
- Detecting monthly credit card payments
- Handling paycheck amount variations (small raises, tax changes)
- Distinguishing recurring transactions from one-time transactions
- Handling gaps in recurring patterns (missed paycheck, skipped payment)

### Merchant Normalizer Tests

Must cover at minimum:

- Standard normalization (DoorDash, Amazon, Uber, etc.)
- Falling back to Plaid's merchant_name field
- User overrides taking precedence over auto-normalization
- Unknown merchants passing through unchanged

---

## Mocking Strategy

### Database Mocking

For unit tests that do not need a real database:

- Mock the database module's query functions using `jest.fn()`.
- Return predefined result objects in the format `{ result: 'SUCCESS', data: [...] }`.

For subsystem tests that need real queries:

- Use an in-memory SQLite database (no file, no encryption).
- Seed it with test data at the start of each test suite.
- Destroy it after the suite completes.

### Plaid Mocking

Never call real Plaid APIs in tests. Mock the provider abstraction layer:

- Return fixture data that matches Plaid's response format.
- Store fixture files in the test's subdirectory.
- Include both success and error response fixtures.

### Firebase Mocking

Never use real Firebase in unit or subsystem tests:

- Mock the Firebase Admin SDK's `verifyIdToken()` to return a predetermined user ID.
- For system tests, use Firebase Auth emulator if full auth flow testing is needed.

---

## Hard Requirements for All Tests

### 1. Runnable via `claudecode_run_tests.sh`

Every test must be executable through the standard test runner script:

```bash
# Run all tests
./bin/claudecode_run_tests.sh

# Run a specific test
./bin/claudecode_run_tests.sh U001
```

### 2. Pass/Fail Logged to File

Every test run must write its result to `logs/`:

```
logs/test_<ID>_YYYYMMDD.log
```

Log format:

```
[2026-03-15T14:32:01Z] [TEST] [U001] [PASS] calculateProjectedBalance - returns correct balance with one paycheck and one CC payment
[2026-03-15T14:32:01Z] [TEST] [U001] [FAIL] calculateProjectedBalance - triggers red flag on overdraw | Expected: RED | Got: null
```

Summary line at the end:

```
[2026-03-15T14:32:05Z] [TEST] [U001] [SUMMARY] 5 passed, 1 failed, 0 skipped
```

### 3. No Real Credentials

Tests must never use real Plaid tokens, real Firebase accounts, real bank data, or the production database encryption key. See mocking strategy above.

---

## `test_catalog.md` -- Auto-Generated Registry

> This file is maintained by Claude Code. Do not manually edit it.

Update `test_catalog.md` any time you create, delete, or significantly change a test.

### Format

```markdown
# Test Catalog

> Auto-generated by Claude Code. Do not manually edit.
> Last updated: YYYY-MM-DD

## Unit Tests

| ID | Description | File | Covers |
|----|-------------|------|--------|
| U001 | Projection engine - single account basic projection | unit_tests/U001/U001.test.js | `calculateProjectedBalance` in projection_engine |

## Subsystem Tests

| ID | Description | File | Covers |
|----|-------------|------|--------|
| SS001 | Plaid integration - full sync flow with mocked provider | subsystem_tests/SS001/SS001.test.js | `src/main/subsystems/plaid_integration/` |

## System Tests

| ID | Description | File | Covers |
|----|-------------|------|--------|
| FS001 | User can log in and view spending dashboard | system_tests/FS001/FS001.spec.js | Auth flow, spending page load, chart rendering |
```

---

## Test Isolation Requirements

- Tests must not depend on execution order.
- Tests must not share mutable state between test cases within the same file.
- Subsystem tests that create in-memory databases must destroy them after the suite completes.
- A failing test must not prevent other tests from running.
