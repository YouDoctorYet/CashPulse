const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U038';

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
const COOCCUR_DATE = advanceDateByDays(TODAY, 14);
const TARGET_DATE = advanceDateByDays(TODAY, 15);
const COOCCUR_DAY_OF_MONTH = parseInt(COOCCUR_DATE.slice(8), 10);

beforeAll(function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u038');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    if (init_result['result'] != 'SUCCESS') return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (1, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-u038-001', 'item-u038-001', 'Test Bank', 'Checking', 'checking', '1111', 2000.00]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, anchor_date, source_account_id, is_active) VALUES ('income', 'Paycheck', 1500.00, 'bi-weekly', ?, 1, 1)",
        [COOCCUR_DATE]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active) VALUES ('expense', 'Rent', 2500.00, 'monthly', ?, 1, 1)",
        [COOCCUR_DAY_OF_MONTH]
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('Same-day events - income applied before expenses', function()
{
    test('both income and expense events appear on the co-occurring date', function()
    {
        const test_name = 'both income and expense events appear on the co-occurring date';

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const cooccur_events = [];
        for (const evt of result['ledger'])
        {
            if (evt['date'] == COOCCUR_DATE) cooccur_events.push(evt);
        }

        const has_both = cooccur_events.length >= 2;
        let has_income_on_day = false;
        let has_expense_on_day = false;
        for (const evt of cooccur_events)
        {
            if (evt['entry_type'] == 'income') has_income_on_day = true;
            if (evt['entry_type'] == 'expense') has_expense_on_day = true;
        }

        if (has_both && has_income_on_day && has_expense_on_day) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'cooccur_events.length=' + cooccur_events.length + ' has_income=' + has_income_on_day + ' has_expense=' + has_expense_on_day); }
        expect(has_both).toBe(true);
        expect(has_income_on_day).toBe(true);
        expect(has_expense_on_day).toBe(true);
    });

    test('income event appears before expense event in ledger on co-occurring date', function()
    {
        const test_name = 'income event appears before expense event in ledger on co-occurring date';

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const cooccur_events = [];
        for (const evt of result['ledger'])
        {
            if (evt['date'] == COOCCUR_DATE) cooccur_events.push(evt);
        }

        const income_idx = cooccur_events.findIndex ? cooccur_events.findIndex(function(e) { return e['entry_type'] == 'income'; }) : -1;
        const expense_idx = cooccur_events.findIndex ? cooccur_events.findIndex(function(e) { return e['entry_type'] == 'expense'; }) : -1;

        let income_before_expense = false;
        let found_income_first = false;
        let found_expense_after = false;
        for (let i = 0; i < cooccur_events.length; i++)
        {
            if (cooccur_events[i]['entry_type'] == 'income' && !found_income_first)
            {
                found_income_first = true;
            }
            if (found_income_first && cooccur_events[i]['entry_type'] == 'expense')
            {
                found_expense_after = true;
            }
        }
        income_before_expense = found_income_first && found_expense_after;

        if (income_before_expense) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'income_idx=' + income_idx + ' expense_idx=' + expense_idx); }
        expect(income_before_expense).toBe(true);
    });

    test('running balance after income event is 3500', function()
    {
        const test_name = 'running balance after income event is 3500';

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let balance_after_income = null;
        for (const evt of result['ledger'])
        {
            if (evt['date'] == COOCCUR_DATE && evt['entry_type'] == 'income')
            {
                balance_after_income = evt['running_balance'];
                break;
            }
        }

        const is_correct = balance_after_income == 3500;
        if (is_correct) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'balance_after_income=' + balance_after_income); }
        expect(is_correct).toBe(true);
    });

    test('running balance after expense event is 1000', function()
    {
        const test_name = 'running balance after expense event is 1000';

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let balance_after_expense = null;
        for (const evt of result['ledger'])
        {
            if (evt['date'] == COOCCUR_DATE && evt['entry_type'] == 'expense')
            {
                balance_after_expense = evt['running_balance'];
            }
        }

        const is_correct = balance_after_expense == 1000;
        if (is_correct) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'balance_after_expense=' + balance_after_expense); }
        expect(is_correct).toBe(true);
    });

    test('no red warning because income is processed before expense', function()
    {
        const test_name = 'no red warning because income is processed before expense';

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let has_red_warning = false;
        for (const warning_item of result['warnings'])
        {
            if (warning_item['type'] == 'red') has_red_warning = true;
        }

        const account_flag = result['accounts'][0]['flag'];
        const no_red_flag = account_flag != 'red';

        if (!has_red_warning && no_red_flag) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'has_red_warning=' + has_red_warning + ' account_flag=' + account_flag); }
        expect(has_red_warning).toBe(false);
        expect(no_red_flag).toBe(true);
    });
});
