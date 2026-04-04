const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U052';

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
const DUE_DATE = advanceDateByDays(TODAY, 12);
const TARGET_DATE = advanceDateByDays(TODAY, 180);

let db_initialized = false;

beforeAll(function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u052');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const db_file = path.join(temp_dir, 'cashpulse.db');
    if (fs.existsSync(db_file)) fs.unlinkSync(db_file);

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (1, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-u052-001', 'item-u052-001', 'Test Bank', 'Main Checking', 'checking', '1111', 10000.00]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance, last_statement_balance, next_payment_due_date) VALUES (2, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-u052-002', 'item-u052-002', 'Chase', 'Freedom', 'credit card', '4444', 5200.00, 1750.00, DUE_DATE]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO statement_history (account_id, statement_balance, statement_issue_date, minimum_payment, due_date) VALUES (2, 1600.00, '2026-01-01', 32.00, '2026-01-25')",
        []
    );
    database_access.runDatabaseExecute(
        "INSERT INTO statement_history (account_id, statement_balance, statement_issue_date, minimum_payment, due_date) VALUES (2, 1800.00, '2026-02-01', 36.00, '2026-02-25')",
        []
    );
    database_access.runDatabaseExecute(
        "INSERT INTO statement_history (account_id, statement_balance, statement_issue_date, minimum_payment, due_date) VALUES (2, 2000.00, '2026-03-01', 40.00, '2026-03-25')",
        []
    );

    const today_obj = new Date(TODAY + 'T12:00:00Z');
    const anchor_day_of_week = today_obj.getUTCDay();
    let days_to_next_friday = (5 - anchor_day_of_week + 7) % 7;
    if (days_to_next_friday == 0) days_to_next_friday = 7;
    const first_payday = advanceDateByDays(TODAY, days_to_next_friday);

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (id, entry_type, description, amount, frequency, anchor_date, source_account_id, is_active) VALUES (1, 'income', 'Paycheck', 2500.00, 'bi-weekly', ?, 1, 1)",
        [first_payday]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (id, entry_type, description, amount, frequency, day_of_month, source_account_id, linked_cc_account_id, is_active) VALUES (2, 'expense', 'Chase CC Payment', 400.00, 'monthly', 15, 1, 2, 1)",
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('Projection 6 months out uses statement averages, not repeated current balance', function()
{
    test('projection returns SUCCESS over 180 days', function()
    {
        const test_name = 'projection returns SUCCESS over 180 days';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const is_success = result['result'] == 'SUCCESS';

        if (is_success) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, JSON.stringify(result)); }

        expect(is_success).toBe(true);
    });

    test('at least 3 CC payment events exist across 6 months', function()
    {
        const test_name = 'at least 3 CC payment events exist across 6 months';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let cc_payment_count = 0;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Chase CC Payment') cc_payment_count++;
        }

        const has_enough = cc_payment_count >= 3;

        if (has_enough) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'cc_payment_count=' + cc_payment_count); }

        expect(cc_payment_count).toBeGreaterThanOrEqual(3);
    });

    test('no CC payment event uses current_balance value of 5200', function()
    {
        const test_name = 'no CC payment event uses current_balance value of 5200';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let found_current_balance = false;
        for (const entry of result['ledger'])
        {
            if (entry['description'] != 'Chase CC Payment') continue;
            if (Math.abs(entry['amount']) == 5200.00)
            {
                found_current_balance = true;
                break;
            }
        }

        if (!found_current_balance) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'found CC payment with amount=5200 (current_balance)'); }

        expect(found_current_balance).toBe(false);
    });

    test('first CC payment uses last_statement_balance of 1750 if within due date window', function()
    {
        const test_name = 'first CC payment uses last_statement_balance of 1750 if within due date window';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let first_cc_event = null;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Chase CC Payment')
            {
                first_cc_event = entry;
                break;
            }
        }

        if (!first_cc_event)
        {
            fail_count++;
            writeTestLog('FAIL', test_name, 'no CC payment event found');
            expect(first_cc_event).not.toBeNull();
            return;
        }

        const first_event_within_due = first_cc_event['date'] <= DUE_DATE;

        if (first_event_within_due)
        {
            const uses_statement = Math.abs(first_cc_event['amount']) == 1750.00;
            const is_actual = first_cc_event['amount_type'] == 'Actual';

            if (uses_statement && is_actual) { pass_count++; writeTestLog('PASS', test_name); }
            else { fail_count++; writeTestLog('FAIL', test_name, 'amount=' + first_cc_event['amount'] + ' amount_type=' + first_cc_event['amount_type'] + ' expected=-1750/Actual'); }

            expect(Math.abs(first_cc_event['amount'])).toBe(1750.00);
            expect(first_cc_event['amount_type']).toBe('Actual');
        }
        else
        {
            const expected_avg = (1600 + 1800 + 2000) / 3;
            const uses_average = Math.abs(first_cc_event['amount']) == expected_avg;

            if (uses_average) { pass_count++; writeTestLog('PASS', test_name); }
            else { fail_count++; writeTestLog('FAIL', test_name, 'first event past due date; amount=' + first_cc_event['amount'] + ' expected=-' + expected_avg); }

            expect(Math.abs(first_cc_event['amount'])).toBe(expected_avg);
        }
    });

    test('CC payments after the due date use statement history average of 1800', function()
    {
        const test_name = 'CC payments after the due date use statement history average of 1800';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const expected_avg = (1600 + 1800 + 2000) / 3;
        let future_cc_events = [];
        for (const entry of result['ledger'])
        {
            if (entry['description'] != 'Chase CC Payment') continue;
            if (entry['date'] > DUE_DATE)
            {
                future_cc_events.push(entry);
            }
        }

        let all_use_average = true;
        let mismatch_info = '';
        for (const evt of future_cc_events)
        {
            if (Math.abs(evt['amount']) != expected_avg)
            {
                all_use_average = false;
                mismatch_info = 'date=' + evt['date'] + ' amount=' + evt['amount'] + ' expected=-' + expected_avg;
                break;
            }
        }

        if (future_cc_events.length == 0)
        {
            fail_count++;
            writeTestLog('FAIL', test_name, 'no CC payment events found after due date');
            expect(future_cc_events.length).toBeGreaterThan(0);
            return;
        }

        if (all_use_average) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, mismatch_info); }

        expect(all_use_average).toBe(true);
    });

    test('CC payments after due date have amount_type of Projected', function()
    {
        const test_name = 'CC payments after due date have amount_type of Projected';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let future_cc_events = [];
        for (const entry of result['ledger'])
        {
            if (entry['description'] != 'Chase CC Payment') continue;
            if (entry['date'] > DUE_DATE)
            {
                future_cc_events.push(entry);
            }
        }

        let all_projected = true;
        let mismatch_info = '';
        for (const evt of future_cc_events)
        {
            if (evt['amount_type'] != 'Projected')
            {
                all_projected = false;
                mismatch_info = 'date=' + evt['date'] + ' amount_type=' + evt['amount_type'];
                break;
            }
        }

        if (future_cc_events.length == 0)
        {
            fail_count++;
            writeTestLog('FAIL', test_name, 'no CC payment events found after due date');
            expect(future_cc_events.length).toBeGreaterThan(0);
            return;
        }

        if (all_projected) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, mismatch_info); }

        expect(all_projected).toBe(true);
    });

    test('paycheck income events also appear in the ledger over 180 days', function()
    {
        const test_name = 'paycheck income events also appear in the ledger over 180 days';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let paycheck_count = 0;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Paycheck') paycheck_count++;
        }

        const has_paychecks = paycheck_count >= 6;

        if (has_paychecks) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'paycheck_count=' + paycheck_count + ' expected>=6'); }

        expect(paycheck_count).toBeGreaterThanOrEqual(6);
    });
});
