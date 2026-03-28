const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U010';

let pass_count = 0;
let fail_count = 0;
let test_log_lines = [];

function writeTestLog(status_text, test_name, extra_info)
{
    const timestamp_string = new Date().toISOString();
    let log_line = '[' + timestamp_string + '] [TEST] [' + TEST_ID + '] [' + status_text + '] ' + test_name;
    if (extra_info) log_line = log_line + ' | ' + extra_info;
    test_log_lines.push(log_line);
}

function flushTestLogs()
{
    if (!fs.existsSync(LOGS_DIR)) fs.mkdirSync(LOGS_DIR, { recursive: true });
    const date_string = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const log_file_path = path.join(LOGS_DIR, 'test_' + TEST_ID + '_' + date_string + '.log');
    const summary_line = '[' + new Date().toISOString() + '] [TEST] [' + TEST_ID + '] [SUMMARY] ' + pass_count + ' passed, ' + fail_count + ' failed, 0 skipped';
    test_log_lines.push(summary_line);
    fs.writeFileSync(log_file_path, test_log_lines.join('\n') + '\n');
}

const mock_credential_store = {};
const mock_stored_values = {};

mock_credential_store['initializeCredentialStore'] = function() { return { result: 'SUCCESS' }; };
mock_credential_store['storeCredential'] = function(key, value) { mock_stored_values[key] = value; return { result: 'SUCCESS' }; };
mock_credential_store['retrieveCredential'] = function(key)
{
    if (!mock_stored_values[key]) return { result: 'ERROR', message: 'not found' };
    return { result: 'SUCCESS', value: mock_stored_values[key] };
};
mock_credential_store['checkCredentialExists'] = function(key)
{
    return { result: 'SUCCESS', exists: mock_stored_values[key] !== undefined };
};
mock_credential_store['deleteCredential'] = function(key) { delete mock_stored_values[key]; return { result: 'SUCCESS' }; };

const database_access = require('../../../electron-app/src/main/modules/database_access/database_access.js');

let db_initialized = false;

beforeAll(async function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u010');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask) VALUES (?, ?, ?, ?, ?, ?)",
        ['acct-filter-001', 'item-filter-001', 'Filter Bank', 'Checking', 'checking', '0001']
    );
    database_access.runDatabaseExecute(
        "INSERT INTO accounts (plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask) VALUES (?, ?, ?, ?, ?, ?)",
        ['acct-filter-002', 'item-filter-001', 'Filter Bank', 'Savings', 'savings', '0002']
    );

    const transactions = [
        ['tx-filter-001', 1, '2025-12-15', 50.00, 'AMAZON', 'Amazon', 'Shops', 'Shops'],
        ['tx-filter-002', 1, '2026-01-05', 30.00, 'STARBUCKS', 'Starbucks', 'Food & Drink', 'Food & Drink'],
        ['tx-filter-003', 1, '2026-01-20', 100.00, 'WALMART', 'Walmart', 'Shops', 'Shops'],
        ['tx-filter-004', 2, '2026-01-25', 200.00, 'TARGET', 'Target', 'Shops', 'Shops'],
        ['tx-filter-005', 1, '2026-02-10', 75.00, 'UBER', 'Uber', 'Travel', 'Travel'],
        ['tx-filter-006', 1, '2026-03-05', 45.00, 'DOORDASH', 'DoorDash', 'Food & Drink', 'Food & Drink'],
        ['tx-filter-007', 1, '2026-03-20', 150.00, 'BEST BUY', 'Best Buy', 'Shops', 'Shops']
    ];

    for (const tx_data of transactions)
    {
        database_access.runDatabaseExecute(
            "INSERT OR IGNORE INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category, original_category, is_pending) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)",
            tx_data
        );
    }
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('Date range and account filtering', function()
{
    test('database initializes for filter test', function()
    {
        if (db_initialized) { pass_count++; writeTestLog('PASS', 'database initializes for filter test'); }
        else { fail_count++; writeTestLog('FAIL', 'database initializes for filter test'); }
        expect(db_initialized).toBe(true);
    });

    test('date range filter excludes transactions outside the range', function()
    {
        const query_result = database_access.runDatabaseQuery(
            "SELECT COUNT(*) AS tx_count FROM transactions WHERE amount > 0 AND date >= ? AND date <= ?",
            ['2026-01-01', '2026-01-31']
        );
        const count_correct = query_result['result'] == 'SUCCESS' && query_result['data'][0]['tx_count'] == 3;

        if (count_correct) { pass_count++; writeTestLog('PASS', 'date range filter excludes transactions outside the range'); }
        else { fail_count++; writeTestLog('FAIL', 'date range filter excludes transactions outside the range', 'count=' + query_result['data'][0]['tx_count']); }
        expect(count_correct).toBe(true);
    });

    test('start date boundary is inclusive', function()
    {
        const query_result = database_access.runDatabaseQuery(
            "SELECT plaid_transaction_id FROM transactions WHERE amount > 0 AND date >= ? AND date <= ?",
            ['2026-01-05', '2026-01-05']
        );
        const boundary_included = query_result['result'] == 'SUCCESS'
            && query_result['data'].length == 1
            && query_result['data'][0]['plaid_transaction_id'] == 'tx-filter-002';

        if (boundary_included) { pass_count++; writeTestLog('PASS', 'start date boundary is inclusive'); }
        else { fail_count++; writeTestLog('FAIL', 'start date boundary is inclusive', JSON.stringify(query_result['data'])); }
        expect(boundary_included).toBe(true);
    });

    test('end date boundary is inclusive', function()
    {
        const query_result = database_access.runDatabaseQuery(
            "SELECT plaid_transaction_id FROM transactions WHERE amount > 0 AND date >= ? AND date <= ?",
            ['2026-03-20', '2026-03-20']
        );
        const boundary_included = query_result['result'] == 'SUCCESS'
            && query_result['data'].length == 1
            && query_result['data'][0]['plaid_transaction_id'] == 'tx-filter-007';

        if (boundary_included) { pass_count++; writeTestLog('PASS', 'end date boundary is inclusive'); }
        else { fail_count++; writeTestLog('FAIL', 'end date boundary is inclusive', JSON.stringify(query_result['data'])); }
        expect(boundary_included).toBe(true);
    });

    test('account filter restricts to single account', function()
    {
        const account1_result = database_access.runDatabaseQuery(
            "SELECT COUNT(*) AS tx_count FROM transactions WHERE amount > 0 AND account_id = ?",
            [1]
        );
        const account2_result = database_access.runDatabaseQuery(
            "SELECT COUNT(*) AS tx_count FROM transactions WHERE amount > 0 AND account_id = ?",
            [2]
        );
        const acct1_count = account1_result['data'][0]['tx_count'];
        const acct2_count = account2_result['data'][0]['tx_count'];

        const counts_correct = acct1_count == 6 && acct2_count == 1;

        if (counts_correct) { pass_count++; writeTestLog('PASS', 'account filter restricts to single account'); }
        else { fail_count++; writeTestLog('FAIL', 'account filter restricts to single account', 'acct1=' + acct1_count + ' acct2=' + acct2_count); }
        expect(acct1_count).toBe(6);
        expect(acct2_count).toBe(1);
    });

    test('category filter returns only matching transactions', function()
    {
        const query_result = database_access.runDatabaseQuery(
            "SELECT plaid_transaction_id FROM transactions WHERE amount > 0 AND category = ? ORDER BY date ASC",
            ['Food & Drink']
        );
        const count_correct = query_result['result'] == 'SUCCESS' && query_result['data'].length == 2;
        const ids_correct = count_correct
            && query_result['data'][0]['plaid_transaction_id'] == 'tx-filter-002'
            && query_result['data'][1]['plaid_transaction_id'] == 'tx-filter-006';

        if (count_correct && ids_correct) { pass_count++; writeTestLog('PASS', 'category filter returns only matching transactions'); }
        else { fail_count++; writeTestLog('FAIL', 'category filter returns only matching transactions', JSON.stringify(query_result['data'])); }
        expect(count_correct).toBe(true);
        expect(ids_correct).toBe(true);
    });

    test('merchant filter returns only matching transactions', function()
    {
        const query_result = database_access.runDatabaseQuery(
            "SELECT COUNT(*) AS tx_count FROM transactions WHERE amount > 0 AND normalized_merchant_name = ?",
            ['Amazon']
        );
        const merchant_count = query_result['data'][0]['tx_count'];
        const count_correct = merchant_count == 1;

        if (count_correct) { pass_count++; writeTestLog('PASS', 'merchant filter returns only matching transactions'); }
        else { fail_count++; writeTestLog('FAIL', 'merchant filter returns only matching transactions', 'count=' + merchant_count); }
        expect(count_correct).toBe(true);
    });

    test('combined date and account filter works correctly', function()
    {
        const query_result = database_access.runDatabaseQuery(
            "SELECT COUNT(*) AS tx_count FROM transactions WHERE amount > 0 AND date >= ? AND date <= ? AND account_id = ?",
            ['2026-01-01', '2026-01-31', 1]
        );
        const count_correct = query_result['result'] == 'SUCCESS' && query_result['data'][0]['tx_count'] == 2;

        if (count_correct) { pass_count++; writeTestLog('PASS', 'combined date and account filter works correctly'); }
        else { fail_count++; writeTestLog('FAIL', 'combined date and account filter works correctly', 'count=' + query_result['data'][0]['tx_count']); }
        expect(count_correct).toBe(true);
    });

    test('empty date range returns no results', function()
    {
        const query_result = database_access.runDatabaseQuery(
            "SELECT COUNT(*) AS tx_count FROM transactions WHERE amount > 0 AND date >= ? AND date <= ?",
            ['2020-01-01', '2020-12-31']
        );
        const is_empty = query_result['result'] == 'SUCCESS' && query_result['data'][0]['tx_count'] == 0;

        if (is_empty) { pass_count++; writeTestLog('PASS', 'empty date range returns no results'); }
        else { fail_count++; writeTestLog('FAIL', 'empty date range returns no results', 'count=' + query_result['data'][0]['tx_count']); }
        expect(is_empty).toBe(true);
    });
});
