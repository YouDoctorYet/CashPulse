const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U058';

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

function getFutureDate(days_ahead)
{
    const d = new Date();
    d.setDate(d.getDate() + days_ahead);
    return d.toISOString().slice(0, 10);
}

beforeAll(function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u058');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (plaid_account_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (?, ?, ?, ?, ?, ?)",
        ['acct-u058-001', 'Test Bank', 'Checking', 'checking', '2222', 5000]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)",
        ['expense', 'Rent Payment', 1500, 'monthly', 1, 1, 1]
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('Projection includes manual expense entries', function()
{
    test('projection ledger contains expense events from manual entries', function()
    {
        const test_name = 'projection ledger contains expense events from manual entries';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const target = getFutureDate(90);
        const result = projection_engine.calculateProjection(target, database_access);

        expect(result['result']).toBe('SUCCESS');

        let expense_count = 0;
        for (const entry of result['ledger'])
        {
            if (entry['entry_type'] == 'expense') expense_count++;
        }

        const has_expense = expense_count > 0;
        if (has_expense) { pass_count++; writeTestLog('PASS', test_name, 'expense events=' + expense_count); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'no expense events found'); }
        expect(has_expense).toBe(true);
    });

    test('expense events decrease running balance', function()
    {
        const test_name = 'expense events decrease running balance';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const target = getFutureDate(90);
        const result = projection_engine.calculateProjection(target, database_access);
        const ending = result['accounts'][0]['ending_balance'];
        const starting = result['accounts'][0]['starting_balance'];

        const decreased = ending < starting;
        if (decreased) { pass_count++; writeTestLog('PASS', test_name, 'start=' + starting + ' end=' + ending); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'start=' + starting + ' end=' + ending); }
        expect(decreased).toBe(true);
    });

    test('expense amounts are negative in ledger', function()
    {
        const test_name = 'expense amounts are negative in ledger';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const target = getFutureDate(90);
        const result = projection_engine.calculateProjection(target, database_access);

        let all_negative = true;
        for (const entry of result['ledger'])
        {
            if (entry['entry_type'] == 'expense' && entry['amount'] >= 0)
            {
                all_negative = false;
            }
        }

        if (all_negative) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name); }
        expect(all_negative).toBe(true);
    });
});
