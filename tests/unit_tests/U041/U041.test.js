const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U041';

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
const TARGET_DATE = advanceDateByDays(TODAY, 60);

let inactive_entry_id = null;

beforeAll(function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u041');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    if (init_result['result'] != 'SUCCESS') return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (1, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-u041-001', 'item-u041-001', 'Test Bank', 'Checking', 'checking', '4444', 2000.00]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, anchor_date, source_account_id, is_active) VALUES ('income', 'Paycheck', 1500.00, 'bi-weekly', ?, 1, 1)",
        [PAYCHECK_ANCHOR]
    );

    const insert_result = database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active) VALUES ('expense', 'Rent', 800.00, 'monthly', 15, 1, 0)",
        []
    );

    const id_row = database_access.runDatabaseQuery(
        "SELECT id FROM manual_entries WHERE description = 'Rent' AND is_active = 0 LIMIT 1",
        []
    );
    if (id_row['result'] == 'SUCCESS' && id_row['data'].length > 0)
    {
        inactive_entry_id = id_row['data'][0]['id'];
    }
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('Deactivated manual entry excluded from projection', function()
{
    test('projection returns SUCCESS', function()
    {
        const test_name = 'projection returns SUCCESS';

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const is_success = result['result'] == 'SUCCESS';
        if (is_success) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, JSON.stringify(result)); }
        expect(is_success).toBe(true);
    });

    test('ledger contains income events from active paycheck entry', function()
    {
        const test_name = 'ledger contains income events from active paycheck entry';

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let income_count = 0;
        for (const evt of result['ledger'])
        {
            if (evt['entry_type'] == 'income') income_count++;
        }

        const has_income = income_count > 0;
        if (has_income) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'income_count=' + income_count); }
        expect(has_income).toBe(true);
    });

    test('ledger contains no expense events from the inactive rent entry', function()
    {
        const test_name = 'ledger contains no expense events from the inactive rent entry';

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let rent_count = 0;
        for (const evt of result['ledger'])
        {
            if (evt['description'] == 'Rent') rent_count++;
        }

        const no_rent = rent_count == 0;
        if (no_rent) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'rent_count=' + rent_count); }
        expect(no_rent).toBe(true);
    });

    test('ending balance only reflects income additions with no expense deductions', function()
    {
        const test_name = 'ending balance only reflects income additions with no expense deductions';

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const ending_balance = result['accounts'][0]['ending_balance'];
        const starting_balance = result['accounts'][0]['starting_balance'];

        const balance_only_increased = ending_balance >= starting_balance;
        if (balance_only_increased) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'starting_balance=' + starting_balance + ' ending_balance=' + ending_balance); }
        expect(balance_only_increased).toBe(true);
    });

    test('activating the inactive entry causes rent events to appear in projection', function()
    {
        const test_name = 'activating the inactive entry causes rent events to appear in projection';

        if (!inactive_entry_id)
        {
            fail_count++;
            writeTestLog('FAIL', test_name, 'inactive_entry_id not set during beforeAll');
            expect(inactive_entry_id).not.toBeNull();
            return;
        }

        database_access.runDatabaseExecute(
            "UPDATE manual_entries SET is_active = 1 WHERE id = ?",
            [inactive_entry_id]
        );

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let rent_count_after = 0;
        for (const evt of result['ledger'])
        {
            if (evt['description'] == 'Rent') rent_count_after++;
        }

        const has_rent_now = rent_count_after > 0;
        if (has_rent_now) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'rent_count_after=' + rent_count_after); }
        expect(has_rent_now).toBe(true);

        database_access.runDatabaseExecute(
            "UPDATE manual_entries SET is_active = 0 WHERE id = ?",
            [inactive_entry_id]
        );
    });
});
