const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U064';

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
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u064');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (plaid_account_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (?, ?, ?, ?, ?, ?)",
        ['acct-u064-001', 'Test Bank', 'Checking', 'checking', '6464', 5000]
    );

    const tomorrow = getFutureDate(1);
    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)",
        ['expense', 'Manual Rent', 1500, 'monthly', 15, 1, 1]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO recurring_patterns (pattern_type, account_id, description, typical_amount, frequency_days, last_occurrence_date, next_projected_date) VALUES (?, ?, ?, ?, ?, ?, ?)",
        ['recurring_expense', 1, 'Auto Netflix', 15.99, 30, getFutureDate(-30), getFutureDate(2)]
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('Ledger items labeled Manual or Auto-detected', function()
{
    test('manual entry events have source manual', function()
    {
        const test_name = 'manual entry events have source manual';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const target = getFutureDate(60);
        const result = projection_engine.calculateProjection(target, database_access);

        expect(result['result']).toBe('SUCCESS');

        let found_manual = false;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Manual Rent' && entry['source'] == 'manual')
            {
                found_manual = true;
            }
        }

        if (found_manual) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name); }
        expect(found_manual).toBe(true);
    });

    test('auto-detected pattern events have source auto-detected', function()
    {
        const test_name = 'auto-detected pattern events have source auto-detected';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const target = getFutureDate(60);
        const result = projection_engine.calculateProjection(target, database_access);

        let found_auto = false;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Auto Netflix' && entry['source'] == 'auto-detected')
            {
                found_auto = true;
            }
        }

        if (found_auto) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name); }
        expect(found_auto).toBe(true);
    });

    test('both manual and auto-detected coexist in same ledger', function()
    {
        const test_name = 'both manual and auto-detected coexist in same ledger';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const target = getFutureDate(60);
        const result = projection_engine.calculateProjection(target, database_access);

        let has_manual = false;
        let has_auto = false;
        for (const entry of result['ledger'])
        {
            if (entry['source'] == 'manual') has_manual = true;
            if (entry['source'] == 'auto-detected') has_auto = true;
        }

        const both = has_manual && has_auto;
        if (both) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'manual=' + has_manual + ' auto=' + has_auto); }
        expect(both).toBe(true);
    });

    test('all ledger entries have a valid source field', function()
    {
        const test_name = 'all ledger entries have a valid source field';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const target = getFutureDate(60);
        const result = projection_engine.calculateProjection(target, database_access);

        const valid_sources = ['manual', 'auto-detected', 'manual_linked_cc'];
        let all_valid = true;
        for (const entry of result['ledger'])
        {
            let is_valid = false;
            for (const valid_src of valid_sources)
            {
                if (entry['source'] == valid_src) is_valid = true;
            }
            if (!is_valid) all_valid = false;
        }

        if (all_valid) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name); }
        expect(all_valid).toBe(true);
    });
});
