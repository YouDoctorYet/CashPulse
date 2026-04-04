const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U032';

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
const CC_PAYMENT_DAY = parseInt(advanceDateByDays(TODAY, 20).slice(8), 10);

beforeAll(function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u032');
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
        ['acct-u032-chk', 'item-u032-001', 'Test Bank', 'Checking', 'checking', '1111', 5000.00]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (2, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-u032-cc', 'item-u032-002', 'Chase', 'Freedom Card', 'credit', '2222', 0]
    );

    const next_due_date = advanceDateByDays(TODAY, 60);
    database_access.runDatabaseExecute(
        "UPDATE accounts SET last_statement_balance = ?, next_payment_due_date = ? WHERE id = 2",
        [800.00, next_due_date]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, anchor_date, source_account_id, is_active) VALUES ('income', 'Paycheck', 2000.00, 'bi-weekly', ?, 1, 1)",
        [PAYCHECK_ANCHOR]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, linked_cc_account_id, is_active) VALUES ('expense', 'Chase CC Payment', 0, 'monthly', ?, 1, 2, 1)",
        [CC_PAYMENT_DAY]
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('U032 - CC payment with actual statement balance', function()
{
    test('calculateProjection returns SUCCESS', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const is_success = result['result'] == 'SUCCESS';
        if (is_success) { pass_count++; writeTestLog('PASS', 'calculateProjection returns SUCCESS'); }
        else { fail_count++; writeTestLog('FAIL', 'calculateProjection returns SUCCESS', JSON.stringify(result)); }
        expect(is_success).toBe(true);
    });

    test('ledger contains at least one CC payment event', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const cc_events = [];
        for (const entry of result['ledger'])
        {
            if (entry['entry_type'] == 'expense' && entry['source'] == 'manual_linked_cc') cc_events.push(entry);
        }
        const has_cc_events = cc_events.length >= 1;
        if (has_cc_events) { pass_count++; writeTestLog('PASS', 'ledger contains CC payment events', 'count=' + cc_events.length); }
        else { fail_count++; writeTestLog('FAIL', 'ledger contains CC payment events', 'count=' + cc_events.length); }
        expect(has_cc_events).toBe(true);
    });

    test('CC payment amount uses actual balance of $800', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let first_cc_event = null;
        for (const entry of result['ledger'])
        {
            if (entry['source'] == 'manual_linked_cc')
            {
                first_cc_event = entry;
                break;
            }
        }
        const amount_correct = first_cc_event != null && Math.abs(first_cc_event['amount']) == 800.00;
        if (amount_correct) { pass_count++; writeTestLog('PASS', 'CC payment amount is $800 actual balance'); }
        else
        {
            const actual_amount = first_cc_event ? first_cc_event['amount'] : 'no event';
            fail_count++;
            writeTestLog('FAIL', 'CC payment amount is $800 actual balance', 'amount=' + actual_amount);
        }
        expect(amount_correct).toBe(true);
    });

    test('CC payment is labeled as Actual amount_type', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let first_cc_event = null;
        for (const entry of result['ledger'])
        {
            if (entry['source'] == 'manual_linked_cc')
            {
                first_cc_event = entry;
                break;
            }
        }
        const is_actual = first_cc_event != null && first_cc_event['amount_type'] == 'Actual';
        if (is_actual) { pass_count++; writeTestLog('PASS', 'CC payment labeled as Actual'); }
        else
        {
            const label_value = first_cc_event ? first_cc_event['amount_type'] : 'no event';
            fail_count++;
            writeTestLog('FAIL', 'CC payment labeled as Actual', 'amount_type=' + label_value);
        }
        expect(is_actual).toBe(true);
    });

    test('ledger also contains paycheck income events', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const income_events = [];
        for (const entry of result['ledger'])
        {
            if (entry['entry_type'] == 'income') income_events.push(entry);
        }
        const has_income = income_events.length >= 1;
        if (has_income) { pass_count++; writeTestLog('PASS', 'ledger contains income events', 'count=' + income_events.length); }
        else { fail_count++; writeTestLog('FAIL', 'ledger contains income events', 'count=' + income_events.length); }
        expect(has_income).toBe(true);
    });

    test('ending balance accounts for both income and CC payment', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const ending_balance = result['accounts'][0]['ending_balance'];
        const starting_balance = result['accounts'][0]['starting_balance'];
        const differs_from_start = ending_balance != starting_balance;
        if (differs_from_start) { pass_count++; writeTestLog('PASS', 'ending balance differs from starting', 'start=' + starting_balance + ' end=' + ending_balance); }
        else { fail_count++; writeTestLog('FAIL', 'ending balance differs from starting', 'start=' + starting_balance + ' end=' + ending_balance); }
        expect(differs_from_start).toBe(true);
    });

    test('CC payment events have negative amount in ledger', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let all_cc_negative = true;
        for (const entry of result['ledger'])
        {
            if (entry['source'] == 'manual_linked_cc')
            {
                if (entry['amount'] >= 0)
                {
                    all_cc_negative = false;
                    break;
                }
            }
        }
        if (all_cc_negative) { pass_count++; writeTestLog('PASS', 'CC payment amounts are negative in ledger'); }
        else { fail_count++; writeTestLog('FAIL', 'CC payment amounts are negative in ledger'); }
        expect(all_cc_negative).toBe(true);
    });
});
