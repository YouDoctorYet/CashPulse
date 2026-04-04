const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U063';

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
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u063');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (plaid_account_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (?, ?, ?, ?, ?, ?)",
        ['acct-u063-001', 'Test Bank', 'Checking', 'checking', '6363', 5000]
    );

    const tomorrow = getFutureDate(1);
    database_access.runDatabaseExecute(
        "INSERT INTO recurring_patterns (pattern_type, account_id, description, typical_amount, frequency_days, last_occurrence_date, next_projected_date) VALUES (?, ?, ?, ?, ?, ?, ?)",
        ['paycheck', 1, 'Paycheck', 2200, 14, getFutureDate(-14), tomorrow]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO recurring_patterns (pattern_type, account_id, description, typical_amount, frequency_days, last_occurrence_date, next_projected_date) VALUES (?, ?, ?, ?, ?, ?, ?)",
        ['recurring_expense', 1, 'Rent', 1500, 30, getFutureDate(-30), getFutureDate(2)]
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('Calendar flags include markers for projected events', function()
{
    test('getCalendarFlags returns income markers on dates with paycheck events', function()
    {
        const test_name = 'getCalendarFlags returns income markers on dates with paycheck events';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const future_date = new Date();
        future_date.setDate(future_date.getDate() + 45);
        const year_val = future_date.getFullYear();
        const month_val = future_date.getMonth() + 1;

        const result = projection_engine.getCalendarFlags(year_val, month_val, database_access);
        expect(result['result']).toBe('SUCCESS');

        let has_income_flag = false;
        const flag_keys = Object.keys(result['flags']);
        for (const day_key of flag_keys)
        {
            if (result['flags'][day_key]['has_income']) has_income_flag = true;
        }

        if (has_income_flag) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'no income flags found, flags=' + JSON.stringify(result['flags'])); }
        expect(has_income_flag).toBe(true);
    });

    test('getCalendarFlags returns expense markers on dates with expense events', function()
    {
        const test_name = 'getCalendarFlags returns expense markers on dates with expense events';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const future_date = new Date();
        future_date.setDate(future_date.getDate() + 45);
        const year_val = future_date.getFullYear();
        const month_val = future_date.getMonth() + 1;

        const result = projection_engine.getCalendarFlags(year_val, month_val, database_access);

        let has_expense_flag = false;
        const flag_keys = Object.keys(result['flags']);
        for (const day_key of flag_keys)
        {
            if (result['flags'][day_key]['has_expense']) has_expense_flag = true;
        }

        if (has_expense_flag) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'no expense flags found'); }
        expect(has_expense_flag).toBe(true);
    });

    test('flags object has expected structure', function()
    {
        const test_name = 'flags object has expected structure';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const future_date = new Date();
        future_date.setDate(future_date.getDate() + 45);
        const year_val = future_date.getFullYear();
        const month_val = future_date.getMonth() + 1;

        const result = projection_engine.getCalendarFlags(year_val, month_val, database_access);
        const flag_keys = Object.keys(result['flags']);
        const has_flags = flag_keys.length > 0;

        if (has_flags)
        {
            const first_flag = result['flags'][flag_keys[0]];
            const valid_structure = first_flag.hasOwnProperty('has_income') || first_flag.hasOwnProperty('has_expense') || first_flag.hasOwnProperty('warning');

            if (valid_structure) { pass_count++; writeTestLog('PASS', test_name); }
            else { fail_count++; writeTestLog('FAIL', test_name, 'invalid structure: ' + JSON.stringify(first_flag)); }
            expect(valid_structure).toBe(true);
        }
        else
        {
            fail_count++;
            writeTestLog('FAIL', test_name, 'no flags at all');
            expect(has_flags).toBe(true);
        }
    });
});
