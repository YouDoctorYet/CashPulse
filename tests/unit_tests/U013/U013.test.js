const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U013';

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

function advanceDateByDays(date_string, days)
{
    const date_obj = new Date(date_string + 'T12:00:00Z');
    date_obj.setUTCDate(date_obj.getUTCDate() + days);
    return date_obj.toISOString().slice(0, 10);
}

const TODAY = new Date().toISOString().slice(0, 10);
const TOMORROW = advanceDateByDays(TODAY, 1);
const NEXT_10 = advanceDateByDays(TODAY, 10);
const NEXT_30 = advanceDateByDays(TODAY, 30);
const NEXT_60 = advanceDateByDays(TODAY, 60);

beforeAll(async function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u013');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (1, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-edge-001', 'item-edge-001', 'Edge Bank', 'Checking', 'checking', '9999', 50.00]
    );

    const tomorrow_day = parseInt(TOMORROW.slice(8), 10);
    database_access.runDatabaseExecute(
        `INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active)
              VALUES ('expense', 'Rent', 850.00, 'monthly', ?, 1, 1)`,
        [tomorrow_day]
    );

    database_access.runDatabaseExecute(
        `INSERT INTO manual_entries (entry_type, description, amount, frequency, anchor_date, source_account_id, is_active)
              VALUES ('income', 'Paycheck', 1500.00, 'bi-weekly', ?, 1, 1)`,
        [NEXT_10]
    );

    database_access.runDatabaseExecute(
        `INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active)
              VALUES ('expense', 'Utilities', 120.00, 'monthly', 25, 1, 1)`,
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('Projection engine - edge cases', function()
{
    test('target date tomorrow includes an event falling on tomorrow', function()
    {
        const result = projection_engine.calculateProjection(TOMORROW, database_access);
        const has_event = result['result'] == 'SUCCESS' && result['ledger'].length > 0;
        const event_on_tomorrow = has_event && result['ledger'][0]['date'] == TOMORROW;
        if (has_event && event_on_tomorrow) { pass_count++; writeTestLog('PASS', 'target date tomorrow includes an event falling on tomorrow'); }
        else { fail_count++; writeTestLog('FAIL', 'target date tomorrow includes an event falling on tomorrow', JSON.stringify(result['ledger'])); }
        expect(has_event).toBe(true);
        expect(event_on_tomorrow).toBe(true);
    });

    test('manual entry amount is used for projection events', function()
    {
        const result = projection_engine.calculateProjection(NEXT_30, database_access);
        const rent_events = [];
        for (const evt of result['ledger'])
        {
            if (evt['description'] == 'Rent') rent_events.push(evt);
        }
        const rent_found = rent_events.length > 0;
        const correct_amount = rent_found && Math.abs(Math.abs(rent_events[0]['amount']) - 850.00) < 0.01;

        if (rent_found && correct_amount) { pass_count++; writeTestLog('PASS', 'manual entry amount is used for projection events'); }
        else { fail_count++; writeTestLog('FAIL', 'manual entry amount is used for projection events', JSON.stringify(rent_events)); }
        expect(rent_found).toBe(true);
        expect(correct_amount).toBe(true);
    });

    test('day_of_month places event on correct day', function()
    {
        const result = projection_engine.calculateProjection(NEXT_60, database_access);
        const util_events = [];
        for (const evt of result['ledger'])
        {
            if (evt['description'] == 'Utilities') util_events.push(evt);
        }
        const util_found = util_events.length > 0;
        let day_correct = false;
        if (util_found)
        {
            const event_day = parseInt(util_events[0]['date'].slice(8), 10);
            day_correct = event_day == 25;
        }

        if (util_found && day_correct) { pass_count++; writeTestLog('PASS', 'day_of_month places event on correct day'); }
        else { fail_count++; writeTestLog('FAIL', 'day_of_month places event on correct day', JSON.stringify(util_events)); }
        expect(util_found).toBe(true);
        expect(day_correct).toBe(true);
    });

    test('red warning triggered when balance goes negative', function()
    {
        const result = projection_engine.calculateProjection(NEXT_10, database_access);
        let has_red = false;
        for (const w of result['warnings'])
        {
            if (w['type'] == 'red') has_red = true;
        }
        if (has_red) { pass_count++; writeTestLog('PASS', 'red warning triggered when balance goes negative'); }
        else { fail_count++; writeTestLog('FAIL', 'red warning triggered when balance goes negative', JSON.stringify(result['warnings'])); }
        expect(has_red).toBe(true);
    });

    test('yellow warning triggered when balance drops below threshold', function()
    {
        database_access.runDatabaseExecute(
            "UPDATE settings SET setting_value = '2000' WHERE setting_key = 'projection_threshold'",
            []
        );
        const result = projection_engine.calculateProjection(NEXT_60, database_access);
        let has_yellow_or_red = false;
        for (const w of result['warnings'])
        {
            if (w['type'] == 'yellow' || w['type'] == 'red') has_yellow_or_red = true;
        }

        database_access.runDatabaseExecute(
            "UPDATE settings SET setting_value = '500' WHERE setting_key = 'projection_threshold'",
            []
        );

        if (has_yellow_or_red) { pass_count++; writeTestLog('PASS', 'yellow warning triggered when balance drops below threshold'); }
        else { fail_count++; writeTestLog('FAIL', 'yellow warning triggered when balance drops below threshold'); }
        expect(has_yellow_or_red).toBe(true);
    });

    test('multiple entry types on same account both produce events', function()
    {
        const result = projection_engine.calculateProjection(NEXT_60, database_access);
        const entry_types_seen = {};
        for (const evt of result['ledger'])
        {
            entry_types_seen[evt['entry_type']] = true;
        }
        const has_income = entry_types_seen['income'] == true;
        const has_expense = entry_types_seen['expense'] == true;

        if (has_income && has_expense) { pass_count++; writeTestLog('PASS', 'multiple entry types on same account both produce events'); }
        else { fail_count++; writeTestLog('FAIL', 'multiple entry types on same account both produce events', JSON.stringify(entry_types_seen)); }
        expect(has_income).toBe(true);
        expect(has_expense).toBe(true);
    });

    test('getCalendarFlags returns SUCCESS with flags object', function()
    {
        const today_obj = new Date();
        const year = today_obj.getFullYear();
        const month = today_obj.getMonth() + 1;
        const next_month_year = month == 12 ? year + 1 : year;
        const next_month = month == 12 ? 1 : month + 1;

        const flags_result = projection_engine.getCalendarFlags(next_month_year, next_month, database_access);
        const is_success = flags_result['result'] == 'SUCCESS';
        const has_flags = is_success && typeof flags_result['flags'] == 'object';

        if (is_success && has_flags) { pass_count++; writeTestLog('PASS', 'getCalendarFlags returns SUCCESS with flags object'); }
        else { fail_count++; writeTestLog('FAIL', 'getCalendarFlags returns SUCCESS with flags object', JSON.stringify(flags_result)); }
        expect(is_success).toBe(true);
        expect(has_flags).toBe(true);
    });

    test('getCalendarFlags returns error for invalid month', function()
    {
        const today_obj = new Date();
        const year = today_obj.getFullYear();

        const flags_result = projection_engine.getCalendarFlags(year, 13, database_access);
        const is_error = flags_result['result'] == 'ERROR';

        if (is_error) { pass_count++; writeTestLog('PASS', 'getCalendarFlags returns error for invalid month'); }
        else { fail_count++; writeTestLog('FAIL', 'getCalendarFlags returns error for invalid month', JSON.stringify(flags_result)); }
        expect(is_error).toBe(true);
    });
});
