const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U067';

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
const projection_engine = require('../../../electron-app/src/main/subsystems/projection_engine/projection_engine.js');

let db_initialized = false;
let manual_entry_id = null;

function getFutureDate(days_ahead)
{
    const d = new Date();
    d.setDate(d.getDate() + days_ahead);
    return d.toISOString().slice(0, 10);
}

beforeAll(function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u067');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (plaid_account_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (?, ?, ?, ?, ?, ?)",
        ['acct-u067-001', 'First Bank', 'Checking', 'checking', '6767', 4000]
    );

    const insert_result = database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)",
        ['income', 'My Paycheck', 3000, 'monthly', 15, 1, 1]
    );

    if (insert_result['result'] == 'SUCCESS')
    {
        const id_result = database_access.runDatabaseQuery('SELECT last_insert_rowid() as id', []);
        if (id_result['result'] == 'SUCCESS') manual_entry_id = id_result['data'][0]['id'];
    }
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('Manual ledger entries contain entry_id for edit form navigation', function()
{
    test('manual entry events include entry_id field in ledger', function()
    {
        const test_name = 'manual entry events include entry_id field in ledger';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const target = getFutureDate(60);
        const result = projection_engine.calculateProjection(target, database_access);

        expect(result['result']).toBe('SUCCESS');

        let found_with_id = false;
        for (const entry of result['ledger'])
        {
            if (entry['source'] == 'manual' && entry['entry_id'] != null)
            {
                found_with_id = true;
                break;
            }
        }

        if (found_with_id) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'no manual entry with entry_id found'); }
        expect(found_with_id).toBe(true);
    });

    test('manual entry_id in ledger matches the inserted entry id', function()
    {
        const test_name = 'manual entry_id in ledger matches the inserted entry id';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }
        if (!manual_entry_id) { fail_count++; writeTestLog('FAIL', test_name, 'no manual_entry_id'); return; }

        const target = getFutureDate(60);
        const result = projection_engine.calculateProjection(target, database_access);

        let found_matching_id = false;
        for (const entry of result['ledger'])
        {
            if (entry['source'] == 'manual' && entry['entry_id'] == manual_entry_id)
            {
                found_matching_id = true;
                break;
            }
        }

        if (found_matching_id) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'expected entry_id ' + manual_entry_id); }
        expect(found_matching_id).toBe(true);
    });

    test('auto-detected ledger entries have null entry_id', function()
    {
        const test_name = 'auto-detected ledger entries have null entry_id';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        database_access.runDatabaseExecute(
            "INSERT INTO recurring_patterns (pattern_type, account_id, description, typical_amount, frequency_days, last_occurrence_date, next_projected_date) VALUES (?, ?, ?, ?, ?, ?, ?)",
            ['recurring_expense', 1, 'Auto Expense', 99, 30, getFutureDate(-30), getFutureDate(3)]
        );

        const target = getFutureDate(60);
        const result = projection_engine.calculateProjection(target, database_access);

        let auto_entries_null = true;
        for (const entry of result['ledger'])
        {
            if (entry['source'] == 'auto-detected' && entry['entry_id'] != null)
            {
                auto_entries_null = false;
                break;
            }
        }

        if (auto_entries_null) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'auto-detected entry had non-null entry_id'); }
        expect(auto_entries_null).toBe(true);
    });

    test('entry description in ledger matches the stored entry description', function()
    {
        const test_name = 'entry description in ledger matches the stored entry description';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }
        if (!manual_entry_id) { fail_count++; writeTestLog('FAIL', test_name, 'no manual_entry_id'); return; }

        const target = getFutureDate(60);
        const result = projection_engine.calculateProjection(target, database_access);

        let found_desc = false;
        for (const entry of result['ledger'])
        {
            if (entry['entry_id'] == manual_entry_id && entry['description'] == 'My Paycheck')
            {
                found_desc = true;
                break;
            }
        }

        if (found_desc) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'description mismatch'); }
        expect(found_desc).toBe(true);
    });
});
