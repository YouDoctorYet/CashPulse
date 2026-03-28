const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U012';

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
const PAYCHECK_NEXT = advanceDateByDays(TODAY, 7);
const EXPENSE_NEXT = advanceDateByDays(TODAY, 20);
const TARGET_DATE = advanceDateByDays(TODAY, 60);

beforeAll(async function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u012');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (1, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-proj-001', 'item-proj-001', 'Proj Bank', 'Checking', 'checking', '1234', 2000.00]
    );

    database_access.runDatabaseExecute(
        `INSERT INTO recurring_patterns (pattern_type, account_id, description, typical_amount, frequency_days, last_occurrence_date, next_projected_date)
              VALUES ('paycheck', 1, 'Paycheck', 1500.00, 14, ?, ?)`,
        [TODAY, PAYCHECK_NEXT]
    );

    database_access.runDatabaseExecute(
        `INSERT INTO recurring_patterns (pattern_type, account_id, description, typical_amount, frequency_days, last_occurrence_date, next_projected_date)
              VALUES ('recurring_expense', 1, 'Rent', 800.00, 30, ?, ?)`,
        [TODAY, EXPENSE_NEXT]
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('Projection engine - balance calculation', function()
{
    test('calculateProjection returns SUCCESS for future target date', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const is_success = result['result'] == 'SUCCESS';
        if (is_success) { pass_count++; writeTestLog('PASS', 'calculateProjection returns SUCCESS for future target date'); }
        else { fail_count++; writeTestLog('FAIL', 'calculateProjection returns SUCCESS for future target date', JSON.stringify(result)); }
        expect(is_success).toBe(true);
    });

    test('projection generates paycheck events', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const paycheck_events = [];
        for (const evt of result['events'])
        {
            if (evt['pattern_type'] == 'paycheck') paycheck_events.push(evt);
        }
        const has_paychecks = paycheck_events.length >= 2;
        if (has_paychecks) { pass_count++; writeTestLog('PASS', 'projection generates paycheck events'); }
        else { fail_count++; writeTestLog('FAIL', 'projection generates paycheck events', 'count=' + paycheck_events.length); }
        expect(has_paychecks).toBe(true);
    });

    test('projection generates expense events', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const expense_events = [];
        for (const evt of result['events'])
        {
            if (evt['pattern_type'] == 'recurring_expense') expense_events.push(evt);
        }
        const has_expenses = expense_events.length >= 1;
        if (has_expenses) { pass_count++; writeTestLog('PASS', 'projection generates expense events'); }
        else { fail_count++; writeTestLog('FAIL', 'projection generates expense events', 'count=' + expense_events.length); }
        expect(has_expenses).toBe(true);
    });

    test('paycheck events increase running balance', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let prev_balance = 2000.00;
        let paycheck_increased_balance = false;
        for (const evt of result['events'])
        {
            if (evt['pattern_type'] == 'paycheck')
            {
                if (evt['running_balance'] > prev_balance)
                {
                    paycheck_increased_balance = true;
                    break;
                }
            }
            prev_balance = evt['running_balance'];
        }
        if (paycheck_increased_balance) { pass_count++; writeTestLog('PASS', 'paycheck events increase running balance'); }
        else { fail_count++; writeTestLog('FAIL', 'paycheck events increase running balance'); }
        expect(paycheck_increased_balance).toBe(true);
    });

    test('expense events decrease running balance', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let found_decrease = false;
        for (let i = 1; i < result['events'].length; i++)
        {
            const prev = result['events'][i - 1];
            const curr = result['events'][i];
            if (curr['pattern_type'] == 'recurring_expense' && curr['account_id'] == prev['account_id'])
            {
                if (curr['running_balance'] < prev['running_balance'])
                {
                    found_decrease = true;
                    break;
                }
            }
        }
        if (found_decrease) { pass_count++; writeTestLog('PASS', 'expense events decrease running balance'); }
        else { fail_count++; writeTestLog('FAIL', 'expense events decrease running balance'); }
        expect(found_decrease).toBe(true);
    });

    test('calculateProjection returns empty result for past target date', function()
    {
        const past_date = advanceDateByDays(TODAY, -10);
        const result = projection_engine.calculateProjection(past_date, database_access);
        const is_empty = result['result'] == 'SUCCESS' && result['events'].length == 0;
        if (is_empty) { pass_count++; writeTestLog('PASS', 'calculateProjection returns empty result for past target date'); }
        else { fail_count++; writeTestLog('FAIL', 'calculateProjection returns empty result for past target date', JSON.stringify(result)); }
        expect(is_empty).toBe(true);
    });

    test('calculateProjection returns empty result for today target date', function()
    {
        const result = projection_engine.calculateProjection(TODAY, database_access);
        const is_empty = result['result'] == 'SUCCESS' && result['events'].length == 0;
        if (is_empty) { pass_count++; writeTestLog('PASS', 'calculateProjection returns empty result for today target date'); }
        else { fail_count++; writeTestLog('FAIL', 'calculateProjection returns empty result for today target date', JSON.stringify(result)); }
        expect(is_empty).toBe(true);
    });

    test('projection includes projected_balance in account_balances', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const has_balance_summary = result['account_balances'].length > 0
            && result['account_balances'][0]['projected_balance'] !== undefined;
        const projected_differs_from_current = has_balance_summary
            && result['account_balances'][0]['projected_balance'] != result['account_balances'][0]['current_balance'];

        if (has_balance_summary && projected_differs_from_current) { pass_count++; writeTestLog('PASS', 'projection includes projected_balance in account_balances'); }
        else { fail_count++; writeTestLog('FAIL', 'projection includes projected_balance in account_balances', JSON.stringify(result['account_balances'])); }
        expect(has_balance_summary).toBe(true);
        expect(projected_differs_from_current).toBe(true);
    });

    test('all events are labeled Projected', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let all_projected = true;
        for (const evt of result['events'])
        {
            if (evt['label'] != 'Projected')
            {
                all_projected = false;
                break;
            }
        }
        if (all_projected) { pass_count++; writeTestLog('PASS', 'all events are labeled Projected'); }
        else { fail_count++; writeTestLog('FAIL', 'all events are labeled Projected'); }
        expect(all_projected).toBe(true);
    });
});
