const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U029';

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
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u029');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (plaid_account_id, institution_name, account_name, account_type, account_mask) VALUES (?, ?, ?, ?, ?)",
        ['acct-u029-001', 'Test Bank', 'Checking', 'checking', '5555']
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, datetime('now'))",
        ['expense', 'Rent', 1800.00, 'monthly', 1, 1]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, datetime('now'))",
        ['income', 'Salary', 3000.00, 'bi-weekly', null, 1]
    );
});

afterAll(function()
{
    flushTestLogs();
    database_access.closeDatabaseConnection();
});

describe('Deactivating an entry excludes it from projections but preserves the record', function()
{
    test('both entries are initially active', function()
    {
        const test_name = 'both entries are initially active';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const active_result = database_access.runDatabaseQuery(
            "SELECT * FROM manual_entries WHERE is_active = 1",
            []
        );

        expect(active_result['result']).toBe('SUCCESS');
        expect(active_result['data'].length).toBe(2);
        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('deactivating an entry sets is_active to 0', function()
    {
        const test_name = 'deactivating an entry sets is_active to 0';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const toggle_result = database_access.runDatabaseExecute(
            "UPDATE manual_entries SET is_active = CASE WHEN is_active = 1 THEN 0 ELSE 1 END, updated_at = datetime('now') WHERE description = ?",
            ['Rent']
        );

        expect(toggle_result['result']).toBe('SUCCESS');
        expect(toggle_result['changes']).toBe(1);

        const verify_result = database_access.runDatabaseQuery(
            "SELECT is_active FROM manual_entries WHERE description = ?",
            ['Rent']
        );
        expect(verify_result['data'][0]['is_active']).toBe(0);
        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('deactivated entry is excluded from active query but still exists', function()
    {
        const test_name = 'deactivated entry is excluded from active query but still exists';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const active_only = database_access.runDatabaseQuery(
            "SELECT * FROM manual_entries WHERE is_active = 1",
            []
        );
        expect(active_only['data'].length).toBe(1);
        expect(active_only['data'][0]['description']).toBe('Salary');

        const all_entries = database_access.runDatabaseQuery(
            "SELECT * FROM manual_entries",
            []
        );
        expect(all_entries['data'].length).toBe(2);

        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('re-activating an entry sets is_active back to 1', function()
    {
        const test_name = 're-activating an entry sets is_active back to 1';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        database_access.runDatabaseExecute(
            "UPDATE manual_entries SET is_active = CASE WHEN is_active = 1 THEN 0 ELSE 1 END, updated_at = datetime('now') WHERE description = ?",
            ['Rent']
        );

        const verify_result = database_access.runDatabaseQuery(
            "SELECT is_active FROM manual_entries WHERE description = ?",
            ['Rent']
        );
        expect(verify_result['data'][0]['is_active']).toBe(1);

        const active_only = database_access.runDatabaseQuery(
            "SELECT * FROM manual_entries WHERE is_active = 1",
            []
        );
        expect(active_only['data'].length).toBe(2);

        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('deactivated entry preserves all original field values', function()
    {
        const test_name = 'deactivated entry preserves all original field values';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        database_access.runDatabaseExecute(
            "UPDATE manual_entries SET is_active = 0, updated_at = datetime('now') WHERE description = ?",
            ['Rent']
        );

        const check_result = database_access.runDatabaseQuery(
            "SELECT * FROM manual_entries WHERE description = ?",
            ['Rent']
        );

        const entry_row = check_result['data'][0];
        expect(entry_row['is_active']).toBe(0);
        expect(entry_row['entry_type']).toBe('expense');
        expect(entry_row['amount']).toBe(1800.00);
        expect(entry_row['frequency']).toBe('monthly');
        expect(entry_row['day_of_month']).toBe(1);
        expect(entry_row['source_account_id']).toBe(1);

        pass_count++;
        writeTestLog('PASS', test_name);
    });
});
