const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U031';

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
const PAYCHECK_ANCHOR = advanceDateByDays(TODAY, 7);
const TARGET_DATE = advanceDateByDays(TODAY, 60);

beforeAll(function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u031');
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
        ['acct-u031-001', 'item-u031-001', 'Test Bank', 'Main Checking', 'checking', '4321', 2000.00]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, anchor_date, source_account_id, is_active) VALUES ('income', 'Bi-Weekly Paycheck', 1500.00, 'bi-weekly', ?, 1, 1)",
        [PAYCHECK_ANCHOR]
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('U031 - Single checking, bi-weekly paycheck, no expenses', function()
{
    test('calculateProjection returns SUCCESS', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const is_success = result['result'] == 'SUCCESS';
        if (is_success) { pass_count++; writeTestLog('PASS', 'calculateProjection returns SUCCESS'); }
        else { fail_count++; writeTestLog('FAIL', 'calculateProjection returns SUCCESS', JSON.stringify(result)); }
        expect(is_success).toBe(true);
    });

    test('ledger contains approximately 4 paycheck events over 60 days', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const income_events = [];
        for (const entry of result['ledger'])
        {
            if (entry['entry_type'] == 'income') income_events.push(entry);
        }
        const event_count = income_events.length;
        const count_in_range = event_count >= 3 && event_count <= 5;
        if (count_in_range) { pass_count++; writeTestLog('PASS', 'ledger contains ~4 paycheck events', 'count=' + event_count); }
        else { fail_count++; writeTestLog('FAIL', 'ledger contains ~4 paycheck events', 'count=' + event_count); }
        expect(count_in_range).toBe(true);
    });

    test('all ledger events are income type', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let all_income = true;
        for (const entry of result['ledger'])
        {
            if (entry['entry_type'] != 'income')
            {
                all_income = false;
                break;
            }
        }
        if (all_income) { pass_count++; writeTestLog('PASS', 'all ledger events are income type'); }
        else { fail_count++; writeTestLog('FAIL', 'all ledger events are income type'); }
        expect(all_income).toBe(true);
    });

    test('ending balance reflects starting balance plus all paychecks', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const account_summary = result['accounts'][0];
        const starting_balance = account_summary['starting_balance'];
        const ending_balance = account_summary['ending_balance'];

        const income_count = result['ledger'].length;
        const expected_ending = starting_balance + (income_count * 1500.00);

        const balance_matches = Math.abs(ending_balance - expected_ending) < 0.01;
        if (balance_matches) { pass_count++; writeTestLog('PASS', 'ending balance matches expected', 'ending=' + ending_balance + ' expected=' + expected_ending); }
        else { fail_count++; writeTestLog('FAIL', 'ending balance matches expected', 'ending=' + ending_balance + ' expected=' + expected_ending); }
        expect(balance_matches).toBe(true);
    });

    test('ending balance is approximately $8000', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const ending_balance = result['accounts'][0]['ending_balance'];
        const in_range = ending_balance >= 6500 && ending_balance <= 9500;
        if (in_range) { pass_count++; writeTestLog('PASS', 'ending balance is approximately $8000', 'ending=' + ending_balance); }
        else { fail_count++; writeTestLog('FAIL', 'ending balance is approximately $8000', 'ending=' + ending_balance); }
        expect(in_range).toBe(true);
    });

    test('running balance increases with each paycheck event', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let balance_always_increased = true;
        let prev_balance = 2000.00;
        for (const entry of result['ledger'])
        {
            if (entry['running_balance'] <= prev_balance)
            {
                balance_always_increased = false;
                break;
            }
            prev_balance = entry['running_balance'];
        }
        if (balance_always_increased) { pass_count++; writeTestLog('PASS', 'running balance increases with each paycheck'); }
        else { fail_count++; writeTestLog('FAIL', 'running balance increases with each paycheck'); }
        expect(balance_always_increased).toBe(true);
    });

    test('no warnings are generated for positive growing balance', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const warning_count = result['warnings'].length;
        const no_warnings = warning_count == 0;
        if (no_warnings) { pass_count++; writeTestLog('PASS', 'no warnings generated'); }
        else { fail_count++; writeTestLog('FAIL', 'no warnings generated', 'warnings=' + warning_count); }
        expect(no_warnings).toBe(true);
    });

    test('account flag is none', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const account_flag = result['accounts'][0]['flag'];
        const flag_is_none = account_flag == 'none';
        if (flag_is_none) { pass_count++; writeTestLog('PASS', 'account flag is none'); }
        else { fail_count++; writeTestLog('FAIL', 'account flag is none', 'flag=' + account_flag); }
        expect(flag_is_none).toBe(true);
    });

    test('all events have amount_type Actual for manual income', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let all_actual = true;
        for (const entry of result['ledger'])
        {
            if (entry['amount_type'] != 'Actual')
            {
                all_actual = false;
                break;
            }
        }
        if (all_actual) { pass_count++; writeTestLog('PASS', 'all events have amount_type Actual'); }
        else { fail_count++; writeTestLog('FAIL', 'all events have amount_type Actual'); }
        expect(all_actual).toBe(true);
    });
});
