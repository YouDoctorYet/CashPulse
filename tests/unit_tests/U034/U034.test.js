const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U034';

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
const PAYCHECK_ANCHOR_A = advanceDateByDays(TODAY, 5);
const PAYCHECK_ANCHOR_B = advanceDateByDays(TODAY, 10);
const TARGET_DATE = advanceDateByDays(TODAY, 60);
const CC_A_PAYMENT_DAY = parseInt(advanceDateByDays(TODAY, 18).slice(8), 10);
const CC_B_PAYMENT_DAY = parseInt(advanceDateByDays(TODAY, 25).slice(8), 10);

beforeAll(function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u034');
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
        ['acct-u034-chk1', 'item-u034-001', 'BOA', 'Checking', 'checking', '1001', 3000.00]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (2, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-u034-chk2', 'item-u034-002', 'Chase', 'Checking', 'checking', '2002', 4000.00]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (3, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-u034-cc1', 'item-u034-003', 'Citi', 'Double Cash', 'credit', '3003', 500.00]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (4, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-u034-cc2', 'item-u034-004', 'Amex', 'Platinum', 'credit', '4004', 1200.00]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, anchor_date, source_account_id, is_active) VALUES ('income', 'BOA Paycheck', 1800.00, 'bi-weekly', ?, 1, 1)",
        [PAYCHECK_ANCHOR_A]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, anchor_date, source_account_id, is_active) VALUES ('income', 'Chase Paycheck', 2200.00, 'bi-weekly', ?, 2, 1)",
        [PAYCHECK_ANCHOR_B]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, linked_cc_account_id, is_active) VALUES ('expense', 'Citi CC Payment', 0, 'monthly', ?, 1, 3, 1)",
        [CC_A_PAYMENT_DAY]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, linked_cc_account_id, is_active) VALUES ('expense', 'Amex CC Payment', 0, 'monthly', ?, 2, 4, 1)",
        [CC_B_PAYMENT_DAY]
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('U034 - Two checking accounts with isolated balances', function()
{
    test('calculateProjection returns SUCCESS', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const is_success = result['result'] == 'SUCCESS';
        if (is_success) { pass_count++; writeTestLog('PASS', 'calculateProjection returns SUCCESS'); }
        else { fail_count++; writeTestLog('FAIL', 'calculateProjection returns SUCCESS', JSON.stringify(result)); }
        expect(is_success).toBe(true);
    });

    test('projection returns two checking account summaries', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const account_count = result['accounts'].length;
        const has_two = account_count == 2;
        if (has_two) { pass_count++; writeTestLog('PASS', 'two checking account summaries returned'); }
        else { fail_count++; writeTestLog('FAIL', 'two checking account summaries returned', 'count=' + account_count); }
        expect(has_two).toBe(true);
    });

    test('account 1 starting balance is $3000', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let acct_one = null;
        for (const acct of result['accounts'])
        {
            if (acct['account_id'] == 1) { acct_one = acct; break; }
        }
        const correct_start = acct_one != null && acct_one['starting_balance'] == 3000.00;
        if (correct_start) { pass_count++; writeTestLog('PASS', 'account 1 starting balance is $3000'); }
        else { fail_count++; writeTestLog('FAIL', 'account 1 starting balance is $3000', JSON.stringify(acct_one)); }
        expect(correct_start).toBe(true);
    });

    test('account 2 starting balance is $4000', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let acct_two = null;
        for (const acct of result['accounts'])
        {
            if (acct['account_id'] == 2) { acct_two = acct; break; }
        }
        const correct_start = acct_two != null && acct_two['starting_balance'] == 4000.00;
        if (correct_start) { pass_count++; writeTestLog('PASS', 'account 2 starting balance is $4000'); }
        else { fail_count++; writeTestLog('FAIL', 'account 2 starting balance is $4000', JSON.stringify(acct_two)); }
        expect(correct_start).toBe(true);
    });

    test('BOA income events only affect account 1 balance', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let boa_events_correct_account = true;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'BOA Paycheck' && entry['account_id'] != 1)
            {
                boa_events_correct_account = false;
                break;
            }
        }
        if (boa_events_correct_account) { pass_count++; writeTestLog('PASS', 'BOA income only on account 1'); }
        else { fail_count++; writeTestLog('FAIL', 'BOA income only on account 1'); }
        expect(boa_events_correct_account).toBe(true);
    });

    test('Chase income events only affect account 2 balance', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let chase_events_correct_account = true;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Chase Paycheck' && entry['account_id'] != 2)
            {
                chase_events_correct_account = false;
                break;
            }
        }
        if (chase_events_correct_account) { pass_count++; writeTestLog('PASS', 'Chase income only on account 2'); }
        else { fail_count++; writeTestLog('FAIL', 'Chase income only on account 2'); }
        expect(chase_events_correct_account).toBe(true);
    });

    test('Citi CC payment deducted from account 1 only', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let citi_correct_account = true;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Citi CC Payment' && entry['account_id'] != 1)
            {
                citi_correct_account = false;
                break;
            }
        }
        if (citi_correct_account) { pass_count++; writeTestLog('PASS', 'Citi CC payment from account 1 only'); }
        else { fail_count++; writeTestLog('FAIL', 'Citi CC payment from account 1 only'); }
        expect(citi_correct_account).toBe(true);
    });

    test('Amex CC payment deducted from account 2 only', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let amex_correct_account = true;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Amex CC Payment' && entry['account_id'] != 2)
            {
                amex_correct_account = false;
                break;
            }
        }
        if (amex_correct_account) { pass_count++; writeTestLog('PASS', 'Amex CC payment from account 2 only'); }
        else { fail_count++; writeTestLog('FAIL', 'Amex CC payment from account 2 only'); }
        expect(amex_correct_account).toBe(true);
    });

    test('account 1 ending balance reflects only account 1 events', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);

        let acct_one_income_total = 0;
        let acct_one_expense_total = 0;
        for (const entry of result['ledger'])
        {
            if (entry['account_id'] != 1) continue;
            if (entry['entry_type'] == 'income') acct_one_income_total = acct_one_income_total + entry['amount'];
            if (entry['entry_type'] == 'expense') acct_one_expense_total = acct_one_expense_total + entry['amount'];
        }

        let acct_one_summary = null;
        for (const acct of result['accounts'])
        {
            if (acct['account_id'] == 1) { acct_one_summary = acct; break; }
        }

        const expected_ending = 3000.00 + acct_one_income_total + acct_one_expense_total;
        const balance_matches = Math.abs(acct_one_summary['ending_balance'] - expected_ending) < 0.01;
        if (balance_matches) { pass_count++; writeTestLog('PASS', 'account 1 ending balance matches its events', 'ending=' + acct_one_summary['ending_balance']); }
        else { fail_count++; writeTestLog('FAIL', 'account 1 ending balance matches its events', 'ending=' + acct_one_summary['ending_balance'] + ' expected=' + expected_ending); }
        expect(balance_matches).toBe(true);
    });

    test('account 2 ending balance reflects only account 2 events', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);

        let acct_two_income_total = 0;
        let acct_two_expense_total = 0;
        for (const entry of result['ledger'])
        {
            if (entry['account_id'] != 2) continue;
            if (entry['entry_type'] == 'income') acct_two_income_total = acct_two_income_total + entry['amount'];
            if (entry['entry_type'] == 'expense') acct_two_expense_total = acct_two_expense_total + entry['amount'];
        }

        let acct_two_summary = null;
        for (const acct of result['accounts'])
        {
            if (acct['account_id'] == 2) { acct_two_summary = acct; break; }
        }

        const expected_ending = 4000.00 + acct_two_income_total + acct_two_expense_total;
        const balance_matches = Math.abs(acct_two_summary['ending_balance'] - expected_ending) < 0.01;
        if (balance_matches) { pass_count++; writeTestLog('PASS', 'account 2 ending balance matches its events', 'ending=' + acct_two_summary['ending_balance']); }
        else { fail_count++; writeTestLog('FAIL', 'account 2 ending balance matches its events', 'ending=' + acct_two_summary['ending_balance'] + ' expected=' + expected_ending); }
        expect(balance_matches).toBe(true);
    });
});
