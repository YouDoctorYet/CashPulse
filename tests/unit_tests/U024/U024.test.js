const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U024';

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
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u024');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (plaid_account_id, institution_name, account_name, account_type, account_mask) VALUES (?, ?, ?, ?, ?)",
        ['acct-u024-001', 'Test Bank', 'Checking', 'checking', '1111']
    );
});

afterAll(function()
{
    flushTestLogs();
    database_access.closeDatabaseConnection();
});

describe('Manual entry CRUD - income entries', function()
{
    test('create income entry returns SUCCESS', function()
    {
        const test_name = 'create income entry returns SUCCESS';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const insert_result = database_access.runDatabaseExecute(
            "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, datetime('now'))",
            ['income', 'Paycheck from Employer', 2500.00, 'bi-weekly', null, 1]
        );

        expect(insert_result['result']).toBe('SUCCESS');
        expect(insert_result['changes']).toBe(1);
        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('read income entry returns correct fields', function()
    {
        const test_name = 'read income entry returns correct fields';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const read_result = database_access.runDatabaseQuery(
            "SELECT * FROM manual_entries WHERE entry_type = 'income' AND description = ?",
            ['Paycheck from Employer']
        );

        expect(read_result['result']).toBe('SUCCESS');
        expect(read_result['data'].length).toBe(1);

        const entry_row = read_result['data'][0];
        expect(entry_row['entry_type']).toBe('income');
        expect(entry_row['description']).toBe('Paycheck from Employer');
        expect(entry_row['amount']).toBe(2500.00);
        expect(entry_row['frequency']).toBe('bi-weekly');
        expect(entry_row['is_active']).toBe(1);
        expect(entry_row['source_account_id']).toBe(1);
        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('update income entry changes amount and description', function()
    {
        const test_name = 'update income entry changes amount and description';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const update_result = database_access.runDatabaseExecute(
            "UPDATE manual_entries SET amount = ?, description = ?, updated_at = datetime('now') WHERE entry_type = 'income' AND description = ?",
            [2700.00, 'Updated Paycheck', 'Paycheck from Employer']
        );

        expect(update_result['result']).toBe('SUCCESS');
        expect(update_result['changes']).toBe(1);

        const verify_result = database_access.runDatabaseQuery(
            "SELECT * FROM manual_entries WHERE description = ?",
            ['Updated Paycheck']
        );
        expect(verify_result['data'][0]['amount']).toBe(2700.00);
        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('delete income entry removes the row', function()
    {
        const test_name = 'delete income entry removes the row';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const delete_result = database_access.runDatabaseExecute(
            "DELETE FROM manual_entries WHERE description = ?",
            ['Updated Paycheck']
        );

        expect(delete_result['result']).toBe('SUCCESS');
        expect(delete_result['changes']).toBe(1);

        const verify_result = database_access.runDatabaseQuery(
            "SELECT * FROM manual_entries WHERE description = ?",
            ['Updated Paycheck']
        );
        expect(verify_result['data'].length).toBe(0);
        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('create income entry with all optional fields', function()
    {
        const test_name = 'create income entry with all optional fields';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const insert_result = database_access.runDatabaseExecute(
            "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, day_of_week, anchor_date, start_date, end_date, source_account_id, linked_cc_account_id, is_active, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now'))",
            ['income', 'Full Field Income', 3000.00, 'monthly', 15, null, '2026-01-15', '2026-01-01', '2026-12-31', 1, null]
        );

        expect(insert_result['result']).toBe('SUCCESS');

        const verify_result = database_access.runDatabaseQuery(
            "SELECT * FROM manual_entries WHERE description = ?",
            ['Full Field Income']
        );
        const row_data = verify_result['data'][0];
        expect(row_data['day_of_month']).toBe(15);
        expect(row_data['anchor_date']).toBe('2026-01-15');
        expect(row_data['start_date']).toBe('2026-01-01');
        expect(row_data['end_date']).toBe('2026-12-31');
        pass_count++;
        writeTestLog('PASS', test_name);
    });
});
