const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U036';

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
const EXPENSE_DAY = parseInt(advanceDateByDays(TODAY, 15).slice(8), 10);
const TARGET_DATE = advanceDateByDays(TODAY, 45);

beforeAll(function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u036');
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
        "UPDATE settings SET setting_value = '500' WHERE setting_key = 'projection_threshold'",
        []
    );

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (1, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-u036-001', 'item-u036-001', 'Test Bank', 'Checking', 'checking', '6666', 600.00]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active) VALUES ('expense', 'Utility Bill', 200.00, 'monthly', ?, 1, 1)",
        [EXPENSE_DAY]
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('U036 - Yellow flag triggered by balance below threshold', function()
{
    test('calculateProjection returns SUCCESS', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const is_success = result['result'] == 'SUCCESS';
        if (is_success) { pass_count++; writeTestLog('PASS', 'calculateProjection returns SUCCESS'); }
        else { fail_count++; writeTestLog('FAIL', 'calculateProjection returns SUCCESS', JSON.stringify(result)); }
        expect(is_success).toBe(true);
    });

    test('projection threshold is 500', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const threshold_correct = result['projection_threshold'] == 500;
        if (threshold_correct) { pass_count++; writeTestLog('PASS', 'projection threshold is 500'); }
        else { fail_count++; writeTestLog('FAIL', 'projection threshold is 500', 'threshold=' + result['projection_threshold']); }
        expect(threshold_correct).toBe(true);
    });

    test('warnings array contains at least one warning', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const has_warnings = result['warnings'].length >= 1;
        if (has_warnings) { pass_count++; writeTestLog('PASS', 'warnings present', 'count=' + result['warnings'].length); }
        else { fail_count++; writeTestLog('FAIL', 'warnings present', 'count=' + result['warnings'].length); }
        expect(has_warnings).toBe(true);
    });

    test('at least one warning has type yellow', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let has_yellow = false;
        for (const warn of result['warnings'])
        {
            if (warn['type'] == 'yellow')
            {
                has_yellow = true;
                break;
            }
        }
        if (has_yellow) { pass_count++; writeTestLog('PASS', 'yellow warning found'); }
        else { fail_count++; writeTestLog('FAIL', 'yellow warning found', JSON.stringify(result['warnings'])); }
        expect(has_yellow).toBe(true);
    });

    test('yellow warning balance is between 0 and 500', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let yellow_balance_correct = false;
        for (const warn of result['warnings'])
        {
            if (warn['type'] == 'yellow' && warn['balance'] >= 0 && warn['balance'] < 500)
            {
                yellow_balance_correct = true;
                break;
            }
        }
        if (yellow_balance_correct) { pass_count++; writeTestLog('PASS', 'yellow warning balance in range [0, 500)'); }
        else { fail_count++; writeTestLog('FAIL', 'yellow warning balance in range [0, 500)', JSON.stringify(result['warnings'])); }
        expect(yellow_balance_correct).toBe(true);
    });

    test('account flag is yellow', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const account_flag = result['accounts'][0]['flag'];
        const is_yellow = account_flag == 'yellow';
        if (is_yellow) { pass_count++; writeTestLog('PASS', 'account flag is yellow', 'flag=' + account_flag); }
        else { fail_count++; writeTestLog('FAIL', 'account flag is yellow', 'flag=' + account_flag); }
        expect(is_yellow).toBe(true);
    });

    test('balance after first expense is $400', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let first_expense_entry = null;
        for (const entry of result['ledger'])
        {
            if (entry['entry_type'] == 'expense')
            {
                first_expense_entry = entry;
                break;
            }
        }
        const expected_balance = 400.00;
        const balance_correct = first_expense_entry != null && Math.abs(first_expense_entry['running_balance'] - expected_balance) < 0.01;
        if (balance_correct) { pass_count++; writeTestLog('PASS', 'balance after first expense is $400', 'balance=' + (first_expense_entry ? first_expense_entry['running_balance'] : 'null')); }
        else { fail_count++; writeTestLog('FAIL', 'balance after first expense is $400', 'balance=' + (first_expense_entry ? first_expense_entry['running_balance'] : 'null')); }
        expect(balance_correct).toBe(true);
    });

    test('no red warnings are generated since balance stays at or above zero', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let has_red = false;
        for (const warn of result['warnings'])
        {
            if (warn['type'] == 'red')
            {
                has_red = true;
                break;
            }
        }
        const no_red = !has_red;
        if (no_red) { pass_count++; writeTestLog('PASS', 'no red warnings generated'); }
        else { fail_count++; writeTestLog('FAIL', 'no red warnings generated'); }
        expect(no_red).toBe(true);
    });

    test('account flag_date is set for yellow flag', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const flag_date = result['accounts'][0]['flag_date'];
        const has_date = flag_date != null && typeof flag_date == 'string' && flag_date.length == 10;
        if (has_date) { pass_count++; writeTestLog('PASS', 'flag_date set for yellow flag', 'date=' + flag_date); }
        else { fail_count++; writeTestLog('FAIL', 'flag_date set for yellow flag', 'date=' + flag_date); }
        expect(has_date).toBe(true);
    });
});
