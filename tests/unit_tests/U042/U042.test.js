const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U042';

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
const TARGET_DATE = advanceDateByDays(TODAY, 45);

let db_initialized = false;

beforeAll(function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u042');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (1, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-u042-001', 'item-u042-001', 'Test Bank', 'Main Checking', 'checking', '1111', 5000.00]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (2, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-u042-002', 'item-u042-002', 'Chase', 'Sapphire', 'credit card', '2222', 0]
    );

    const chase_next_due = advanceDateByDays(TODAY, 45);
    database_access.runDatabaseExecute(
        "UPDATE accounts SET last_statement_balance = ?, next_payment_due_date = ? WHERE id = 2",
        [800.00, chase_next_due]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (3, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-u042-003', 'item-u042-003', 'Amex', 'Gold', 'credit card', '3333', 0]
    );

    const stmt_dates = ['2026-01-20', '2026-02-20', '2026-03-20'];
    const stmt_amounts = [300, 350, 320];
    for (let i = 0; i < stmt_dates.length; i++)
    {
        database_access.runDatabaseExecute(
            "INSERT INTO statement_history (account_id, statement_balance, statement_issue_date, due_date) VALUES (3, ?, ?, ?)",
            [stmt_amounts[i], stmt_dates[i], advanceDateByDays(stmt_dates[i], 25)]
        );
    }

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, linked_cc_account_id, is_active) VALUES ('expense', 'Chase CC Payment', 500.00, 'monthly', 15, 1, 2, 1)",
        []
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, linked_cc_account_id, is_active) VALUES ('expense', 'Amex CC Payment', 500.00, 'monthly', 20, 1, 3, 1)",
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('Mixed actual and projected CC payments in the same projection', function()
{
    test('Chase CC payment uses amount_type Actual and amount equal to last_statement_balance', function()
    {
        const test_name = 'Chase CC payment uses amount_type Actual and amount equal to last_statement_balance';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let chase_event = null;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Chase CC Payment')
            {
                chase_event = entry;
                break;
            }
        }

        const found_and_actual = chase_event !== null && chase_event['amount_type'] == 'Actual';
        const correct_amount = chase_event !== null && Math.abs(chase_event['amount']) == 800.00;

        if (found_and_actual && correct_amount) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'chase_event=' + JSON.stringify(chase_event)); }

        expect(chase_event).not.toBeNull();
        expect(chase_event['amount_type']).toBe('Actual');
        expect(Math.abs(chase_event['amount'])).toBe(800.00);
    });

    test('Amex CC payment uses amount_type Projected because no statement balance but has statement history', function()
    {
        const test_name = 'Amex CC payment uses amount_type Projected because no statement balance but has statement history';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let amex_event = null;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Amex CC Payment')
            {
                amex_event = entry;
                break;
            }
        }

        const is_projected = amex_event !== null && amex_event['amount_type'] == 'Projected';

        if (is_projected) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'amex_event=' + JSON.stringify(amex_event)); }

        expect(amex_event).not.toBeNull();
        expect(amex_event['amount_type']).toBe('Projected');
    });

    test('Amex CC projected amount equals average of 300, 350, 320 which is 323.33', function()
    {
        const test_name = 'Amex CC projected amount equals average of 300, 350, 320 which is 323.33';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let amex_event = null;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Amex CC Payment')
            {
                amex_event = entry;
                break;
            }
        }

        const expected_avg = Math.round(((300 + 350 + 320) / 3) * 100) / 100;
        const actual_amount = amex_event !== null ? Math.abs(amex_event['amount']) : null;
        const amount_matches = actual_amount !== null && Math.abs(actual_amount - expected_avg) < 0.01;

        if (amount_matches) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'expected=' + expected_avg + ' actual=' + actual_amount); }

        expect(amex_event).not.toBeNull();
        expect(Math.abs(amex_event['amount'])).toBeCloseTo(323.33, 2);
    });

    test('both Actual and Projected payment types coexist in the same ledger', function()
    {
        const test_name = 'both Actual and Projected payment types coexist in the same ledger';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let has_actual = false;
        let has_projected = false;
        for (const entry of result['ledger'])
        {
            if (entry['amount_type'] == 'Actual') has_actual = true;
            if (entry['amount_type'] == 'Projected') has_projected = true;
        }

        const both_present = has_actual && has_projected;

        if (both_present) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'has_actual=' + has_actual + ' has_projected=' + has_projected); }

        expect(has_actual).toBe(true);
        expect(has_projected).toBe(true);
    });

    test('ledger source for Chase CC payment is manual_linked_cc', function()
    {
        const test_name = 'ledger source for Chase CC payment is manual_linked_cc';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let chase_source = null;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Chase CC Payment')
            {
                chase_source = entry['source'];
                break;
            }
        }

        const correct_source = chase_source == 'manual_linked_cc';

        if (correct_source) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'chase_source=' + chase_source); }

        expect(chase_source).toBe('manual_linked_cc');
    });

    test('ledger source for Amex CC payment is manual_linked_cc', function()
    {
        const test_name = 'ledger source for Amex CC payment is manual_linked_cc';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let amex_source = null;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Amex CC Payment')
            {
                amex_source = entry['source'];
                break;
            }
        }

        const correct_source = amex_source == 'manual_linked_cc';

        if (correct_source) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'amex_source=' + amex_source); }

        expect(amex_source).toBe('manual_linked_cc');
    });
});
