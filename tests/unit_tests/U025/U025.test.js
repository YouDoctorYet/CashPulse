const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U025';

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
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u025');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (plaid_account_id, institution_name, account_name, account_type, account_mask) VALUES (?, ?, ?, ?, ?)",
        ['acct-u025-001', 'Test Bank', 'Checking', 'checking', '2222']
    );
    database_access.runDatabaseExecute(
        "INSERT INTO accounts (plaid_account_id, institution_name, account_name, account_type, account_mask) VALUES (?, ?, ?, ?, ?)",
        ['acct-u025-002', 'Test Bank', 'Credit Card', 'credit', '3333']
    );
});

afterAll(function()
{
    flushTestLogs();
    database_access.closeDatabaseConnection();
});

describe('Manual entry CRUD - recurring expense entries', function()
{
    test('create monthly recurring expense', function()
    {
        const test_name = 'create monthly recurring expense';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const insert_result = database_access.runDatabaseExecute(
            "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, datetime('now'))",
            ['expense', 'Rent Payment', 1800.00, 'monthly', 1, 1]
        );

        expect(insert_result['result']).toBe('SUCCESS');
        expect(insert_result['changes']).toBe(1);
        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('create weekly recurring expense', function()
    {
        const test_name = 'create weekly recurring expense';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const insert_result = database_access.runDatabaseExecute(
            "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_week, source_account_id, is_active, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, datetime('now'))",
            ['expense', 'Gym Membership', 25.00, 'weekly', 1, 1]
        );

        expect(insert_result['result']).toBe('SUCCESS');
        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('create expense linked to credit card', function()
    {
        const test_name = 'create expense linked to credit card';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const insert_result = database_access.runDatabaseExecute(
            "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, linked_cc_account_id, is_active, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, datetime('now'))",
            ['expense', 'Chase CC Payment', 500.00, 'monthly', 15, 1, 2]
        );

        expect(insert_result['result']).toBe('SUCCESS');

        const verify_result = database_access.runDatabaseQuery(
            "SELECT * FROM manual_entries WHERE description = ?",
            ['Chase CC Payment']
        );
        expect(verify_result['data'][0]['linked_cc_account_id']).toBe(2);
        expect(verify_result['data'][0]['source_account_id']).toBe(1);
        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('update recurring expense frequency and amount', function()
    {
        const test_name = 'update recurring expense frequency and amount';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const update_result = database_access.runDatabaseExecute(
            "UPDATE manual_entries SET amount = ?, frequency = ?, updated_at = datetime('now') WHERE description = ?",
            [1900.00, 'monthly', 'Rent Payment']
        );

        expect(update_result['result']).toBe('SUCCESS');
        expect(update_result['changes']).toBe(1);

        const verify_result = database_access.runDatabaseQuery(
            "SELECT * FROM manual_entries WHERE description = ?",
            ['Rent Payment']
        );
        expect(verify_result['data'][0]['amount']).toBe(1900.00);
        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('delete recurring expense removes row', function()
    {
        const test_name = 'delete recurring expense removes row';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const delete_result = database_access.runDatabaseExecute(
            "DELETE FROM manual_entries WHERE description = ?",
            ['Gym Membership']
        );

        expect(delete_result['result']).toBe('SUCCESS');
        expect(delete_result['changes']).toBe(1);

        const verify_result = database_access.runDatabaseQuery(
            "SELECT * FROM manual_entries WHERE description = ?",
            ['Gym Membership']
        );
        expect(verify_result['data'].length).toBe(0);
        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('read all expenses returns correct count', function()
    {
        const test_name = 'read all expenses returns correct count';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const read_result = database_access.runDatabaseQuery(
            "SELECT * FROM manual_entries WHERE entry_type = 'expense'",
            []
        );

        expect(read_result['result']).toBe('SUCCESS');
        expect(read_result['data'].length).toBe(2);
        pass_count++;
        writeTestLog('PASS', test_name);
    });
});
