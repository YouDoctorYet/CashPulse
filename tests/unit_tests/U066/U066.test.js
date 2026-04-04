const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U066';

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
let inserted_entry_id = null;

function filterSuggestionsAgainstExisting(suggestions, existing_entries)
{
    const filtered = [];
    for (const suggestion of suggestions)
    {
        let already_covered = false;
        for (const existing of existing_entries)
        {
            const type_match = existing['entry_type'] == suggestion['entry_type'];
            const freq_match = existing['frequency'] == suggestion['frequency'];
            const acct_match = existing['source_account_id'] == suggestion['account_id'];
            const lower_bound = existing['amount'] * 0.85;
            const upper_bound = existing['amount'] * 1.15;
            const amount_match = suggestion['amount'] >= lower_bound && suggestion['amount'] <= upper_bound;

            if (type_match && freq_match && acct_match && amount_match)
            {
                already_covered = true;
                break;
            }
        }
        if (!already_covered) filtered.push(suggestion);
    }
    return filtered;
}

beforeAll(function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u066');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (plaid_account_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (?, ?, ?, ?, ?, ?)",
        ['acct-u066-001', 'Test Bank', 'Checking', 'checking', '6666', 5000]
    );

    const insert_result = database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, source_account_id, is_active) VALUES (?, ?, ?, ?, ?, ?)",
        ['income', 'Paycheck', 2200, 'bi-weekly', 1, 1]
    );

    if (insert_result['result'] == 'SUCCESS')
    {
        const id_result = database_access.runDatabaseQuery('SELECT last_insert_rowid() as id', []);
        if (id_result['result'] == 'SUCCESS') inserted_entry_id = id_result['data'][0]['id'];
    }
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

const income_suggestion = { entry_type: 'income', frequency: 'bi-weekly', account_id: 1, amount: 2200 };

describe('Deleting a manual entry causes its suggestion to reappear', function()
{
    test('suggestion is hidden when matching manual entry exists', function()
    {
        const test_name = 'suggestion is hidden when matching manual entry exists';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const existing_result = database_access.runDatabaseQuery(
            'SELECT entry_type, amount, frequency, source_account_id FROM manual_entries WHERE is_active = 1',
            []
        );
        expect(existing_result['result']).toBe('SUCCESS');

        const filtered = filterSuggestionsAgainstExisting([income_suggestion], existing_result['data']);

        if (filtered.length == 0) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'expected 0 but got ' + filtered.length); }
        expect(filtered.length).toBe(0);
    });

    test('suggestion reappears after matching manual entry is deleted', function()
    {
        const test_name = 'suggestion reappears after matching manual entry is deleted';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }
        if (!inserted_entry_id) { fail_count++; writeTestLog('FAIL', test_name, 'no entry id'); return; }

        database_access.runDatabaseExecute(
            'DELETE FROM manual_entries WHERE id = ?',
            [inserted_entry_id]
        );

        const existing_result = database_access.runDatabaseQuery(
            'SELECT entry_type, amount, frequency, source_account_id FROM manual_entries WHERE is_active = 1',
            []
        );
        expect(existing_result['result']).toBe('SUCCESS');

        const filtered = filterSuggestionsAgainstExisting([income_suggestion], existing_result['data']);

        if (filtered.length == 1) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'expected 1 but got ' + filtered.length); }
        expect(filtered.length).toBe(1);
    });

    test('suggestion also reappears after matching manual entry is deactivated', function()
    {
        const test_name = 'suggestion also reappears after matching manual entry is deactivated';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const insert_result = database_access.runDatabaseExecute(
            "INSERT INTO manual_entries (entry_type, description, amount, frequency, source_account_id, is_active) VALUES (?, ?, ?, ?, ?, ?)",
            ['income', 'Paycheck Paused', 2200, 'bi-weekly', 1, 0]
        );
        expect(insert_result['result']).toBe('SUCCESS');

        const existing_result = database_access.runDatabaseQuery(
            'SELECT entry_type, amount, frequency, source_account_id FROM manual_entries WHERE is_active = 1',
            []
        );
        const filtered = filterSuggestionsAgainstExisting([income_suggestion], existing_result['data']);

        if (filtered.length == 1) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'expected 1 but got ' + filtered.length); }
        expect(filtered.length).toBe(1);
    });
});
