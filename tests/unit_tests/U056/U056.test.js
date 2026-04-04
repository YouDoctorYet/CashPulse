const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U056';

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

beforeAll(function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u056');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (plaid_account_id, institution_name, account_name, account_type, account_mask) VALUES (?, ?, ?, ?, ?)",
        ['acct-u056-001', 'Bank of America', 'BOA Checking', 'checking', '6666']
    );

    const paycheck_dates = [
        '2025-11-07', '2025-11-21', '2025-12-05', '2025-12-19',
        '2026-01-02', '2026-01-16', '2026-01-30', '2026-02-13',
        '2026-02-27', '2026-03-13'
    ];
    const paycheck_amounts = [-2215, -2220, -2208, -2225, -2210, -2218, -2205, -2222, -2212, -2219];
    for (let i = 0; i < paycheck_dates.length; i++)
    {
        database_access.runDatabaseExecute(
            "INSERT OR IGNORE INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category, original_category, is_pending) VALUES (?, 1, ?, ?, ?, ?, ?, ?, 0)",
            ['tx-u056-pay-' + i, paycheck_dates[i], paycheck_amounts[i], 'DIRECT DEP ACME CORP', 'Acme Corp', 'Payroll', 'Payroll']
        );
    }
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('Paycheck amount accuracy against real pattern', function()
{
    test('detected amount is within 5% of actual paycheck amount', function()
    {
        const test_name = 'detected amount is within 5% of actual paycheck amount';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const actual_paycheck = 2215;
        const tolerance = actual_paycheck * 0.05;
        const lower_bound = actual_paycheck - tolerance;
        const upper_bound = actual_paycheck + tolerance;

        const patterns = recurring_detector.detectPaycheckDeposits(database_access);
        expect(patterns.length).toBeGreaterThanOrEqual(1);

        const detected_amount = patterns[0]['typical_amount'];
        const within_tolerance = detected_amount >= lower_bound && detected_amount <= upper_bound;

        if (within_tolerance) { pass_count++; writeTestLog('PASS', test_name, 'detected=' + detected_amount + ' actual~=' + actual_paycheck); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'detected=' + detected_amount + ' expected ' + lower_bound + '-' + upper_bound); }
        expect(within_tolerance).toBe(true);
    });

    test('median handles slight paycheck variations correctly', function()
    {
        const test_name = 'median handles slight paycheck variations correctly';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const patterns = recurring_detector.detectPaycheckDeposits(database_access);
        const detected_amount = patterns[0]['typical_amount'];
        const is_stable = detected_amount > 2200 && detected_amount < 2230;

        if (is_stable) { pass_count++; writeTestLog('PASS', test_name, 'detected=' + detected_amount); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'detected=' + detected_amount + ' expected 2200-2230'); }
        expect(is_stable).toBe(true);
    });

    test('pattern type is paycheck', function()
    {
        const test_name = 'pattern type is paycheck';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const patterns = recurring_detector.detectPaycheckDeposits(database_access);
        const is_paycheck = patterns[0]['pattern_type'] == 'paycheck';

        if (is_paycheck) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name); }
        expect(is_paycheck).toBe(true);
    });

    test('frequency is bi-weekly (14 days)', function()
    {
        const test_name = 'frequency is bi-weekly (14 days)';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const patterns = recurring_detector.detectPaycheckDeposits(database_access);
        const is_14 = patterns[0]['frequency_days'] == 14;

        if (is_14) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'frequency=' + patterns[0]['frequency_days']); }
        expect(is_14).toBe(true);
    });
});
