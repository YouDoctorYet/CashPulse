const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U008';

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
    if (!fs.existsSync(LOGS_DIR))
    {
        fs.mkdirSync(LOGS_DIR, { recursive: true });
    }
    const date_string = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const log_file_path = path.join(LOGS_DIR, 'test_' + TEST_ID + '_' + date_string + '.log');
    const summary_line = '[' + new Date().toISOString() + '] [TEST] [' + TEST_ID + '] [SUMMARY] ' + pass_count + ' passed, ' + fail_count + ' failed, 0 skipped';
    test_log_lines.push(summary_line);
    fs.writeFileSync(log_file_path, test_log_lines.join('\n') + '\n');
}

const mock_credential_store = {};
const mock_stored_values = {};

mock_credential_store['initializeCredentialStore'] = function(app_data_path) { return { result: 'SUCCESS' }; };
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
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u008');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';

    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask) VALUES (?, ?, ?, ?, ?, ?)",
        ['acct-agg-001', 'item-agg-001', 'Test Bank', 'Checking', 'checking', '1234']
    );

    const transactions = [
        ['tx-agg-001', 1, '2026-01-10', 45.00, 'DOORDASH*123', 'DoorDash', 'Food & Drink', 'Food & Drink'],
        ['tx-agg-002', 1, '2026-01-15', 120.00, 'AMZN MKTP US*AB1', 'Amazon', 'Shops', 'Shops'],
        ['tx-agg-003', 1, '2026-02-05', 30.00, 'DOORDASH*456', 'DoorDash', 'Food & Drink', 'Food & Drink'],
        ['tx-agg-004', 1, '2026-02-12', 55.00, 'STARBUCKS #123', 'Starbucks', 'Food & Drink', 'Food & Drink'],
        ['tx-agg-005', 1, '2026-02-20', 200.00, 'AMZN MKTP US*CD2', 'Amazon', 'Shops', 'Shops'],
        ['tx-agg-006', 1, '2026-03-01', -1500.00, 'PAYROLL DIRECT DEP', 'Payroll', 'Payroll', 'Payroll'],
        ['tx-agg-007', 1, '2026-03-08', 15.00, 'NETFLIX.COM', 'Netflix', 'Entertainment', 'Entertainment']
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

describe('Spending aggregation queries', function()
{
    test('database initializes for aggregation test', function()
    {
        if (db_initialized) { pass_count++; writeTestLog('PASS', 'database initializes for aggregation test'); }
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', 'database initializes for aggregation test'); }
        expect(db_initialized).toBe(true);
    });

    test('migration v3 category overrides unique index exists', function()
    {
        const index_result = database_access.runDatabaseQuery(
            "SELECT name FROM sqlite_master WHERE type='index' AND name='idx_category_overrides_original'",
            []
        );
        const index_exists = index_result['result'] == 'SUCCESS' && index_result['data'].length == 1;
        if (index_exists) { pass_count++; writeTestLog('PASS', 'migration v3 category overrides unique index exists'); }
        if (!index_exists) { fail_count++; writeTestLog('FAIL', 'migration v3 category overrides unique index exists', JSON.stringify(index_result)); }
        expect(index_exists).toBe(true);
    });

    test('spending by category sums positive amounts only', function()
    {
        const category_sql = `
            SELECT t.category, SUM(t.amount) AS total_amount, COUNT(*) AS transaction_count
              FROM transactions t
             WHERE t.amount > 0 AND t.is_pending = 0
          GROUP BY t.category
          ORDER BY total_amount DESC
        `;
        const query_result = database_access.runDatabaseQuery(category_sql, []);

        const is_correct = query_result['result'] == 'SUCCESS' && query_result['data'].length > 0;
        const food_row = query_result['data'].find(function(row) { return row['category'] == 'Food & Drink'; });
        const food_total_correct = food_row && Math.abs(food_row['total_amount'] - 130.00) < 0.01;

        if (is_correct && food_total_correct) { pass_count++; writeTestLog('PASS', 'spending by category sums positive amounts only'); }
        else { fail_count++; writeTestLog('FAIL', 'spending by category sums positive amounts only', JSON.stringify(query_result['data'])); }

        expect(query_result['result']).toBe('SUCCESS');
        expect(food_total_correct).toBe(true);
    });

    test('spending by category excludes negative amounts (income/credits)', function()
    {
        const category_sql = `
            SELECT t.category, SUM(t.amount) AS total_amount
              FROM transactions t
             WHERE t.amount > 0 AND t.is_pending = 0
          GROUP BY t.category
        `;
        const query_result = database_access.runDatabaseQuery(category_sql, []);
        const payroll_row = query_result['data'].find(function(row) { return row['category'] == 'Payroll'; });

        if (!payroll_row) { pass_count++; writeTestLog('PASS', 'spending by category excludes negative amounts (income/credits)'); }
        else { fail_count++; writeTestLog('FAIL', 'spending by category excludes negative amounts (income/credits)', 'payroll row found: ' + JSON.stringify(payroll_row)); }

        expect(payroll_row).toBeUndefined();
    });

    test('spending by merchant returns correct top merchants', function()
    {
        const merchant_sql = `
            SELECT t.normalized_merchant_name AS merchant_name, SUM(t.amount) AS total_amount
              FROM transactions t
             WHERE t.amount > 0 AND t.is_pending = 0
          GROUP BY t.normalized_merchant_name
          ORDER BY total_amount DESC
        `;
        const query_result = database_access.runDatabaseQuery(merchant_sql, []);

        const is_correct = query_result['result'] == 'SUCCESS' && query_result['data'].length > 0;
        const top_merchant = query_result['data'][0];
        const amazon_is_top = top_merchant && top_merchant['merchant_name'] == 'Amazon';
        const amazon_total_correct = top_merchant && Math.abs(top_merchant['total_amount'] - 320.00) < 0.01;

        if (is_correct && amazon_is_top && amazon_total_correct) { pass_count++; writeTestLog('PASS', 'spending by merchant returns correct top merchants'); }
        else { fail_count++; writeTestLog('FAIL', 'spending by merchant returns correct top merchants', JSON.stringify(query_result['data'])); }

        expect(query_result['result']).toBe('SUCCESS');
        expect(amazon_is_top).toBe(true);
        expect(amazon_total_correct).toBe(true);
    });

    test('monthly totals group correctly by year-month', function()
    {
        const monthly_sql = `
            SELECT strftime('%Y-%m', t.date) AS year_month, SUM(t.amount) AS total_amount, COUNT(*) AS transaction_count
              FROM transactions t
             WHERE t.amount > 0 AND t.is_pending = 0
          GROUP BY year_month
          ORDER BY year_month ASC
        `;
        const query_result = database_access.runDatabaseQuery(monthly_sql, []);

        const is_correct = query_result['result'] == 'SUCCESS' && query_result['data'].length == 3;
        const jan_row = query_result['data'].find(function(row) { return row['year_month'] == '2026-01'; });
        const jan_total_correct = jan_row && Math.abs(jan_row['total_amount'] - 165.00) < 0.01;
        const feb_row = query_result['data'].find(function(row) { return row['year_month'] == '2026-02'; });
        const feb_total_correct = feb_row && Math.abs(feb_row['total_amount'] - 285.00) < 0.01;

        if (is_correct && jan_total_correct && feb_total_correct) { pass_count++; writeTestLog('PASS', 'monthly totals group correctly by year-month'); }
        else { fail_count++; writeTestLog('FAIL', 'monthly totals group correctly by year-month', JSON.stringify(query_result['data'])); }

        expect(query_result['result']).toBe('SUCCESS');
        expect(query_result['data'].length).toBe(3);
        expect(jan_total_correct).toBe(true);
        expect(feb_total_correct).toBe(true);
    });

    test('date range filter restricts spending results', function()
    {
        const monthly_sql = `
            SELECT strftime('%Y-%m', t.date) AS year_month, SUM(t.amount) AS total_amount
              FROM transactions t
             WHERE t.amount > 0 AND t.is_pending = 0
               AND t.date >= ? AND t.date <= ?
          GROUP BY year_month
          ORDER BY year_month ASC
        `;
        const query_result = database_access.runDatabaseQuery(monthly_sql, ['2026-01-01', '2026-01-31']);

        const is_correct = query_result['result'] == 'SUCCESS' && query_result['data'].length == 1;
        const jan_only = is_correct && query_result['data'][0]['year_month'] == '2026-01';

        if (is_correct && jan_only) { pass_count++; writeTestLog('PASS', 'date range filter restricts spending results'); }
        else { fail_count++; writeTestLog('FAIL', 'date range filter restricts spending results', JSON.stringify(query_result['data'])); }

        expect(query_result['result']).toBe('SUCCESS');
        expect(query_result['data'].length).toBe(1);
        expect(jan_only).toBe(true);
    });

    test('account filter restricts spending to specific account', function()
    {
        const category_sql = `
            SELECT t.category, SUM(t.amount) AS total_amount
              FROM transactions t
             WHERE t.amount > 0 AND t.is_pending = 0
               AND t.account_id = ?
          GROUP BY t.category
        `;
        const query_result = database_access.runDatabaseQuery(category_sql, [1]);
        const has_data = query_result['result'] == 'SUCCESS' && query_result['data'].length > 0;

        const empty_result = database_access.runDatabaseQuery(category_sql, [9999]);
        const is_empty = empty_result['result'] == 'SUCCESS' && empty_result['data'].length == 0;

        if (has_data && is_empty) { pass_count++; writeTestLog('PASS', 'account filter restricts spending to specific account'); }
        else { fail_count++; writeTestLog('FAIL', 'account filter restricts spending to specific account'); }

        expect(has_data).toBe(true);
        expect(is_empty).toBe(true);
    });
});
