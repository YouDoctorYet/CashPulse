const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U055';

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
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u055');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (plaid_account_id, institution_name, account_name, account_type, account_mask) VALUES (?, ?, ?, ?, ?)",
        ['acct-u055-001', 'Bank of America', 'BOA Checking', 'checking', '5555']
    );

    const paycheck_dates = [
        '2025-11-07', '2025-11-21', '2025-12-05', '2025-12-19',
        '2026-01-02', '2026-01-16', '2026-01-30', '2026-02-13'
    ];
    const paycheck_amounts = [-2200, -2210, -2195, -2205, -2200, -2215, -2200, -2208];
    for (let i = 0; i < paycheck_dates.length; i++)
    {
        database_access.runDatabaseExecute(
            "INSERT OR IGNORE INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category, original_category, is_pending) VALUES (?, 1, ?, ?, ?, ?, ?, ?, 0)",
            ['tx-u055-pay-' + i, paycheck_dates[i], paycheck_amounts[i], 'EMPLOYER INC DIRECT DEP', 'Employer Inc', 'Payroll', 'Payroll']
        );
    }

    const zelle_data = [
        { date: '2025-11-10', amount: -50, raw: 'ZELLE FROM MOM' },
        { date: '2025-11-25', amount: -100, raw: 'ZELLE FROM DAD' },
        { date: '2025-12-08', amount: -75, raw: 'ZELLE PAYMENT JOHN' },
        { date: '2025-12-22', amount: -200, raw: 'ZELLE FROM FRIEND' },
        { date: '2026-01-05', amount: -30, raw: 'ZELLE TRANSFER' },
        { date: '2026-01-19', amount: -150, raw: 'ZELLE FROM SISTER' },
        { date: '2026-02-02', amount: -80, raw: 'ZELLE FROM ROOMMATE' },
        { date: '2026-02-16', amount: -120, raw: 'ZELLE PAYMENT' }
    ];
    for (let i = 0; i < zelle_data.length; i++)
    {
        database_access.runDatabaseExecute(
            "INSERT OR IGNORE INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category, original_category, is_pending) VALUES (?, 1, ?, ?, ?, ?, ?, ?, 0)",
            ['tx-u055-zelle-' + i, zelle_data[i]['date'], zelle_data[i]['amount'], zelle_data[i]['raw'], 'Zelle', 'Transfer', 'Transfer']
        );
    }

    const refund_data = [
        { date: '2025-12-15', amount: -45.99, raw: 'AMAZON REFUND' },
        { date: '2026-01-20', amount: -89.50, raw: 'RETURN CREDIT' }
    ];
    for (let i = 0; i < refund_data.length; i++)
    {
        database_access.runDatabaseExecute(
            "INSERT OR IGNORE INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category, original_category, is_pending) VALUES (?, 1, ?, ?, ?, ?, ?, ?, 0)",
            ['tx-u055-refund-' + i, refund_data[i]['date'], refund_data[i]['amount'], refund_data[i]['raw'], refund_data[i]['raw'], 'Shops', 'Shops']
        );
    }
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('Mixed deposit types - paycheck isolation', function()
{
    test('detector finds exactly one paycheck pattern despite mixed deposits', function()
    {
        const test_name = 'detector finds exactly one paycheck pattern despite mixed deposits';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const patterns = recurring_detector.detectPaycheckDeposits(database_access);
        const paycheck_count = patterns.length;
        const is_one = paycheck_count == 1;

        if (is_one) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'found ' + paycheck_count + ' patterns'); }
        expect(is_one).toBe(true);
    });

    test('paycheck amount reflects actual paycheck not mixed average', function()
    {
        const test_name = 'paycheck amount reflects actual paycheck not mixed average';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const patterns = recurring_detector.detectPaycheckDeposits(database_access);
        const paycheck_amount = patterns[0]['typical_amount'];
        const within_range = paycheck_amount > 2190 && paycheck_amount < 2220;

        if (within_range) { pass_count++; writeTestLog('PASS', test_name, 'amount=' + paycheck_amount); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'amount=' + paycheck_amount + ' expected 2190-2220'); }
        expect(within_range).toBe(true);
    });

    test('paycheck frequency is 14 days', function()
    {
        const test_name = 'paycheck frequency is 14 days';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const patterns = recurring_detector.detectPaycheckDeposits(database_access);
        const is_biweekly = patterns[0]['frequency_days'] == 14;

        if (is_biweekly) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'frequency=' + patterns[0]['frequency_days']); }
        expect(is_biweekly).toBe(true);
    });

    test('Zelle transfers do not create their own paycheck pattern', function()
    {
        const test_name = 'Zelle transfers do not create their own paycheck pattern';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const patterns = recurring_detector.detectPaycheckDeposits(database_access);
        let zelle_pattern_found = false;
        for (const pattern_item of patterns)
        {
            if (pattern_item['typical_amount'] < 500)
            {
                zelle_pattern_found = true;
            }
        }

        if (!zelle_pattern_found) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'found a small-amount pattern that looks like Zelle'); }
        expect(zelle_pattern_found).toBe(false);
    });

    test('refund deposits do not interfere with paycheck detection', function()
    {
        const test_name = 'refund deposits do not interfere with paycheck detection';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const patterns = recurring_detector.detectPaycheckDeposits(database_access);
        const paycheck_amount = patterns[0]['typical_amount'];
        const not_affected = paycheck_amount > 2100;

        if (not_affected) { pass_count++; writeTestLog('PASS', test_name, 'amount=' + paycheck_amount); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'amount=' + paycheck_amount + ' dragged down by refunds'); }
        expect(not_affected).toBe(true);
    });
});
