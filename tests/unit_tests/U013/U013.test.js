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

    database_access.runDatabaseExecute(
        `INSERT INTO recurring_patterns (pattern_type, account_id, description, typical_amount, frequency_days, last_occurrence_date, next_projected_date, is_user_override, override_amount)
              VALUES ('recurring_expense', 1, 'Rent', 800.00, 30, ?, ?, 1, 850.00)`,
        [TODAY, TOMORROW]
    );

    database_access.runDatabaseExecute(
        `INSERT INTO recurring_patterns (pattern_type, account_id, description, typical_amount, frequency_days, last_occurrence_date, next_projected_date)
              VALUES ('paycheck', 1, 'Paycheck', 1500.00, 14, ?, ?)`,
        [TODAY, NEXT_10]
    );

    database_access.runDatabaseExecute(
        `INSERT INTO recurring_patterns (pattern_type, account_id, description, typical_amount, frequency_days, last_occurrence_date, next_projected_date, is_user_override, override_day_of_month)
              VALUES ('recurring_expense', 1, 'Utilities', 120.00, 30, ?, ?, 1, 25)`,
        [TODAY, NEXT_30]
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
        const has_event = result['result'] == 'SUCCESS' && result['events'].length > 0;
        const event_on_tomorrow = has_event && result['events'][0]['date'] == TOMORROW;
        if (has_event && event_on_tomorrow) { pass_count++; writeTestLog('PASS', 'target date tomorrow includes an event falling on tomorrow'); }
        else { fail_count++; writeTestLog('FAIL', 'target date tomorrow includes an event falling on tomorrow', JSON.stringify(result['events'])); }
        expect(has_event).toBe(true);
        expect(event_on_tomorrow).toBe(true);
    });

    test('override_amount is used instead of typical_amount when set', function()
    {
        const result = projection_engine.calculateProjection(NEXT_30, database_access);
        const rent_events = [];
        for (const evt of result['events'])
        {
            if (evt['description'] == 'Rent') rent_events.push(evt);
        }
        const rent_found = rent_events.length > 0;
        const override_amount_used = rent_found && Math.abs(rent_events[0]['amount'] - 850.00) < 0.01;

        if (rent_found && override_amount_used) { pass_count++; writeTestLog('PASS', 'override_amount is used instead of typical_amount when set'); }
        else { fail_count++; writeTestLog('FAIL', 'override_amount is used instead of typical_amount when set', JSON.stringify(rent_events)); }
        expect(rent_found).toBe(true);
        expect(override_amount_used).toBe(true);
    });

    test('override_day_of_month adjusts event to correct day', function()
    {
        const result = projection_engine.calculateProjection(NEXT_60, database_access);
        const util_events = [];
        for (const evt of result['events'])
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

        if (util_found && day_correct) { pass_count++; writeTestLog('PASS', 'override_day_of_month adjusts event to correct day'); }
        else { fail_count++; writeTestLog('FAIL', 'override_day_of_month adjusts event to correct day', JSON.stringify(util_events)); }
        expect(util_found).toBe(true);
        expect(day_correct).toBe(true);
    });

    test('red warning triggered when balance goes negative', function()
    {
        const result = projection_engine.calculateProjection(NEXT_10, database_access);
        const has_red = result['has_red_warning'] == true;
        if (has_red) { pass_count++; writeTestLog('PASS', 'red warning triggered when balance goes negative'); }
        else { fail_count++; writeTestLog('FAIL', 'red warning triggered when balance goes negative', 'bal=' + (result['account_balances'][0] ? result['account_balances'][0]['projected_balance'] : 'n/a')); }
        expect(has_red).toBe(true);
    });

    test('yellow warning triggered when balance drops below threshold', function()
    {
        database_access.runDatabaseExecute(
            "UPDATE settings SET setting_value = '2000' WHERE setting_key = 'projection_threshold'",
            []
        );
        const result = projection_engine.calculateProjection(NEXT_60, database_access);
        const has_yellow_or_red = result['has_yellow_warning'] == true || result['has_red_warning'] == true;

        database_access.runDatabaseExecute(
            "UPDATE settings SET setting_value = '500' WHERE setting_key = 'projection_threshold'",
            []
        );

        if (has_yellow_or_red) { pass_count++; writeTestLog('PASS', 'yellow warning triggered when balance drops below threshold'); }
        else { fail_count++; writeTestLog('FAIL', 'yellow warning triggered when balance drops below threshold'); }
        expect(has_yellow_or_red).toBe(true);
    });

    test('multiple patterns on same account both produce events', function()
    {
        const result = projection_engine.calculateProjection(NEXT_60, database_access);
        const pattern_types_seen = {};
        for (const evt of result['events'])
        {
            pattern_types_seen[evt['pattern_type']] = true;
        }
        const has_paycheck = pattern_types_seen['paycheck'] == true;
        const has_expense = pattern_types_seen['recurring_expense'] == true;

        if (has_paycheck && has_expense) { pass_count++; writeTestLog('PASS', 'multiple patterns on same account both produce events'); }
        else { fail_count++; writeTestLog('FAIL', 'multiple patterns on same account both produce events', JSON.stringify(pattern_types_seen)); }
        expect(has_paycheck).toBe(true);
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
