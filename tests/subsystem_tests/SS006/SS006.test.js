const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'SS006';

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
const recurring_detector = require('../../../electron-app/src/main/modules/recurring_detector/recurring_detector.js');

let db_initialized = false;

beforeAll(async function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_ss006');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (plaid_account_id, institution_name, account_name, account_type, account_mask) VALUES (?, ?, ?, ?, ?)",
        ['acct-ss006-001', 'Flow Bank', 'Checking', 'checking', '8888']
    );
    database_access.runDatabaseExecute(
        "INSERT INTO accounts (plaid_account_id, institution_name, account_name, account_type, account_mask) VALUES (?, ?, ?, ?, ?)",
        ['acct-ss006-002', 'Flow Bank', 'Visa Card', 'credit', '9999']
    );
});

afterAll(function()
{
    flushTestLogs();
    database_access.closeDatabaseConnection();
});

describe('Manual entry full flow - create entries of each type, verify list and queries', function()
{
    test('create income entry via direct SQL', function()
    {
        const test_name = 'create income entry via direct SQL';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const insert_result = database_access.runDatabaseExecute(
            "INSERT INTO manual_entries (entry_type, description, amount, frequency, anchor_date, source_account_id, is_active, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, datetime('now'))",
            ['income', 'Bi-weekly Paycheck', 2500.00, 'bi-weekly', '2026-03-27', 1]
        );

        expect(insert_result['result']).toBe('SUCCESS');
        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('create monthly expense entry', function()
    {
        const test_name = 'create monthly expense entry';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const insert_result = database_access.runDatabaseExecute(
            "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, datetime('now'))",
            ['expense', 'Monthly Rent', 1500.00, 'monthly', 1, 1]
        );

        expect(insert_result['result']).toBe('SUCCESS');
        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('create one-time expense entry', function()
    {
        const test_name = 'create one-time expense entry';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const insert_result = database_access.runDatabaseExecute(
            "INSERT INTO manual_entries (entry_type, description, amount, frequency, anchor_date, source_account_id, is_active, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, datetime('now'))",
            ['expense', 'Tax Payment', 800.00, 'one-time', '2026-04-15', 1]
        );

        expect(insert_result['result']).toBe('SUCCESS');
        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('create CC payment expense linked to credit card', function()
    {
        const test_name = 'create CC payment expense linked to credit card';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const insert_result = database_access.runDatabaseExecute(
            "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, linked_cc_account_id, is_active, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, datetime('now'))",
            ['expense', 'Visa CC Payment', 600.00, 'monthly', 20, 1, 2]
        );

        expect(insert_result['result']).toBe('SUCCESS');
        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('getAll query returns all 4 entries with account joins', function()
    {
        const test_name = 'getAll query returns all 4 entries with account joins';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const query_sql = `
            SELECT me.id, me.entry_type, me.description, me.amount, me.frequency,
                   me.day_of_month, me.day_of_week, me.anchor_date, me.start_date, me.end_date,
                   me.source_account_id, me.linked_cc_account_id, me.is_active,
                   me.created_at, me.updated_at,
                   sa.account_name AS source_account_name,
                   sa.institution_name AS source_institution_name,
                   sa.custom_display_name AS source_custom_name,
                   cc.account_name AS cc_account_name,
                   cc.institution_name AS cc_institution_name,
                   cc.custom_display_name AS cc_custom_name
              FROM manual_entries me
         LEFT JOIN accounts sa ON sa.id = me.source_account_id
         LEFT JOIN accounts cc ON cc.id = me.linked_cc_account_id
          ORDER BY me.entry_type ASC, me.description ASC
        `;

        const query_result = database_access.runDatabaseQuery(query_sql, []);

        expect(query_result['result']).toBe('SUCCESS');
        expect(query_result['data'].length).toBe(4);

        let found_income = false;
        let found_monthly_expense = false;
        let found_onetime = false;
        let found_cc_payment = false;

        for (const row_item of query_result['data'])
        {
            if (row_item['description'] == 'Bi-weekly Paycheck')
            {
                found_income = true;
                expect(row_item['entry_type']).toBe('income');
                expect(row_item['frequency']).toBe('bi-weekly');
                expect(row_item['amount']).toBe(2500.00);
                expect(row_item['source_account_name']).toBe('Checking');
            }
            if (row_item['description'] == 'Monthly Rent')
            {
                found_monthly_expense = true;
                expect(row_item['entry_type']).toBe('expense');
                expect(row_item['frequency']).toBe('monthly');
                expect(row_item['day_of_month']).toBe(1);
            }
            if (row_item['description'] == 'Tax Payment')
            {
                found_onetime = true;
                expect(row_item['frequency']).toBe('one-time');
                expect(row_item['anchor_date']).toBe('2026-04-15');
            }
            if (row_item['description'] == 'Visa CC Payment')
            {
                found_cc_payment = true;
                expect(row_item['linked_cc_account_id']).toBe(2);
                expect(row_item['cc_account_name']).toBe('Visa Card');
                expect(row_item['source_account_name']).toBe('Checking');
            }
        }

        expect(found_income).toBe(true);
        expect(found_monthly_expense).toBe(true);
        expect(found_onetime).toBe(true);
        expect(found_cc_payment).toBe(true);

        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('toggle active deactivates entry', function()
    {
        const test_name = 'toggle active deactivates entry';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const entry_result = database_access.runDatabaseQuery(
            "SELECT id FROM manual_entries WHERE description = ?",
            ['Tax Payment']
        );
        const entry_id = entry_result['data'][0]['id'];

        const toggle_result = database_access.runDatabaseExecute(
            "UPDATE manual_entries SET is_active = CASE WHEN is_active = 1 THEN 0 ELSE 1 END, updated_at = datetime('now') WHERE id = ?",
            [entry_id]
        );

        expect(toggle_result['result']).toBe('SUCCESS');

        const verify_result = database_access.runDatabaseQuery(
            "SELECT is_active FROM manual_entries WHERE id = ?",
            [entry_id]
        );
        expect(verify_result['data'][0]['is_active']).toBe(0);

        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('active-only query returns 3 entries after deactivation', function()
    {
        const test_name = 'active-only query returns 3 entries after deactivation';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const active_result = database_access.runDatabaseQuery(
            "SELECT * FROM manual_entries WHERE is_active = 1",
            []
        );

        expect(active_result['result']).toBe('SUCCESS');
        expect(active_result['data'].length).toBe(3);

        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('update entry changes amount and description', function()
    {
        const test_name = 'update entry changes amount and description';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const entry_result = database_access.runDatabaseQuery(
            "SELECT id FROM manual_entries WHERE description = ?",
            ['Monthly Rent']
        );
        const entry_id = entry_result['data'][0]['id'];

        const update_result = database_access.runDatabaseExecute(
            "UPDATE manual_entries SET amount = ?, description = ?, updated_at = datetime('now') WHERE id = ?",
            [1600.00, 'Rent Increased', entry_id]
        );

        expect(update_result['result']).toBe('SUCCESS');

        const verify_result = database_access.runDatabaseQuery(
            "SELECT * FROM manual_entries WHERE id = ?",
            [entry_id]
        );
        expect(verify_result['data'][0]['amount']).toBe(1600.00);
        expect(verify_result['data'][0]['description']).toBe('Rent Increased');

        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('delete entry removes it permanently', function()
    {
        const test_name = 'delete entry removes it permanently';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const entry_result = database_access.runDatabaseQuery(
            "SELECT id FROM manual_entries WHERE description = ?",
            ['Tax Payment']
        );
        const entry_id = entry_result['data'][0]['id'];

        const delete_result = database_access.runDatabaseExecute(
            "DELETE FROM manual_entries WHERE id = ?",
            [entry_id]
        );

        expect(delete_result['result']).toBe('SUCCESS');
        expect(delete_result['changes']).toBe(1);

        const remaining_result = database_access.runDatabaseQuery(
            "SELECT * FROM manual_entries",
            []
        );
        expect(remaining_result['data'].length).toBe(3);

        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('foreign key constraint - source_account_id references valid account', function()
    {
        const test_name = 'foreign key constraint - source_account_id references valid account';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const bad_insert = database_access.runDatabaseExecute(
            "INSERT INTO manual_entries (entry_type, description, amount, frequency, source_account_id, is_active, updated_at) VALUES (?, ?, ?, ?, ?, 1, datetime('now'))",
            ['expense', 'Bad FK Entry', 100.00, 'monthly', 999]
        );

        expect(bad_insert['result']).toBe('ERROR');

        pass_count++;
        writeTestLog('PASS', test_name);
    });
});
