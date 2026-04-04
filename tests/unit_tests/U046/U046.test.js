const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U046';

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

let db_initialized = false;

beforeAll(function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u046');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const db_file = path.join(temp_dir, 'cashpulse.db');
    if (fs.existsSync(db_file)) fs.unlinkSync(db_file);

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('Migration v7 creates statement_history table and new account columns', function()
{
    test('statement_history table exists after migration', function()
    {
        const test_name = 'statement_history table exists after migration';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const table_info_result = database_access.runDatabaseQuery(
            "PRAGMA table_info(statement_history)",
            []
        );

        const table_exists = table_info_result['result'] == 'SUCCESS' && table_info_result['data'].length > 0;

        if (table_exists) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'table_info returned ' + JSON.stringify(table_info_result)); }

        expect(table_exists).toBe(true);
    });

    test('statement_history has expected columns', function()
    {
        const test_name = 'statement_history has expected columns';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const table_info_result = database_access.runDatabaseQuery(
            "PRAGMA table_info(statement_history)",
            []
        );

        const expected_columns = ['id', 'account_id', 'statement_balance', 'statement_issue_date', 'minimum_payment', 'due_date', 'recorded_at'];
        const found_columns = [];
        for (const col of table_info_result['data'])
        {
            found_columns.push(col['name']);
        }

        let all_found = true;
        for (const expected_col of expected_columns)
        {
            let col_found = false;
            for (const found_col of found_columns)
            {
                if (found_col == expected_col) col_found = true;
            }
            if (!col_found) all_found = false;
        }

        if (all_found) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'found_columns=' + JSON.stringify(found_columns)); }

        expect(all_found).toBe(true);
    });

    test('accounts table has last_statement_balance column', function()
    {
        const test_name = 'accounts table has last_statement_balance column';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const table_info_result = database_access.runDatabaseQuery(
            "PRAGMA table_info(accounts)",
            []
        );

        let column_found = false;
        for (const col of table_info_result['data'])
        {
            if (col['name'] == 'last_statement_balance') column_found = true;
        }

        if (column_found) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'column not found in accounts table'); }

        expect(column_found).toBe(true);
    });

    test('accounts table has last_statement_issue_date column', function()
    {
        const test_name = 'accounts table has last_statement_issue_date column';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const table_info_result = database_access.runDatabaseQuery(
            "PRAGMA table_info(accounts)",
            []
        );

        let column_found = false;
        for (const col of table_info_result['data'])
        {
            if (col['name'] == 'last_statement_issue_date') column_found = true;
        }

        if (column_found) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'column not found in accounts table'); }

        expect(column_found).toBe(true);
    });

    test('accounts table has minimum_payment_amount column', function()
    {
        const test_name = 'accounts table has minimum_payment_amount column';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const table_info_result = database_access.runDatabaseQuery(
            "PRAGMA table_info(accounts)",
            []
        );

        let column_found = false;
        for (const col of table_info_result['data'])
        {
            if (col['name'] == 'minimum_payment_amount') column_found = true;
        }

        if (column_found) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'column not found in accounts table'); }

        expect(column_found).toBe(true);
    });

    test('accounts table has next_payment_due_date column', function()
    {
        const test_name = 'accounts table has next_payment_due_date column';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const table_info_result = database_access.runDatabaseQuery(
            "PRAGMA table_info(accounts)",
            []
        );

        let column_found = false;
        for (const col of table_info_result['data'])
        {
            if (col['name'] == 'next_payment_due_date') column_found = true;
        }

        if (column_found) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'column not found in accounts table'); }

        expect(column_found).toBe(true);
    });

    test('unique index on statement_history enforces INSERT OR REPLACE behavior', function()
    {
        const test_name = 'unique index on statement_history enforces INSERT OR REPLACE behavior';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        database_access.runDatabaseExecute(
            "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (1, ?, ?, ?, ?, ?, ?, ?)",
            ['acct-u046-001', 'item-u046-001', 'Test Bank', 'Test CC', 'credit card', '1111', 0]
        );

        database_access.runDatabaseExecute(
            "INSERT OR REPLACE INTO statement_history (account_id, statement_balance, statement_issue_date, minimum_payment, due_date) VALUES (1, 1500.00, '2026-03-01', 35.00, '2026-03-25')",
            []
        );

        database_access.runDatabaseExecute(
            "INSERT OR REPLACE INTO statement_history (account_id, statement_balance, statement_issue_date, minimum_payment, due_date) VALUES (1, 1700.00, '2026-03-01', 40.00, '2026-03-25')",
            []
        );

        const count_result = database_access.runDatabaseQuery(
            "SELECT COUNT(*) AS row_count FROM statement_history WHERE account_id = 1 AND statement_issue_date = '2026-03-01'",
            []
        );

        const row_count = count_result['data'][0]['row_count'];
        const is_one_row = row_count == 1;

        if (is_one_row) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'row_count=' + row_count); }

        expect(is_one_row).toBe(true);
    });

    test('INSERT OR REPLACE updates the statement_balance value', function()
    {
        const test_name = 'INSERT OR REPLACE updates the statement_balance value';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const balance_result = database_access.runDatabaseQuery(
            "SELECT statement_balance FROM statement_history WHERE account_id = 1 AND statement_issue_date = '2026-03-01'",
            []
        );

        const updated_balance = balance_result['data'][0]['statement_balance'];
        const is_updated = updated_balance == 1700.00;

        if (is_updated) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'statement_balance=' + updated_balance + ' expected=1700'); }

        expect(is_updated).toBe(true);
    });
});
