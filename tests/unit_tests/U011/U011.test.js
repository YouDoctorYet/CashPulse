const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U011';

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
const recurring_detector = require('../../../electron-app/src/main/modules/recurring_detector/recurring_detector.js');

let db_initialized = false;

const PAYCHECK_DATES = [
    '2025-11-07', '2025-11-21', '2025-12-05', '2025-12-19', '2026-01-02',
    '2026-01-16', '2026-01-30', '2026-02-13'
];
const PAYCHECK_AMOUNTS = [-1500, -1510, -1495, -1505, -1500, -1515, -1500, -1505];

const NETFLIX_DATES = ['2025-11-15', '2025-12-15', '2026-01-15', '2026-02-15'];
const NETFLIX_AMOUNTS = [15.99, 15.99, 17.99, 17.99];

beforeAll(async function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u011');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask) VALUES (?, ?, ?, ?, ?, ?)",
        ['acct-det-001', 'item-det-001', 'Detect Bank', 'Checking', 'checking', '1111']
    );

    for (let i = 0; i < PAYCHECK_DATES.length; i++)
    {
        database_access.runDatabaseExecute(
            "INSERT OR IGNORE INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category, original_category, is_pending) VALUES (?, 1, ?, ?, ?, ?, ?, ?, 0)",
            ['tx-pay-' + i, PAYCHECK_DATES[i], PAYCHECK_AMOUNTS[i], 'DIRECT DEPOSIT', 'Direct Deposit', 'Payroll', 'Payroll']
        );
    }

    for (let i = 0; i < NETFLIX_DATES.length; i++)
    {
        database_access.runDatabaseExecute(
            "INSERT OR IGNORE INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category, original_category, is_pending) VALUES (?, 1, ?, ?, ?, ?, ?, ?, 0)",
            ['tx-net-' + i, NETFLIX_DATES[i], NETFLIX_AMOUNTS[i], 'NETFLIX.COM', 'Netflix', 'Entertainment', 'Entertainment']
        );
    }
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('Recurring detector - paycheck and expense detection', function()
{
    test('database initializes with migration v4 for detector test', function()
    {
        const index_result = database_access.runDatabaseQuery(
            "SELECT name FROM sqlite_master WHERE type='index' AND name='idx_recurring_patterns_key'",
            []
        );
        const index_exists = index_result['result'] == 'SUCCESS' && index_result['data'].length == 1;
        if (index_exists) { pass_count++; writeTestLog('PASS', 'database initializes with migration v4 for detector test'); }
        else { fail_count++; writeTestLog('FAIL', 'database initializes with migration v4 for detector test', JSON.stringify(index_result)); }
        expect(index_exists).toBe(true);
    });

    test('detectPaycheckDeposits finds bi-weekly pattern on checking account', function()
    {
        const patterns = recurring_detector.detectPaycheckDeposits(database_access);
        const paycheck_found = patterns.length > 0 && patterns[0]['pattern_type'] == 'paycheck';
        const frequency_correct = paycheck_found && patterns[0]['frequency_days'] == 14;
        const amount_reasonable = paycheck_found && patterns[0]['typical_amount'] > 1400 && patterns[0]['typical_amount'] < 1600;

        if (paycheck_found && frequency_correct && amount_reasonable) { pass_count++; writeTestLog('PASS', 'detectPaycheckDeposits finds bi-weekly pattern on checking account'); }
        else { fail_count++; writeTestLog('FAIL', 'detectPaycheckDeposits finds bi-weekly pattern on checking account', JSON.stringify(patterns)); }
        expect(paycheck_found).toBe(true);
        expect(frequency_correct).toBe(true);
        expect(amount_reasonable).toBe(true);
    });

    test('detectRecurringExpenses finds monthly Netflix pattern', function()
    {
        const patterns = recurring_detector.detectRecurringExpenses(database_access);
        const netflix_found = patterns.length > 0 && patterns[0]['description'] == 'Netflix';
        const frequency_correct = netflix_found && patterns[0]['frequency_days'] == 30;
        const amount_reasonable = netflix_found && patterns[0]['typical_amount'] > 14 && patterns[0]['typical_amount'] < 20;

        if (netflix_found && frequency_correct && amount_reasonable) { pass_count++; writeTestLog('PASS', 'detectRecurringExpenses finds monthly Netflix pattern'); }
        else { fail_count++; writeTestLog('FAIL', 'detectRecurringExpenses finds monthly Netflix pattern', JSON.stringify(patterns)); }
        expect(netflix_found).toBe(true);
        expect(frequency_correct).toBe(true);
        expect(amount_reasonable).toBe(true);
    });

    test('detectRecurringPatterns saves patterns to database', function()
    {
        const detect_result = recurring_detector.detectRecurringPatterns(database_access);
        const detect_success = detect_result['result'] == 'SUCCESS';
        const patterns_found = detect_result['patterns_found'] >= 2;

        const db_result = database_access.runDatabaseQuery(
            'SELECT COUNT(*) AS pattern_count FROM recurring_patterns',
            []
        );
        const db_count = db_result['result'] == 'SUCCESS' && db_result['data'][0]['pattern_count'] >= 2;

        if (detect_success && patterns_found && db_count) { pass_count++; writeTestLog('PASS', 'detectRecurringPatterns saves patterns to database'); }
        else { fail_count++; writeTestLog('FAIL', 'detectRecurringPatterns saves patterns to database', JSON.stringify(detect_result)); }
        expect(detect_success).toBe(true);
        expect(patterns_found).toBe(true);
        expect(db_count).toBe(true);
    });

    test('detectRecurringPatterns upserts without creating duplicates', function()
    {
        const count_before = database_access.runDatabaseQuery(
            'SELECT COUNT(*) AS cnt FROM recurring_patterns',
            []
        );
        const count_val_before = count_before['data'][0]['cnt'];

        recurring_detector.detectRecurringPatterns(database_access);

        const count_after = database_access.runDatabaseQuery(
            'SELECT COUNT(*) AS cnt FROM recurring_patterns',
            []
        );
        const count_val_after = count_after['data'][0]['cnt'];

        const no_duplicate = count_val_before == count_val_after;

        if (no_duplicate) { pass_count++; writeTestLog('PASS', 'detectRecurringPatterns upserts without creating duplicates'); }
        else { fail_count++; writeTestLog('FAIL', 'detectRecurringPatterns upserts without creating duplicates', 'before=' + count_val_before + ' after=' + count_val_after); }
        expect(no_duplicate).toBe(true);
    });

    test('detected paycheck pattern has valid next_projected_date', function()
    {
        const pattern_result = database_access.runDatabaseQuery(
            "SELECT next_projected_date FROM recurring_patterns WHERE pattern_type = 'paycheck'",
            []
        );
        const has_date = pattern_result['result'] == 'SUCCESS'
            && pattern_result['data'].length > 0
            && pattern_result['data'][0]['next_projected_date'] != null
            && pattern_result['data'][0]['next_projected_date'].length == 10;

        if (has_date) { pass_count++; writeTestLog('PASS', 'detected paycheck pattern has valid next_projected_date'); }
        else { fail_count++; writeTestLog('FAIL', 'detected paycheck pattern has valid next_projected_date', JSON.stringify(pattern_result['data'])); }
        expect(has_date).toBe(true);
    });

    test('non-recurring transactions do not produce patterns', function()
    {
        database_access.runDatabaseExecute(
            "INSERT OR IGNORE INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category, original_category, is_pending) VALUES (?, 1, ?, ?, ?, ?, ?, ?, 0)",
            ['tx-oneoff-001', '2026-01-10', 89.99, 'RANDOM STORE', 'Random Store', 'Shops', 'Shops']
        );

        recurring_detector.detectRecurringPatterns(database_access);

        const one_off_result = database_access.runDatabaseQuery(
            "SELECT COUNT(*) AS cnt FROM recurring_patterns WHERE description = 'Random Store'",
            []
        );
        const not_detected = one_off_result['result'] == 'SUCCESS' && one_off_result['data'][0]['cnt'] == 0;

        if (not_detected) { pass_count++; writeTestLog('PASS', 'non-recurring transactions do not produce patterns'); }
        else { fail_count++; writeTestLog('FAIL', 'non-recurring transactions do not produce patterns'); }
        expect(not_detected).toBe(true);
    });
});
