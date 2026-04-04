const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U068';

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
let income_entry_id = null;

function getFutureDate(days_ahead)
{
    const d = new Date();
    d.setDate(d.getDate() + days_ahead);
    return d.toISOString().slice(0, 10);
}

beforeAll(function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u068');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (plaid_account_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (?, ?, ?, ?, ?, ?)",
        ['acct-u068-001', 'Test Bank', 'Checking', 'checking', '6868', 3000]
    );

    const insert_result = database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)",
        ['income', 'Salary', 2000, 'monthly', 10, 1, 1]
    );

    if (insert_result['result'] == 'SUCCESS')
    {
        const id_result = database_access.runDatabaseQuery('SELECT last_insert_rowid() as id', []);
        if (id_result['result'] == 'SUCCESS') income_entry_id = id_result['data'][0]['id'];
    }
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('Editing an entry triggers projection recalculation', function()
{
    test('projection reflects original entry amount before edit', function()
    {
        const test_name = 'projection reflects original entry amount before edit';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }
        if (!income_entry_id) { fail_count++; writeTestLog('FAIL', test_name, 'no income_entry_id'); return; }

        const target = getFutureDate(45);
        const result = projection_engine.calculateProjection(target, database_access);

        expect(result['result']).toBe('SUCCESS');

        let original_amount_found = false;
        for (const entry of result['ledger'])
        {
            if (entry['entry_id'] == income_entry_id && Math.abs(entry['amount']) == 2000)
            {
                original_amount_found = true;
                break;
            }
        }

        if (original_amount_found) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'original amount 2000 not found in ledger'); }
        expect(original_amount_found).toBe(true);
    });

    test('projection reflects updated amount after entry is edited in DB', function()
    {
        const test_name = 'projection reflects updated amount after entry is edited in DB';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }
        if (!income_entry_id) { fail_count++; writeTestLog('FAIL', test_name, 'no income_entry_id'); return; }

        database_access.runDatabaseExecute(
            "UPDATE manual_entries SET amount = ?, updated_at = datetime('now') WHERE id = ?",
            [2500, income_entry_id]
        );

        const target = getFutureDate(45);
        const result = projection_engine.calculateProjection(target, database_access);

        let updated_amount_found = false;
        for (const entry of result['ledger'])
        {
            if (entry['entry_id'] == income_entry_id && Math.abs(entry['amount']) == 2500)
            {
                updated_amount_found = true;
                break;
            }
        }

        if (updated_amount_found) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'updated amount 2500 not found in ledger'); }
        expect(updated_amount_found).toBe(true);
    });

    test('projection ending balance changes after entry amount is updated', function()
    {
        const test_name = 'projection ending balance changes after entry amount is updated';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }
        if (!income_entry_id) { fail_count++; writeTestLog('FAIL', test_name, 'no income_entry_id'); return; }

        database_access.runDatabaseExecute(
            "UPDATE manual_entries SET amount = ?, updated_at = datetime('now') WHERE id = ?",
            [3000, income_entry_id]
        );

        const target = getFutureDate(45);
        const result = projection_engine.calculateProjection(target, database_access);

        let found_3000 = false;
        for (const entry of result['ledger'])
        {
            if (entry['entry_id'] == income_entry_id && Math.abs(entry['amount']) == 3000)
            {
                found_3000 = true;
                break;
            }
        }

        if (found_3000) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'amount 3000 not found in ledger'); }
        expect(found_3000).toBe(true);
    });

    test('ending balance accounts for the updated entry amount', function()
    {
        const test_name = 'ending balance accounts for the updated entry amount';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }
        if (!income_entry_id) { fail_count++; writeTestLog('FAIL', test_name, 'no income_entry_id'); return; }

        const target = getFutureDate(45);
        const result = projection_engine.calculateProjection(target, database_access);

        let ending_balance = null;
        for (const acct of result['accounts'])
        {
            if (acct['starting_balance'] == 3000)
            {
                ending_balance = acct['ending_balance'];
                break;
            }
        }

        if (ending_balance != null && ending_balance > 3000) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'ending balance: ' + ending_balance); }
        expect(ending_balance).not.toBeNull();
        expect(ending_balance).toBeGreaterThan(3000);
    });
});
