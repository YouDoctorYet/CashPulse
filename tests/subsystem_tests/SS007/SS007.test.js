const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'SS007';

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
const PAYCHECK_ANCHOR = advanceDateByDays(TODAY, 7);
const TARGET_DATE = advanceDateByDays(TODAY, 90);

let db_initialized = false;

beforeAll(function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_ss007');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (1, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-ss007-001', 'item-ss007-001', 'BankA', 'Checking', 'checking', '1001', 4000.00]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (2, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-ss007-002', 'item-ss007-002', 'BankB', 'Primary', 'checking', '2002', 1500.00]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (3, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-ss007-003', 'item-ss007-003', 'Chase', 'Sapphire', 'credit card', '3003', 0]
    );

    const chase_next_due = advanceDateByDays(TODAY, 90);
    database_access.runDatabaseExecute(
        "UPDATE accounts SET last_statement_balance = ?, next_payment_due_date = ? WHERE id = 3",
        [1200.00, chase_next_due]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, anchor_date, source_account_id, linked_cc_account_id, is_active) VALUES ('income', 'Paycheck', 2500.00, 'bi-weekly', ?, 1, NULL, 1)",
        [PAYCHECK_ANCHOR]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, linked_cc_account_id, is_active) VALUES ('income', 'Side Income', 800.00, 'monthly', 1, 2, NULL, 1)",
        []
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, linked_cc_account_id, is_active) VALUES ('expense', 'Rent', 1800.00, 'monthly', 5, 1, NULL, 1)",
        []
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, linked_cc_account_id, is_active) VALUES ('expense', 'Netflix', 15.99, 'monthly', 12, 1, NULL, 1)",
        []
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, linked_cc_account_id, is_active) VALUES ('expense', 'Chase CC Payment', 500.00, 'monthly', 20, 1, 3, 1)",
        []
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, linked_cc_account_id, is_active) VALUES ('expense', 'Utilities', 120.00, 'monthly', 25, 2, NULL, 1)",
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('Full projection integration test with two checking accounts and varied entry types', function()
{
    test('projection returns SUCCESS', function()
    {
        const test_name = 'projection returns SUCCESS';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const is_success = result['result'] == 'SUCCESS';

        if (is_success) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, JSON.stringify(result)); }

        expect(is_success).toBe(true);
    });

    test('accounts array has exactly 2 entries and does not include the credit card account', function()
    {
        const test_name = 'accounts array has exactly 2 entries and does not include the credit card account';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const has_two_accounts = result['accounts'] !== undefined && result['accounts'].length == 2;

        let cc_found = false;
        if (result['accounts'])
        {
            for (const acct of result['accounts'])
            {
                if (acct['account_id'] == 3) cc_found = true;
            }
        }

        if (has_two_accounts && !cc_found) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'accounts.length=' + (result['accounts'] ? result['accounts'].length : 'undefined') + ' cc_found=' + cc_found); }

        expect(result['accounts'].length).toBe(2);
        expect(cc_found).toBe(false);
    });

    test('both accounts have display_name populated', function()
    {
        const test_name = 'both accounts have display_name populated';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let all_have_names = true;
        for (const acct of result['accounts'])
        {
            if (!acct['display_name'] || acct['display_name'].length == 0) all_have_names = false;
        }

        if (all_have_names) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'accounts=' + JSON.stringify(result['accounts'].map(function(a) { return a['display_name']; }))); }

        expect(all_have_names).toBe(true);
    });

    test('ledger contains both income and expense entry types', function()
    {
        const test_name = 'ledger contains both income and expense entry types';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let has_income = false;
        let has_expense = false;

        for (const entry of result['ledger'])
        {
            if (entry['entry_type'] == 'income') has_income = true;
            if (entry['entry_type'] == 'expense') has_expense = true;
        }

        if (has_income && has_expense) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'has_income=' + has_income + ' has_expense=' + has_expense); }

        expect(has_income).toBe(true);
        expect(has_expense).toBe(true);
    });

    test('ledger entries are in chronological order', function()
    {
        const test_name = 'ledger entries are in chronological order';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let chronological = true;
        for (let i = 1; i < result['ledger'].length; i++)
        {
            if (result['ledger'][i]['date'] < result['ledger'][i - 1]['date'])
            {
                chronological = false;
                break;
            }
        }

        if (chronological) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'ordering violated at index with dates around non-chronological entry'); }

        expect(chronological).toBe(true);
    });

    test('ledger entries targeting account 1 all reference account_id 1', function()
    {
        const test_name = 'ledger entries targeting account 1 all reference account_id 1';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const acct1_descriptions = ['Paycheck', 'Rent', 'Netflix', 'Chase CC Payment'];
        let all_correct = true;

        for (const entry of result['ledger'])
        {
            let is_acct1_entry = false;
            for (const desc of acct1_descriptions)
            {
                if (entry['description'] == desc) is_acct1_entry = true;
            }
            if (is_acct1_entry && entry['account_id'] != 1) all_correct = false;
        }

        if (all_correct) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'found mismatched account_id for account 1 entries'); }

        expect(all_correct).toBe(true);
    });

    test('ledger entries targeting account 2 all reference account_id 2', function()
    {
        const test_name = 'ledger entries targeting account 2 all reference account_id 2';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const acct2_descriptions = ['Side Income', 'Utilities'];
        let all_correct = true;

        for (const entry of result['ledger'])
        {
            let is_acct2_entry = false;
            for (const desc of acct2_descriptions)
            {
                if (entry['description'] == desc) is_acct2_entry = true;
            }
            if (is_acct2_entry && entry['account_id'] != 2) all_correct = false;
        }

        if (all_correct) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'found mismatched account_id for account 2 entries'); }

        expect(all_correct).toBe(true);
    });

    test('Chase CC payment uses actual statement balance of 1200 with amount_type Actual', function()
    {
        const test_name = 'Chase CC payment uses actual statement balance of 1200 with amount_type Actual';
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

        const amount_is_1200 = chase_event !== null && Math.abs(chase_event['amount']) == 1200.00;
        const type_is_actual = chase_event !== null && chase_event['amount_type'] == 'Actual';

        if (amount_is_1200 && type_is_actual) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'chase_event=' + JSON.stringify(chase_event)); }

        expect(chase_event).not.toBeNull();
        expect(Math.abs(chase_event['amount'])).toBe(1200.00);
        expect(chase_event['amount_type']).toBe('Actual');
    });

    test('all ledger entries have all required fields', function()
    {
        const test_name = 'all ledger entries have all required fields';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const required_fields = ['date', 'description', 'amount', 'account_id', 'account_display_name', 'running_balance', 'amount_type', 'entry_type', 'source'];
        let all_valid = true;
        let missing_info = '';

        for (const entry of result['ledger'])
        {
            for (const field_name of required_fields)
            {
                if (entry[field_name] === undefined || entry[field_name] === null)
                {
                    all_valid = false;
                    missing_info = 'missing field ' + field_name + ' on entry: ' + entry['description'];
                    break;
                }
            }
            if (!all_valid) break;
        }

        if (all_valid) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, missing_info); }

        expect(all_valid).toBe(true);
    });

    test('projection_threshold is a number', function()
    {
        const test_name = 'projection_threshold is a number';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const is_number = typeof result['projection_threshold'] == 'number';

        if (is_number) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'projection_threshold=' + result['projection_threshold'] + ' type=' + typeof result['projection_threshold']); }

        expect(typeof result['projection_threshold']).toBe('number');
    });
});
