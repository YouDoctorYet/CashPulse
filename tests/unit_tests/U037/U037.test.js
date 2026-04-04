const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U037';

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

let db_initialized = false;

function advanceDateByDays(date_string, days)
{
    const date_obj = new Date(date_string + 'T12:00:00Z');
    date_obj.setUTCDate(date_obj.getUTCDate() + days);
    return date_obj.toISOString().slice(0, 10);
}

const TODAY = new Date().toISOString().slice(0, 10);
const EXPENSE_ANCHOR = advanceDateByDays(TODAY, 10);
const INCOME_ANCHOR = advanceDateByDays(TODAY, 14);
const TARGET_DATE = advanceDateByDays(TODAY, 45);

beforeAll(function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u037');
    if (fs.existsSync(temp_dir))
    {
        const data_dir = path.join(temp_dir, 'data');
        if (fs.existsSync(data_dir))
        {
            const db_file = path.join(data_dir, 'cashpulse.db');
            if (fs.existsSync(db_file)) fs.unlinkSync(db_file);
        }
    }
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (1, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-u037-001', 'item-u037-001', 'Test Bank', 'Checking', 'checking', '7777', 500.00]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, anchor_date, source_account_id, is_active) VALUES ('expense', 'Large Bill', 600.00, 'one-time', ?, 1, 1)",
        [EXPENSE_ANCHOR]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, anchor_date, source_account_id, is_active) VALUES ('income', 'Recovery Deposit', 2000.00, 'one-time', ?, 1, 1)",
        [INCOME_ANCHOR]
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('U037 - Red flag mid-range with recovery by target date', function()
{
    test('calculateProjection returns SUCCESS', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const is_success = result['result'] == 'SUCCESS';
        if (is_success) { pass_count++; writeTestLog('PASS', 'calculateProjection returns SUCCESS'); }
        else { fail_count++; writeTestLog('FAIL', 'calculateProjection returns SUCCESS', JSON.stringify(result)); }
        expect(is_success).toBe(true);
    });

    test('ledger has exactly two events (one expense, one income)', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const ledger_count = result['ledger'].length;
        const correct_count = ledger_count == 2;
        if (correct_count) { pass_count++; writeTestLog('PASS', 'ledger has 2 events'); }
        else { fail_count++; writeTestLog('FAIL', 'ledger has 2 events', 'count=' + ledger_count); }
        expect(correct_count).toBe(true);
    });

    test('first event is the expense on day 10', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const first_entry = result['ledger'][0];
        const is_expense = first_entry['entry_type'] == 'expense';
        const correct_date = first_entry['date'] == EXPENSE_ANCHOR;
        const both_correct = is_expense && correct_date;
        if (both_correct) { pass_count++; writeTestLog('PASS', 'first event is expense on day 10'); }
        else { fail_count++; writeTestLog('FAIL', 'first event is expense on day 10', 'type=' + first_entry['entry_type'] + ' date=' + first_entry['date']); }
        expect(both_correct).toBe(true);
    });

    test('balance after expense is -$100', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const first_entry = result['ledger'][0];
        const expected_balance = -100.00;
        const balance_correct = Math.abs(first_entry['running_balance'] - expected_balance) < 0.01;
        if (balance_correct) { pass_count++; writeTestLog('PASS', 'balance after expense is -$100', 'balance=' + first_entry['running_balance']); }
        else { fail_count++; writeTestLog('FAIL', 'balance after expense is -$100', 'balance=' + first_entry['running_balance']); }
        expect(balance_correct).toBe(true);
    });

    test('second event is the income on day 14', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const second_entry = result['ledger'][1];
        const is_income = second_entry['entry_type'] == 'income';
        const correct_date = second_entry['date'] == INCOME_ANCHOR;
        const both_correct = is_income && correct_date;
        if (both_correct) { pass_count++; writeTestLog('PASS', 'second event is income on day 14'); }
        else { fail_count++; writeTestLog('FAIL', 'second event is income on day 14', 'type=' + second_entry['entry_type'] + ' date=' + second_entry['date']); }
        expect(both_correct).toBe(true);
    });

    test('balance after income recovery is $1900', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const second_entry = result['ledger'][1];
        const expected_balance = 1900.00;
        const balance_correct = Math.abs(second_entry['running_balance'] - expected_balance) < 0.01;
        if (balance_correct) { pass_count++; writeTestLog('PASS', 'balance after recovery is $1900', 'balance=' + second_entry['running_balance']); }
        else { fail_count++; writeTestLog('FAIL', 'balance after recovery is $1900', 'balance=' + second_entry['running_balance']); }
        expect(balance_correct).toBe(true);
    });

    test('ending balance is positive ($1900)', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const ending_balance = result['accounts'][0]['ending_balance'];
        const expected_ending = 1900.00;
        const balance_correct = Math.abs(ending_balance - expected_ending) < 0.01;
        if (balance_correct) { pass_count++; writeTestLog('PASS', 'ending balance is $1900', 'ending=' + ending_balance); }
        else { fail_count++; writeTestLog('FAIL', 'ending balance is $1900', 'ending=' + ending_balance); }
        expect(balance_correct).toBe(true);
    });

    test('red flag is STILL raised despite positive ending balance', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const account_flag = result['accounts'][0]['flag'];
        const is_red = account_flag == 'red';
        if (is_red) { pass_count++; writeTestLog('PASS', 'red flag raised despite recovery', 'flag=' + account_flag); }
        else { fail_count++; writeTestLog('FAIL', 'red flag raised despite recovery', 'flag=' + account_flag); }
        expect(is_red).toBe(true);
    });

    test('red warning references the overdraw date', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let red_warning_date = null;
        for (const warn of result['warnings'])
        {
            if (warn['type'] == 'red')
            {
                red_warning_date = warn['date'];
                break;
            }
        }
        const date_matches = red_warning_date == EXPENSE_ANCHOR;
        if (date_matches) { pass_count++; writeTestLog('PASS', 'red warning date matches expense date', 'date=' + red_warning_date); }
        else { fail_count++; writeTestLog('FAIL', 'red warning date matches expense date', 'warning_date=' + red_warning_date + ' expense_date=' + EXPENSE_ANCHOR); }
        expect(date_matches).toBe(true);
    });

    test('flag_date on account is the overdraw date not the recovery date', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const flag_date = result['accounts'][0]['flag_date'];
        const is_overdraw_date = flag_date == EXPENSE_ANCHOR;
        if (is_overdraw_date) { pass_count++; writeTestLog('PASS', 'flag_date is overdraw date', 'flag_date=' + flag_date); }
        else { fail_count++; writeTestLog('FAIL', 'flag_date is overdraw date', 'flag_date=' + flag_date + ' expected=' + EXPENSE_ANCHOR); }
        expect(is_overdraw_date).toBe(true);
    });
});
