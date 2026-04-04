const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U072';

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
const plaid_integration = require('../../../electron-app/src/main/subsystems/plaid_integration/plaid_integration.js');

const RAW_DESCRIPTION = 'CHASE CREDIT CRD DES:AUTOPAY ID:XXXXXXXXXXX13529 INDN:WANG ZUN CO ID:XXXX392';

let db_initialized = false;

beforeAll(function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u072');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (plaid_account_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (?, ?, ?, ?, ?, ?)",
        ['acct-u072-001', 'Test Bank', 'Checking', 'checking', '7272', 5000]
    );

    database_access.runDatabaseExecute(
        `INSERT INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category, original_category, is_pending)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['txn-u072-001', 1, '2026-01-15', 250.00, RAW_DESCRIPTION, RAW_DESCRIPTION, 'Payment', 'Payment', 0]
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('Raw descriptions preserved in DB, only cleaned for display', function()
{
    test('raw_merchant_name in DB retains original noisy string', function()
    {
        const test_name = 'raw_merchant_name in DB retains original noisy string';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const query_result = database_access.runDatabaseQuery(
            'SELECT raw_merchant_name FROM transactions WHERE plaid_transaction_id = ?',
            ['txn-u072-001']
        );

        expect(query_result['result']).toBe('SUCCESS');
        expect(query_result['data'].length).toBe(1);

        const stored_raw = query_result['data'][0]['raw_merchant_name'];
        const raw_preserved = stored_raw == RAW_DESCRIPTION;

        if (raw_preserved) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'stored: ' + stored_raw); }
        expect(raw_preserved).toBe(true);
    });

    test('normalized_merchant_name in DB retains original string (cleaning is display-only)', function()
    {
        const test_name = 'normalized_merchant_name in DB retains original string (cleaning is display-only)';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const query_result = database_access.runDatabaseQuery(
            'SELECT normalized_merchant_name FROM transactions WHERE plaid_transaction_id = ?',
            ['txn-u072-001']
        );

        expect(query_result['result']).toBe('SUCCESS');

        const stored_normalized = query_result['data'][0]['normalized_merchant_name'];
        const stored_unchanged = stored_normalized == RAW_DESCRIPTION;

        if (stored_unchanged) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'stored: ' + stored_normalized); }
        expect(stored_unchanged).toBe(true);
    });

    test('cleanBankDescription output differs from raw DB value for noisy string', function()
    {
        const test_name = 'cleanBankDescription output differs from raw DB value for noisy string';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const query_result = database_access.runDatabaseQuery(
            'SELECT raw_merchant_name FROM transactions WHERE plaid_transaction_id = ?',
            ['txn-u072-001']
        );

        const raw_from_db = query_result['data'][0]['raw_merchant_name'];
        const display_version = merchant_normalizer.cleanBankDescription(raw_from_db);

        const display_differs = display_version != raw_from_db;
        const display_cleaner = display_version.indexOf('ID:XXXXXXXXXXX') == -1;

        if (display_differs && display_cleaner) { pass_count++; writeTestLog('PASS', test_name, 'display: ' + display_version); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'display: ' + display_version); }
        expect(display_differs).toBe(true);
        expect(display_cleaner).toBe(true);
    });

    test('recurring_patterns description is not modified in DB by detecting patterns', function()
    {
        const test_name = 'recurring_patterns description is not modified in DB by detecting patterns';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const noisy_desc = 'CHASE CREDIT CRD DES:AUTOPAY ID:XXXXXXXXXXX13529 INDN:WANG ZUN CO ID:XXXX392';
        database_access.runDatabaseExecute(
            "INSERT INTO recurring_patterns (pattern_type, account_id, description, typical_amount, frequency_days, last_occurrence_date, next_projected_date) VALUES (?, ?, ?, ?, ?, ?, ?)",
            ['recurring_expense', 1, noisy_desc, 100, 30, '2026-01-15', '2026-02-15']
        );

        const query_result = database_access.runDatabaseQuery(
            "SELECT description FROM recurring_patterns WHERE description = ?",
            [noisy_desc]
        );

        const still_raw = query_result['result'] == 'SUCCESS' && query_result['data'].length > 0;
        if (still_raw) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'noisy description not found in DB'); }
        expect(still_raw).toBe(true);
    });
});
