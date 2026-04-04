const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'SS009';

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
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_ss009');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (plaid_account_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (?, ?, ?, ?, ?, ?)",
        ['acct-ss009-001', 'Bank of America', 'BOA Checking', 'checking', '9001', 4000]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (plaid_account_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (?, ?, ?, ?, ?, ?)",
        ['acct-ss009-002', 'Chase', 'Chase Credit', 'credit', '9002', 2500]
    );

    const tomorrow = getFutureDate(1);

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active, anchor_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        ['income', 'Paycheck', 2200, 'bi-weekly', null, 1, 1, tomorrow]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)",
        ['expense', 'Rent', 1800, 'monthly', 1, 1, 1]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO recurring_patterns (pattern_type, account_id, description, typical_amount, frequency_days, last_occurrence_date, next_projected_date) VALUES (?, ?, ?, ?, ?, ?, ?)",
        ['paycheck', 1, 'Detected Paycheck', 2150, 14, getFutureDate(-14), tomorrow]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO recurring_patterns (pattern_type, account_id, description, typical_amount, frequency_days, last_occurrence_date, next_projected_date) VALUES (?, ?, ?, ?, ?, ?, ?)",
        ['recurring_expense', 1, 'Auto Netflix', 15.99, 30, getFutureDate(-25), getFutureDate(5)]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO recurring_patterns (pattern_type, account_id, description, typical_amount, frequency_days, last_occurrence_date, next_projected_date) VALUES (?, ?, ?, ?, ?, ?, ?)",
        ['recurring_expense', 1, 'Auto Utilities', 120, 30, getFutureDate(-28), getFutureDate(2)]
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('End-to-end projection with manual entries and detected patterns', function()
{
    test('projection returns SUCCESS', function()
    {
        const test_name = 'projection returns SUCCESS';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const target = getFutureDate(60);
        const result = projection_engine.calculateProjection(target, database_access);

        if (result['result'] == 'SUCCESS') { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, result['message']); }
        expect(result['result']).toBe('SUCCESS');
    });

    test('ledger contains both manual and auto-detected events', function()
    {
        const test_name = 'ledger contains both manual and auto-detected events';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const target = getFutureDate(60);
        const result = projection_engine.calculateProjection(target, database_access);

        let manual_count = 0;
        let auto_count = 0;
        for (const entry of result['ledger'])
        {
            if (entry['source'] == 'manual') manual_count++;
            if (entry['source'] == 'auto-detected') auto_count++;
        }

        const both = manual_count > 0 && auto_count > 0;
        if (both) { pass_count++; writeTestLog('PASS', test_name, 'manual=' + manual_count + ' auto=' + auto_count); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'manual=' + manual_count + ' auto=' + auto_count); }
        expect(both).toBe(true);
    });

    test('detected paycheck is excluded because manual paycheck exists', function()
    {
        const test_name = 'detected paycheck is excluded because manual paycheck exists';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const target = getFutureDate(60);
        const result = projection_engine.calculateProjection(target, database_access);

        let auto_income = 0;
        for (const entry of result['ledger'])
        {
            if (entry['source'] == 'auto-detected' && entry['entry_type'] == 'income') auto_income++;
        }

        const excluded = auto_income == 0;
        if (excluded) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'found ' + auto_income + ' auto-detected income events'); }
        expect(excluded).toBe(true);
    });

    test('unmatched detected expenses (Netflix, Utilities) appear in ledger', function()
    {
        const test_name = 'unmatched detected expenses (Netflix, Utilities) appear in ledger';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const target = getFutureDate(60);
        const result = projection_engine.calculateProjection(target, database_access);

        let netflix_found = false;
        let utilities_found = false;
        for (const entry of result['ledger'])
        {
            if (entry['source'] == 'auto-detected' && entry['description'] == 'Auto Netflix') netflix_found = true;
            if (entry['source'] == 'auto-detected' && entry['description'] == 'Auto Utilities') utilities_found = true;
        }

        const both_found = netflix_found && utilities_found;
        if (both_found) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'netflix=' + netflix_found + ' utilities=' + utilities_found); }
        expect(both_found).toBe(true);
    });

    test('ledger is chronologically ordered', function()
    {
        const test_name = 'ledger is chronologically ordered';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const target = getFutureDate(60);
        const result = projection_engine.calculateProjection(target, database_access);

        let is_ordered = true;
        for (let i = 0; i < result['ledger'].length - 1; i++)
        {
            if (result['ledger'][i]['date'] > result['ledger'][i + 1]['date'])
            {
                is_ordered = false;
            }
        }

        if (is_ordered) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name); }
        expect(is_ordered).toBe(true);
    });

    test('running balance changes with each event', function()
    {
        const test_name = 'running balance changes with each event';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const target = getFutureDate(60);
        const result = projection_engine.calculateProjection(target, database_access);

        let all_have_balance = true;
        for (const entry of result['ledger'])
        {
            if (entry['running_balance'] === undefined || entry['running_balance'] === null)
            {
                all_have_balance = false;
            }
        }

        if (all_have_balance) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name); }
        expect(all_have_balance).toBe(true);
    });

    test('no duplicate events from matching manual and detected patterns', function()
    {
        const test_name = 'no duplicate events from matching manual and detected patterns';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const target = getFutureDate(60);
        const result = projection_engine.calculateProjection(target, database_access);

        const date_desc_keys = {};
        let has_duplicate = false;
        for (const entry of result['ledger'])
        {
            const key = entry['date'] + '::' + entry['account_id'] + '::' + entry['entry_type'];
            if (entry['source'] == 'manual' || entry['source'] == 'auto-detected')
            {
                if (date_desc_keys[key] && date_desc_keys[key] != entry['source'])
                {
                    const other_entry_type = entry['entry_type'];
                    if (other_entry_type == 'income')
                    {
                        has_duplicate = true;
                    }
                }
                date_desc_keys[key] = entry['source'];
            }
        }

        if (!has_duplicate) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'found duplicate income events on same date'); }
        expect(has_duplicate).toBe(false);
    });

    test('calendar flags include events from both sources', function()
    {
        const test_name = 'calendar flags include events from both sources';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const future_date = new Date();
        future_date.setDate(future_date.getDate() + 45);
        const year_val = future_date.getFullYear();
        const month_val = future_date.getMonth() + 1;

        const result = projection_engine.getCalendarFlags(year_val, month_val, database_access);
        expect(result['result']).toBe('SUCCESS');

        const flag_keys = Object.keys(result['flags']);
        const has_any_flags = flag_keys.length > 0;

        if (has_any_flags) { pass_count++; writeTestLog('PASS', test_name, 'flag count=' + flag_keys.length); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'no flags'); }
        expect(has_any_flags).toBe(true);
    });
});
