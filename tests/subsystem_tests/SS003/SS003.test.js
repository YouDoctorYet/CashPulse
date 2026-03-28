const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'SS003';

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
const merchant_normalizer = require('../../../electron-app/src/main/modules/merchant_normalizer/merchant_normalizer.js');

let db_initialized = false;

const SEED_TRANSACTIONS = [
    ['ss003-tx-001', 1, '2025-11-03', 250.00, 'AMZN MKTP US*AA1', null, 'Shops', 'Shops'],
    ['ss003-tx-002', 1, '2025-11-15', 45.00, 'DOORDASH*STORE1', null, 'Food & Drink', 'Food & Drink'],
    ['ss003-tx-003', 1, '2025-12-01', 180.00, 'AMZN MKTP US*BB2', null, 'Shops', 'Shops'],
    ['ss003-tx-004', 1, '2025-12-18', 35.00, 'STARBUCKS #456', null, 'Food & Drink', 'Food & Drink'],
    ['ss003-tx-005', 1, '2026-01-07', 320.00, 'AMZN MKTP US*CC3', null, 'Shops', 'Shops'],
    ['ss003-tx-006', 1, '2026-01-22', 60.00, 'UBER *TRIP123', null, 'Travel', 'Travel'],
    ['ss003-tx-007', 2, '2026-01-30', 95.00, 'TARGET #789', null, 'Shops', 'Shops'],
    ['ss003-tx-008', 1, '2026-02-05', 55.00, 'DOORDASH*STORE2', null, 'Food & Drink', 'Food & Drink'],
    ['ss003-tx-009', 1, '2026-02-19', 140.00, 'WALMART STORE', null, 'Shops', 'Shops'],
    ['ss003-tx-010', 1, '2026-03-03', 200.00, 'AMZN MKTP US*DD4', null, 'Shops', 'Shops'],
    ['ss003-tx-011', 1, '2026-03-14', -1800.00, 'DIRECT DEPOSIT', null, 'Payroll', 'Payroll'],
    ['ss003-tx-012', 2, '2026-03-22', 75.00, 'NETFLIX.COM', null, 'Entertainment', 'Entertainment']
];

beforeAll(async function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_ss003');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask) VALUES (1, ?, ?, ?, ?, ?, ?)",
        ['acct-ss003-chk', 'item-ss003', 'SS003 Bank', 'Checking', 'checking', '1111']
    );
    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask) VALUES (2, ?, ?, ?, ?, ?, ?)",
        ['acct-ss003-cc', 'item-ss003', 'SS003 Bank', 'Credit Card', 'credit', '2222']
    );

    merchant_normalizer.clearOverrideCache();

    for (const tx_data of SEED_TRANSACTIONS)
    {
        const raw_name = tx_data[4];
        const normalized_name = merchant_normalizer.normalizeMerchantName(raw_name, null, database_access);
        const full_tx_data = [tx_data[0], tx_data[1], tx_data[2], tx_data[3], raw_name, normalized_name, tx_data[6], tx_data[7]];
        database_access.runDatabaseExecute(
            "INSERT OR IGNORE INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category, original_category, is_pending) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)",
            full_tx_data
        );
    }
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('Spending dashboard data flow — full subsystem', function()
{
    test('database seeds with correct transaction count', function()
    {
        const count_result = database_access.runDatabaseQuery(
            "SELECT COUNT(*) AS tx_count FROM transactions",
            []
        );
        const count_correct = count_result['result'] == 'SUCCESS' && count_result['data'][0]['tx_count'] == 12;

        if (count_correct) { pass_count++; writeTestLog('PASS', 'database seeds with correct transaction count'); }
        else { fail_count++; writeTestLog('FAIL', 'database seeds with correct transaction count', 'count=' + count_result['data'][0]['tx_count']); }
        expect(count_correct).toBe(true);
    });

    test('merchant names are normalized correctly during seeding', function()
    {
        const amazon_result = database_access.runDatabaseQuery(
            "SELECT DISTINCT normalized_merchant_name FROM transactions WHERE raw_merchant_name LIKE 'AMZN MKTP US%'",
            []
        );
        const all_amazon = amazon_result['result'] == 'SUCCESS'
            && amazon_result['data'].length == 1
            && amazon_result['data'][0]['normalized_merchant_name'] == 'Amazon';

        const doordash_result = database_access.runDatabaseQuery(
            "SELECT DISTINCT normalized_merchant_name FROM transactions WHERE raw_merchant_name LIKE 'DOORDASH%'",
            []
        );
        const all_doordash = doordash_result['result'] == 'SUCCESS'
            && doordash_result['data'].length == 1
            && doordash_result['data'][0]['normalized_merchant_name'] == 'DoorDash';

        if (all_amazon && all_doordash) { pass_count++; writeTestLog('PASS', 'merchant names are normalized correctly during seeding'); }
        else { fail_count++; writeTestLog('FAIL', 'merchant names are normalized correctly during seeding'); }
        expect(all_amazon).toBe(true);
        expect(all_doordash).toBe(true);
    });

    test('spending by category sums correctly across all accounts', function()
    {
        const category_sql = `
            SELECT t.category, SUM(t.amount) AS total_amount, COUNT(*) AS transaction_count
              FROM transactions t
             WHERE t.amount > 0 AND t.is_pending = 0
          GROUP BY t.category
          ORDER BY total_amount DESC
        `;
        const query_result = database_access.runDatabaseQuery(category_sql, []);

        const shops_row = query_result['data'].find(function(row) { return row['category'] == 'Shops'; });
        const food_row = query_result['data'].find(function(row) { return row['category'] == 'Food & Drink'; });

        const shops_total_correct = shops_row && Math.abs(shops_row['total_amount'] - 1185.00) < 0.01;
        const food_total_correct = food_row && Math.abs(food_row['total_amount'] - 135.00) < 0.01;
        const no_payroll = !query_result['data'].find(function(row) { return row['category'] == 'Payroll'; });

        if (shops_total_correct && food_total_correct && no_payroll) { pass_count++; writeTestLog('PASS', 'spending by category sums correctly across all accounts'); }
        else { fail_count++; writeTestLog('FAIL', 'spending by category sums correctly across all accounts', JSON.stringify(query_result['data'])); }
        expect(shops_total_correct).toBe(true);
        expect(food_total_correct).toBe(true);
        expect(no_payroll).toBe(true);
    });

    test('top merchant is Amazon with correct aggregated total', function()
    {
        const merchant_sql = `
            SELECT t.normalized_merchant_name AS merchant_name, SUM(t.amount) AS total_amount
              FROM transactions t
             WHERE t.amount > 0 AND t.is_pending = 0
          GROUP BY t.normalized_merchant_name
          ORDER BY total_amount DESC
             LIMIT 1
        `;
        const query_result = database_access.runDatabaseQuery(merchant_sql, []);
        const amazon_is_top = query_result['result'] == 'SUCCESS'
            && query_result['data'].length == 1
            && query_result['data'][0]['merchant_name'] == 'Amazon';
        const amazon_total_correct = amazon_is_top
            && Math.abs(query_result['data'][0]['total_amount'] - 950.00) < 0.01;

        if (amazon_is_top && amazon_total_correct) { pass_count++; writeTestLog('PASS', 'top merchant is Amazon with correct aggregated total'); }
        else { fail_count++; writeTestLog('FAIL', 'top merchant is Amazon with correct aggregated total', JSON.stringify(query_result['data'])); }
        expect(amazon_is_top).toBe(true);
        expect(amazon_total_correct).toBe(true);
    });

    test('monthly totals produce correct month count and ordering', function()
    {
        const monthly_sql = `
            SELECT strftime('%Y-%m', t.date) AS year_month, SUM(t.amount) AS total_amount
              FROM transactions t
             WHERE t.amount > 0 AND t.is_pending = 0
          GROUP BY year_month
          ORDER BY year_month ASC
        `;
        const query_result = database_access.runDatabaseQuery(monthly_sql, []);

        const month_count_correct = query_result['result'] == 'SUCCESS' && query_result['data'].length == 5;
        const first_month_correct = month_count_correct && query_result['data'][0]['year_month'] == '2025-11';
        const last_month_correct = month_count_correct && query_result['data'][4]['year_month'] == '2026-03';

        if (month_count_correct && first_month_correct && last_month_correct) { pass_count++; writeTestLog('PASS', 'monthly totals produce correct month count and ordering'); }
        else { fail_count++; writeTestLog('FAIL', 'monthly totals produce correct month count and ordering', JSON.stringify(query_result['data'])); }
        expect(month_count_correct).toBe(true);
        expect(first_month_correct).toBe(true);
        expect(last_month_correct).toBe(true);
    });

    test('account filter isolates single account spending correctly', function()
    {
        const account1_sql = `
            SELECT SUM(t.amount) AS total_amount
              FROM transactions t
             WHERE t.amount > 0 AND t.is_pending = 0 AND t.account_id = 1
        `;
        const account2_sql = `
            SELECT SUM(t.amount) AS total_amount
              FROM transactions t
             WHERE t.amount > 0 AND t.is_pending = 0 AND t.account_id = 2
        `;
        const acct1_result = database_access.runDatabaseQuery(account1_sql, []);
        const acct2_result = database_access.runDatabaseQuery(account2_sql, []);

        const acct1_total = acct1_result['data'][0]['total_amount'];
        const acct2_total = acct2_result['data'][0]['total_amount'];
        const acct1_correct = Math.abs(acct1_total - 1285.00) < 0.01;
        const acct2_correct = Math.abs(acct2_total - 170.00) < 0.01;

        if (acct1_correct && acct2_correct) { pass_count++; writeTestLog('PASS', 'account filter isolates single account spending correctly'); }
        else { fail_count++; writeTestLog('FAIL', 'account filter isolates single account spending correctly', 'acct1=' + acct1_total + ' acct2=' + acct2_total); }
        expect(acct1_correct).toBe(true);
        expect(acct2_correct).toBe(true);
    });

    test('inline edit flow: category override stores rule and updates transaction', function()
    {
        const tx_id_result = database_access.runDatabaseQuery(
            "SELECT id FROM transactions WHERE plaid_transaction_id = ?",
            ['ss003-tx-002']
        );
        const tx_id = tx_id_result['data'][0]['id'];

        database_access.runDatabaseExecute(
            "UPDATE transactions SET category = ?, updated_at = datetime('now') WHERE id = ?",
            ['Restaurants', tx_id]
        );
        database_access.runDatabaseExecute(
            `INSERT INTO category_overrides (original_category, new_category)
                  VALUES (?, ?)
             ON CONFLICT(original_category) DO UPDATE SET new_category = excluded.new_category,
                                                           updated_at = datetime('now')`,
            ['Food & Drink', 'Restaurants']
        );

        const tx_verify = database_access.runDatabaseQuery(
            "SELECT category FROM transactions WHERE id = ?",
            [tx_id]
        );
        const rule_verify = database_access.runDatabaseQuery(
            "SELECT new_category FROM category_overrides WHERE original_category = ?",
            ['Food & Drink']
        );

        const tx_updated = tx_verify['data'][0]['category'] == 'Restaurants';
        const rule_stored = rule_verify['data'].length == 1 && rule_verify['data'][0]['new_category'] == 'Restaurants';

        if (tx_updated && rule_stored) { pass_count++; writeTestLog('PASS', 'inline edit flow: category override stores rule and updates transaction'); }
        else { fail_count++; writeTestLog('FAIL', 'inline edit flow: category override stores rule and updates transaction'); }
        expect(tx_updated).toBe(true);
        expect(rule_stored).toBe(true);
    });

    test('drill-down category filter returns subset of transactions', function()
    {
        const query_result = database_access.runDatabaseQuery(
            "SELECT plaid_transaction_id FROM transactions WHERE amount > 0 AND is_pending = 0 AND category = ? ORDER BY date ASC",
            ['Travel']
        );
        const travel_count_correct = query_result['result'] == 'SUCCESS' && query_result['data'].length == 1;
        const travel_tx_correct = travel_count_correct && query_result['data'][0]['plaid_transaction_id'] == 'ss003-tx-006';

        if (travel_count_correct && travel_tx_correct) { pass_count++; writeTestLog('PASS', 'drill-down category filter returns subset of transactions'); }
        else { fail_count++; writeTestLog('FAIL', 'drill-down category filter returns subset of transactions', JSON.stringify(query_result['data'])); }
        expect(travel_count_correct).toBe(true);
        expect(travel_tx_correct).toBe(true);
    });

    test('drill-down month filter returns only that months transactions', function()
    {
        const query_result = database_access.runDatabaseQuery(
            "SELECT COUNT(*) AS tx_count FROM transactions WHERE amount > 0 AND is_pending = 0 AND date >= ? AND date <= ?",
            ['2026-02-01', '2026-02-28']
        );
        const feb_count_correct = query_result['result'] == 'SUCCESS' && query_result['data'][0]['tx_count'] == 2;

        if (feb_count_correct) { pass_count++; writeTestLog('PASS', 'drill-down month filter returns only that months transactions'); }
        else { fail_count++; writeTestLog('FAIL', 'drill-down month filter returns only that months transactions', 'count=' + query_result['data'][0]['tx_count']); }
        expect(feb_count_correct).toBe(true);
    });
});
