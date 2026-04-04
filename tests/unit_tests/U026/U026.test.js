const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U026';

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
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u026');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (plaid_account_id, institution_name, account_name, account_type, account_mask) VALUES (?, ?, ?, ?, ?)",
        ['acct-u026-001', 'Test Bank', 'Checking', 'checking', '4444']
    );
});

afterAll(function()
{
    flushTestLogs();
    database_access.closeDatabaseConnection();
});

describe('Manual entry CRUD - one-time expense entries', function()
{
    test('create one-time expense with anchor date', function()
    {
        const test_name = 'create one-time expense with anchor date';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const insert_result = database_access.runDatabaseExecute(
            "INSERT INTO manual_entries (entry_type, description, amount, frequency, anchor_date, source_account_id, is_active, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, datetime('now'))",
            ['expense', 'Car Insurance Annual', 1200.00, 'one-time', '2026-06-15', 1]
        );

        expect(insert_result['result']).toBe('SUCCESS');
        expect(insert_result['changes']).toBe(1);
        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('one-time expense has correct frequency stored', function()
    {
        const test_name = 'one-time expense has correct frequency stored';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const read_result = database_access.runDatabaseQuery(
            "SELECT * FROM manual_entries WHERE description = ?",
            ['Car Insurance Annual']
        );

        expect(read_result['result']).toBe('SUCCESS');
        expect(read_result['data'].length).toBe(1);
        expect(read_result['data'][0]['frequency']).toBe('one-time');
        expect(read_result['data'][0]['anchor_date']).toBe('2026-06-15');
        expect(read_result['data'][0]['day_of_month']).toBeNull();
        expect(read_result['data'][0]['day_of_week']).toBeNull();
        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('create second one-time expense', function()
    {
        const test_name = 'create second one-time expense';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const insert_result = database_access.runDatabaseExecute(
            "INSERT INTO manual_entries (entry_type, description, amount, frequency, anchor_date, source_account_id, is_active, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, datetime('now'))",
            ['expense', 'Concert Tickets', 150.00, 'one-time', '2026-04-20', 1]
        );

        expect(insert_result['result']).toBe('SUCCESS');
        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('update one-time expense anchor date', function()
    {
        const test_name = 'update one-time expense anchor date';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const update_result = database_access.runDatabaseExecute(
            "UPDATE manual_entries SET anchor_date = ?, updated_at = datetime('now') WHERE description = ?",
            ['2026-07-01', 'Car Insurance Annual']
        );

        expect(update_result['result']).toBe('SUCCESS');

        const verify_result = database_access.runDatabaseQuery(
            "SELECT anchor_date FROM manual_entries WHERE description = ?",
            ['Car Insurance Annual']
        );
        expect(verify_result['data'][0]['anchor_date']).toBe('2026-07-01');
        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('delete one-time expense', function()
    {
        const test_name = 'delete one-time expense';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const delete_result = database_access.runDatabaseExecute(
            "DELETE FROM manual_entries WHERE description = ?",
            ['Concert Tickets']
        );

        expect(delete_result['result']).toBe('SUCCESS');
        expect(delete_result['changes']).toBe(1);

        const remaining_result = database_access.runDatabaseQuery(
            "SELECT * FROM manual_entries WHERE frequency = 'one-time'",
            []
        );
        expect(remaining_result['data'].length).toBe(1);
        pass_count++;
        writeTestLog('PASS', test_name);
    });
});
