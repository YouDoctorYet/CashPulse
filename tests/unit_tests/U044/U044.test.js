const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U044';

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
mock_credential_store['storeCredential'] = function(key_name, key_value) { mock_stored_values[key_name] = key_value; return { result: 'SUCCESS' }; };
mock_credential_store['retrieveCredential'] = function(key_name)
{
    if (!mock_stored_values[key_name]) return { result: 'ERROR', message: 'not found' };
    return { result: 'SUCCESS', value: mock_stored_values[key_name] };
};
mock_credential_store['checkCredentialExists'] = function(key_name)
{
    return { result: 'SUCCESS', exists: mock_stored_values[key_name] !== undefined };
};
mock_credential_store['deleteCredential'] = function(key_name) { delete mock_stored_values[key_name]; return { result: 'SUCCESS' }; };

const database_access = require('../../../electron-app/src/main/modules/database_access/database_access.js');
const projection_engine = require('../../../electron-app/src/main/subsystems/projection_engine/projection_engine.js');

function advanceDateByDays(date_string, days)
{
    const date_obj = new Date(date_string + 'T12:00:00Z');
    date_obj.setUTCDate(date_obj.getUTCDate() + days);
    return date_obj.toISOString().slice(0, 10);
}

const TODAY = new Date().toISOString().slice(0, 10);
const TARGET_DATE = advanceDateByDays(TODAY, 45);

let db_initialized = false;

beforeAll(function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u044');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (1, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-u044-001', 'item-u044-001', 'Test Bank', 'Main Checking', 'checking', '6666', 4000.00]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (2, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-u044-002', 'item-u044-002', 'Visa', 'Platinum', 'credit card', '7777', 0]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, linked_cc_account_id, is_active) VALUES ('expense', 'Visa CC Payment', 600.00, 'monthly', 10, 1, 2, 1)",
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('CC payment falls back to manual entry amount when CC has no balance and no history', function()
{
    test('projection returns SUCCESS', function()
    {
        const test_name = 'projection returns SUCCESS';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const is_success = result['result'] == 'SUCCESS';

        if (is_success) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, JSON.stringify(result)); }

        expect(is_success).toBe(true);
    });

    test('CC payment event appears in the ledger', function()
    {
        const test_name = 'CC payment event appears in the ledger';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let visa_event = null;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Visa CC Payment')
            {
                visa_event = entry;
                break;
            }
        }

        const event_found = visa_event !== null;

        if (event_found) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'ledger length=' + result['ledger'].length); }

        expect(visa_event).not.toBeNull();
    });

    test('CC payment amount is the manual entry fallback amount of 600', function()
    {
        const test_name = 'CC payment amount is the manual entry fallback amount of 600';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let visa_event = null;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Visa CC Payment')
            {
                visa_event = entry;
                break;
            }
        }

        const correct_amount = visa_event !== null && Math.abs(visa_event['amount']) == 600.00;

        if (correct_amount) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'amount=' + (visa_event ? visa_event['amount'] : 'null')); }

        expect(visa_event).not.toBeNull();
        expect(Math.abs(visa_event['amount'])).toBe(600.00);
    });

    test('CC payment amount_type is Actual when falling back to the manual entry amount', function()
    {
        const test_name = 'CC payment amount_type is Actual when falling back to the manual entry amount';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let visa_event = null;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Visa CC Payment')
            {
                visa_event = entry;
                break;
            }
        }

        const is_actual = visa_event !== null && visa_event['amount_type'] == 'Actual';

        if (is_actual) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'amount_type=' + (visa_event ? visa_event['amount_type'] : 'null')); }

        expect(visa_event).not.toBeNull();
        expect(visa_event['amount_type']).toBe('Actual');
    });

    test('checking balance correctly reflects the 600 deduction after the CC payment', function()
    {
        const test_name = 'checking balance correctly reflects the 600 deduction after the CC payment';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let visa_event = null;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Visa CC Payment')
            {
                visa_event = entry;
                break;
            }
        }

        const expected_balance_after = 4000.00 - 600.00;
        const balance_correct = visa_event !== null && visa_event['running_balance'] == expected_balance_after;

        if (balance_correct) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'running_balance=' + (visa_event ? visa_event['running_balance'] : 'null') + ' expected=' + expected_balance_after); }

        expect(visa_event).not.toBeNull();
        expect(visa_event['running_balance']).toBe(expected_balance_after);
    });
});
