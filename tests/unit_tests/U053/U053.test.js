const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U053';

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
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u053');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (plaid_account_id, institution_name, account_name, account_type, account_mask) VALUES (?, ?, ?, ?, ?)",
        ['acct-u053-001', 'Bank of America', 'BOA Checking', 'checking', '4444']
    );

    const paycheck_dates = [
        '2025-12-05', '2025-12-19', '2026-01-02', '2026-01-16',
        '2026-01-30', '2026-02-13', '2026-02-27', '2026-03-13'
    ];
    const paycheck_amounts = [-2200, -2210, -2195, -2205, -2200, -2215, -2200, -2208];
    for (let i = 0; i < paycheck_dates.length; i++)
    {
        database_access.runDatabaseExecute(
            "INSERT OR IGNORE INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category, original_category, is_pending) VALUES (?, 1, ?, ?, ?, ?, ?, ?, 0)",
            ['tx-u053-pay-' + i, paycheck_dates[i], paycheck_amounts[i], 'DIRECT DEPOSIT EMPLOYER', 'Direct Deposit', 'Payroll', 'Payroll']
        );
    }

    const zelle_dates = ['2026-01-05', '2026-01-22', '2026-02-10', '2026-02-25', '2026-03-01', '2026-03-10'];
    const zelle_amounts = [-50, -100, -75, -200, -30, -150];
    for (let i = 0; i < zelle_dates.length; i++)
    {
        database_access.runDatabaseExecute(
            "INSERT OR IGNORE INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category, original_category, is_pending) VALUES (?, 1, ?, ?, ?, ?, ?, ?, 0)",
            ['tx-u053-zelle-' + i, zelle_dates[i], zelle_amounts[i], 'ZELLE PAYMENT FROM JOHN', 'Zelle', 'Transfer', 'Transfer']
        );
    }

    const venmo_dates = ['2026-01-12', '2026-02-08'];
    const venmo_amounts = [-25, -40];
    for (let i = 0; i < venmo_dates.length; i++)
    {
        database_access.runDatabaseExecute(
            "INSERT OR IGNORE INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category, original_category, is_pending) VALUES (?, 1, ?, ?, ?, ?, ?, ?, 0)",
            ['tx-u053-venmo-' + i, venmo_dates[i], venmo_amounts[i], 'VENMO CASHOUT', 'Venmo', 'Transfer', 'Transfer']
        );
    }
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('Detector excludes Zelle/Venmo and isolates paycheck', function()
{
    test('isPeerTransfer identifies Zelle transfers', function()
    {
        const test_name = 'isPeerTransfer identifies Zelle transfers';
        const is_zelle = recurring_detector.isPeerTransfer('ZELLE PAYMENT FROM JOHN', 'Zelle');
        if (is_zelle) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name); }
        expect(is_zelle).toBe(true);
    });

    test('isPeerTransfer identifies Venmo transfers', function()
    {
        const test_name = 'isPeerTransfer identifies Venmo transfers';
        const is_venmo = recurring_detector.isPeerTransfer('VENMO CASHOUT', 'Venmo');
        if (is_venmo) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name); }
        expect(is_venmo).toBe(true);
    });

    test('isPeerTransfer identifies CashApp transfers', function()
    {
        const test_name = 'isPeerTransfer identifies CashApp transfers';
        const is_cashapp = recurring_detector.isPeerTransfer('CASHAPP*FRIEND', 'Cash App');
        if (is_cashapp) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name); }
        expect(is_cashapp).toBe(true);
    });

    test('isPeerTransfer does not flag payroll deposits', function()
    {
        const test_name = 'isPeerTransfer does not flag payroll deposits';
        const is_payroll = recurring_detector.isPeerTransfer('DIRECT DEPOSIT EMPLOYER', 'Direct Deposit');
        if (!is_payroll) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name); }
        expect(is_payroll).toBe(false);
    });

    test('detectPaycheckDeposits excludes Zelle and Venmo from paycheck detection', function()
    {
        const test_name = 'detectPaycheckDeposits excludes Zelle and Venmo from paycheck detection';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const patterns = recurring_detector.detectPaycheckDeposits(database_access);

        expect(patterns.length).toBeGreaterThanOrEqual(1);

        const paycheck_pattern = patterns[0];
        const amount_correct = paycheck_pattern['typical_amount'] > 2100 && paycheck_pattern['typical_amount'] < 2300;

        if (amount_correct) { pass_count++; writeTestLog('PASS', test_name, 'amount=' + paycheck_pattern['typical_amount']); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'amount=' + paycheck_pattern['typical_amount'] + ' expected 2100-2300'); }
        expect(amount_correct).toBe(true);
    });

    test('detected paycheck amount is not dragged down by Zelle amounts', function()
    {
        const test_name = 'detected paycheck amount is not dragged down by Zelle amounts';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const patterns = recurring_detector.detectPaycheckDeposits(database_access);
        const paycheck_pattern = patterns[0];
        const not_dragged = paycheck_pattern['typical_amount'] > 2000;

        if (not_dragged) { pass_count++; writeTestLog('PASS', test_name, 'amount=' + paycheck_pattern['typical_amount']); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'amount=' + paycheck_pattern['typical_amount'] + ' should be > 2000'); }
        expect(not_dragged).toBe(true);
    });
});
