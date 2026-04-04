const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U039';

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
const TARGET_DATE = advanceDateByDays(TODAY, 120);

function getDaysInMonth(year, month)
{
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

beforeAll(function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u039');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    if (init_result['result'] != 'SUCCESS') return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (1, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-u039-001', 'item-u039-001', 'Test Bank', 'Checking', 'checking', '2222', 5000.00]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active) VALUES ('expense', 'Rent', 1000.00, 'monthly', 31, 1, 1)",
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('Monthly payment on day 31 in short months', function()
{
    test('projection returns SUCCESS over 120 days', function()
    {
        const test_name = 'projection returns SUCCESS over 120 days';

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const is_success = result['result'] == 'SUCCESS';
        if (is_success) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, JSON.stringify(result)); }
        expect(is_success).toBe(true);
    });

    test('all rent event dates are valid calendar dates', function()
    {
        const test_name = 'all rent event dates are valid calendar dates';

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let all_valid = true;
        const invalid_dates = [];
        for (const evt of result['ledger'])
        {
            if (evt['description'] != 'Rent') continue;
            const date_parts = evt['date'].split('-');
            const event_year = parseInt(date_parts[0], 10);
            const event_month = parseInt(date_parts[1], 10);
            const event_day = parseInt(date_parts[2], 10);
            const max_day = getDaysInMonth(event_year, event_month);
            if (event_day > max_day)
            {
                all_valid = false;
                invalid_dates.push(evt['date']);
            }
        }

        if (all_valid) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'invalid_dates=' + invalid_dates.join(',')); }
        expect(all_valid).toBe(true);
    });

    test('rent in 30-day months falls on the 30th', function()
    {
        const test_name = 'rent in 30-day months falls on the 30th';

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const thirty_day_months = [4, 6, 9, 11];
        let all_clamped_correctly = true;
        const found_violations = [];

        for (const evt of result['ledger'])
        {
            if (evt['description'] != 'Rent') continue;
            const date_parts = evt['date'].split('-');
            const event_month = parseInt(date_parts[1], 10);
            const event_day = parseInt(date_parts[2], 10);

            let is_thirty_day = false;
            for (const short_month of thirty_day_months)
            {
                if (short_month == event_month) is_thirty_day = true;
            }

            if (is_thirty_day && event_day != 30)
            {
                all_clamped_correctly = false;
                found_violations.push(evt['date'] + ' (day=' + event_day + ')');
            }
        }

        if (all_clamped_correctly) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'violations=' + found_violations.join(',')); }
        expect(all_clamped_correctly).toBe(true);
    });

    test('rent in February falls on 28 or 29', function()
    {
        const test_name = 'rent in February falls on 28 or 29';

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let feb_ok = true;
        const feb_violations = [];

        for (const evt of result['ledger'])
        {
            if (evt['description'] != 'Rent') continue;
            const date_parts = evt['date'].split('-');
            const event_year = parseInt(date_parts[0], 10);
            const event_month = parseInt(date_parts[1], 10);
            const event_day = parseInt(date_parts[2], 10);

            if (event_month != 2) continue;

            const feb_days = getDaysInMonth(event_year, 2);
            if (event_day != feb_days)
            {
                feb_ok = false;
                feb_violations.push(evt['date'] + ' (expected day=' + feb_days + ')');
            }
        }

        if (feb_ok) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'feb_violations=' + feb_violations.join(',')); }
        expect(feb_ok).toBe(true);
    });

    test('at least 3 rent events appear over 120 days', function()
    {
        const test_name = 'at least 3 rent events appear over 120 days';

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let rent_count = 0;
        for (const evt of result['ledger'])
        {
            if (evt['description'] == 'Rent') rent_count++;
        }

        const has_enough = rent_count >= 3;
        if (has_enough) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'rent_count=' + rent_count); }
        expect(has_enough).toBe(true);
    });
});
