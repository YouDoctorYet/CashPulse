const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U048';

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
const DUE_DATE = advanceDateByDays(TODAY, 10);
const EVENT_DATE_FUTURE = advanceDateByDays(TODAY, 60);

let db_initialized = false;

beforeAll(function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u048');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const db_file = path.join(temp_dir, 'cashpulse.db');
    if (fs.existsSync(db_file)) fs.unlinkSync(db_file);

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (1, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-u048-001', 'item-u048-001', 'Test Bank', 'Checking', 'checking', '4444', 6000.00]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance, last_statement_balance, next_payment_due_date) VALUES (2, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-u048-002', 'item-u048-002', 'Amex', 'Gold Card', 'credit card', '9999', 1900.00, 1600.00, DUE_DATE]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO statement_history (account_id, statement_balance, statement_issue_date, minimum_payment, due_date) VALUES (2, 1500.00, '2026-01-01', 30.00, '2026-01-25')",
        []
    );
    database_access.runDatabaseExecute(
        "INSERT INTO statement_history (account_id, statement_balance, statement_issue_date, minimum_payment, due_date) VALUES (2, 1800.00, '2026-02-01', 36.00, '2026-02-25')",
        []
    );
    database_access.runDatabaseExecute(
        "INSERT INTO statement_history (account_id, statement_balance, statement_issue_date, minimum_payment, due_date) VALUES (2, 2100.00, '2026-03-01', 42.00, '2026-03-25')",
        []
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (id, entry_type, description, amount, frequency, day_of_month, source_account_id, linked_cc_account_id, is_active) VALUES (1, 'expense', 'Amex Payment', 500.00, 'monthly', 15, 1, 2, 1)",
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('CC payment for future month uses average of last 3 statement balances', function()
{
    test('determineCcPaymentAmount returns average of 3 statement balances for future event', function()
    {
        const test_name = 'determineCcPaymentAmount returns average of 3 statement balances for future event';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const mock_entry = {};
        mock_entry['id'] = 1;
        mock_entry['amount'] = 500.00;
        mock_entry['linked_cc_account_id'] = 2;

        const cc_result = projection_engine.determineCcPaymentAmount(mock_entry, database_access, EVENT_DATE_FUTURE);

        const expected_average = (1500 + 1800 + 2100) / 3;
        const correct_amount = cc_result['amount'] == expected_average;

        if (correct_amount) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'amount=' + cc_result['amount'] + ' expected=' + expected_average); }

        expect(cc_result['amount']).toBe(expected_average);
    });

    test('amount_type is Projected when using statement history average', function()
    {
        const test_name = 'amount_type is Projected when using statement history average';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const mock_entry = {};
        mock_entry['id'] = 1;
        mock_entry['amount'] = 500.00;
        mock_entry['linked_cc_account_id'] = 2;

        const cc_result = projection_engine.determineCcPaymentAmount(mock_entry, database_access, EVENT_DATE_FUTURE);

        const is_projected = cc_result['amount_type'] == 'Projected';

        if (is_projected) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'amount_type=' + cc_result['amount_type']); }

        expect(cc_result['amount_type']).toBe('Projected');
    });

    test('average is exactly 1800 from balances of 1500, 1800, 2100', function()
    {
        const test_name = 'average is exactly 1800 from balances of 1500, 1800, 2100';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const mock_entry = {};
        mock_entry['id'] = 1;
        mock_entry['amount'] = 500.00;
        mock_entry['linked_cc_account_id'] = 2;

        const cc_result = projection_engine.determineCcPaymentAmount(mock_entry, database_access, EVENT_DATE_FUTURE);

        const is_1800 = cc_result['amount'] == 1800.00;

        if (is_1800) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'amount=' + cc_result['amount'] + ' expected=1800'); }

        expect(cc_result['amount']).toBe(1800.00);
    });

    test('amount does not use current_balance of 1900', function()
    {
        const test_name = 'amount does not use current_balance of 1900';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const mock_entry = {};
        mock_entry['id'] = 1;
        mock_entry['amount'] = 500.00;
        mock_entry['linked_cc_account_id'] = 2;

        const cc_result = projection_engine.determineCcPaymentAmount(mock_entry, database_access, EVENT_DATE_FUTURE);

        const not_current = cc_result['amount'] != 1900.00;

        if (not_current) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'amount incorrectly equals current_balance of 1900'); }

        expect(cc_result['amount']).not.toBe(1900.00);
    });
});
