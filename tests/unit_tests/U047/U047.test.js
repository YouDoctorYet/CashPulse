const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U047';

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
const DUE_DATE = advanceDateByDays(TODAY, 30);
const EVENT_DATE_BEFORE_DUE = advanceDateByDays(TODAY, 15);

let db_initialized = false;

beforeAll(function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u047');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const db_file = path.join(temp_dir, 'cashpulse.db');
    if (fs.existsSync(db_file)) fs.unlinkSync(db_file);

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (1, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-u047-001', 'item-u047-001', 'Test Bank', 'Main Checking', 'checking', '5555', 5000.00]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance, last_statement_balance, next_payment_due_date) VALUES (2, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-u047-002', 'item-u047-002', 'Chase', 'Sapphire', 'credit card', '8888', 2200.00, 1850.00, DUE_DATE]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (id, entry_type, description, amount, frequency, day_of_month, source_account_id, linked_cc_account_id, is_active) VALUES (1, 'expense', 'Chase CC Payment', 400.00, 'monthly', 15, 1, 2, 1)",
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('CC payment for current month uses last_statement_balance', function()
{
    test('determineCcPaymentAmount returns last_statement_balance when event_date is before due date', function()
    {
        const test_name = 'determineCcPaymentAmount returns last_statement_balance when event_date is before due date';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const mock_entry = {};
        mock_entry['id'] = 1;
        mock_entry['amount'] = 400.00;
        mock_entry['linked_cc_account_id'] = 2;

        const cc_result = projection_engine.determineCcPaymentAmount(mock_entry, database_access, EVENT_DATE_BEFORE_DUE);

        const correct_amount = cc_result['amount'] == 1850.00;

        if (correct_amount) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'amount=' + cc_result['amount'] + ' expected=1850'); }

        expect(cc_result['amount']).toBe(1850.00);
    });

    test('amount_type is Actual when using last_statement_balance', function()
    {
        const test_name = 'amount_type is Actual when using last_statement_balance';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const mock_entry = {};
        mock_entry['id'] = 1;
        mock_entry['amount'] = 400.00;
        mock_entry['linked_cc_account_id'] = 2;

        const cc_result = projection_engine.determineCcPaymentAmount(mock_entry, database_access, EVENT_DATE_BEFORE_DUE);

        const is_actual = cc_result['amount_type'] == 'Actual';

        if (is_actual) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'amount_type=' + cc_result['amount_type']); }

        expect(cc_result['amount_type']).toBe('Actual');
    });

    test('determineCcPaymentAmount returns statement balance when event_date equals due date', function()
    {
        const test_name = 'determineCcPaymentAmount returns statement balance when event_date equals due date';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const mock_entry = {};
        mock_entry['id'] = 1;
        mock_entry['amount'] = 400.00;
        mock_entry['linked_cc_account_id'] = 2;

        const cc_result = projection_engine.determineCcPaymentAmount(mock_entry, database_access, DUE_DATE);

        const correct_amount = cc_result['amount'] == 1850.00;

        if (correct_amount) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'amount=' + cc_result['amount'] + ' expected=1850'); }

        expect(cc_result['amount']).toBe(1850.00);
    });

    test('amount does not use current_balance of 2200', function()
    {
        const test_name = 'amount does not use current_balance of 2200';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const mock_entry = {};
        mock_entry['id'] = 1;
        mock_entry['amount'] = 400.00;
        mock_entry['linked_cc_account_id'] = 2;

        const cc_result = projection_engine.determineCcPaymentAmount(mock_entry, database_access, EVENT_DATE_BEFORE_DUE);

        const not_current_balance = cc_result['amount'] != 2200.00;

        if (not_current_balance) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'amount incorrectly equals current_balance of 2200'); }

        expect(cc_result['amount']).not.toBe(2200.00);
    });
});
