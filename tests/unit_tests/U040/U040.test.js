const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U040';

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
const FLIGHT_DATE = advanceDateByDays(TODAY, 20);
const TARGET_DATE_60 = advanceDateByDays(TODAY, 60);
const TARGET_DATE_120 = advanceDateByDays(TODAY, 120);

beforeAll(function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u040');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    if (init_result['result'] != 'SUCCESS') return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (1, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-u040-001', 'item-u040-001', 'Test Bank', 'Checking', 'checking', '3333', 3000.00]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, anchor_date, source_account_id, is_active) VALUES ('expense', 'Vacation Flight', 500.00, 'one-time', ?, 1, 1)",
        [FLIGHT_DATE]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active) VALUES ('income', 'Paycheck', 2000.00, 'monthly', 1, 1, 1)",
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('One-time expense included exactly once in projection', function()
{
    test('one-time expense appears exactly once in ledger over 60 days', function()
    {
        const test_name = 'one-time expense appears exactly once in ledger over 60 days';

        const result = projection_engine.calculateProjection(TARGET_DATE_60, database_access);
        let flight_count = 0;
        for (const evt of result['ledger'])
        {
            if (evt['description'] == 'Vacation Flight') flight_count++;
        }

        const is_exactly_once = flight_count == 1;
        if (is_exactly_once) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'flight_count=' + flight_count); }
        expect(is_exactly_once).toBe(true);
    });

    test('one-time expense date matches the anchor_date', function()
    {
        const test_name = 'one-time expense date matches the anchor_date';

        const result = projection_engine.calculateProjection(TARGET_DATE_60, database_access);
        let flight_date = null;
        for (const evt of result['ledger'])
        {
            if (evt['description'] == 'Vacation Flight')
            {
                flight_date = evt['date'];
                break;
            }
        }

        const date_matches = flight_date == FLIGHT_DATE;
        if (date_matches) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'flight_date=' + flight_date + ' expected=' + FLIGHT_DATE); }
        expect(date_matches).toBe(true);
    });

    test('one-time expense has a signed amount of -500 in ledger', function()
    {
        const test_name = 'one-time expense has a signed amount of -500 in ledger';

        const result = projection_engine.calculateProjection(TARGET_DATE_60, database_access);
        let flight_amount = null;
        for (const evt of result['ledger'])
        {
            if (evt['description'] == 'Vacation Flight')
            {
                flight_amount = evt['amount'];
                break;
            }
        }

        const is_correct_amount = flight_amount == -500;
        if (is_correct_amount) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'flight_amount=' + flight_amount); }
        expect(is_correct_amount).toBe(true);
    });

    test('one-time expense still appears exactly once when target extended to 120 days', function()
    {
        const test_name = 'one-time expense still appears exactly once when target extended to 120 days';

        const result = projection_engine.calculateProjection(TARGET_DATE_120, database_access);
        let flight_count = 0;
        for (const evt of result['ledger'])
        {
            if (evt['description'] == 'Vacation Flight') flight_count++;
        }

        const is_exactly_once = flight_count == 1;
        if (is_exactly_once) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'flight_count=' + flight_count); }
        expect(is_exactly_once).toBe(true);
    });

    test('ending balance correctly reflects one-time deduction', function()
    {
        const test_name = 'ending balance correctly reflects one-time deduction';

        const result = projection_engine.calculateProjection(TARGET_DATE_60, database_access);

        let balance_before_flight = 3000.00;
        let balance_after_flight = null;

        for (let i = 0; i < result['ledger'].length; i++)
        {
            const evt = result['ledger'][i];
            if (evt['description'] == 'Vacation Flight')
            {
                if (i > 0) balance_before_flight = result['ledger'][i - 1]['running_balance'];
                balance_after_flight = evt['running_balance'];
                break;
            }
        }

        const expected_balance = Math.round((balance_before_flight - 500) * 100) / 100;
        const deduction_is_correct = balance_after_flight == expected_balance;

        if (deduction_is_correct) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'balance_after_flight=' + balance_after_flight + ' expected=' + expected_balance); }
        expect(deduction_is_correct).toBe(true);
    });
});
