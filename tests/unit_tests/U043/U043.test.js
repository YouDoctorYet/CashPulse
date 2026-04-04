const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U043';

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
const TARGET_DATE = advanceDateByDays(TODAY, 60);

let db_initialized = false;

beforeAll(function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u043');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (1, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-u043-001', 'item-u043-001', 'Test Bank', 'Primary Checking', 'checking', '5555', 3000.00]
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('No manual entries results in empty projection ledger', function()
{
    test('projection returns SUCCESS with no manual entries', function()
    {
        const test_name = 'projection returns SUCCESS with no manual entries';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const is_success = result['result'] == 'SUCCESS';

        if (is_success) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, JSON.stringify(result)); }

        expect(is_success).toBe(true);
    });

    test('ledger is empty when no manual entries exist', function()
    {
        const test_name = 'ledger is empty when no manual entries exist';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const ledger_empty = result['ledger'] !== undefined && result['ledger'].length == 0;

        if (ledger_empty) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'ledger.length=' + (result['ledger'] ? result['ledger'].length : 'undefined')); }

        expect(result['ledger']).toBeDefined();
        expect(result['ledger'].length).toBe(0);
    });

    test('accounts array has exactly 1 entry for the seeded checking account', function()
    {
        const test_name = 'accounts array has exactly 1 entry for the seeded checking account';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const has_one_account = result['accounts'] !== undefined && result['accounts'].length == 1;

        if (has_one_account) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'accounts.length=' + (result['accounts'] ? result['accounts'].length : 'undefined')); }

        expect(result['accounts']).toBeDefined();
        expect(result['accounts'].length).toBe(1);
    });

    test('starting balance equals ending balance when no events are present', function()
    {
        const test_name = 'starting balance equals ending balance when no events are present';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const account_summary = result['accounts'][0];
        const balances_match = account_summary['starting_balance'] == account_summary['ending_balance'];

        if (balances_match) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'starting=' + account_summary['starting_balance'] + ' ending=' + account_summary['ending_balance']); }

        expect(account_summary['starting_balance']).toBe(account_summary['ending_balance']);
    });

    test('no warnings are generated when there are no events', function()
    {
        const test_name = 'no warnings are generated when there are no events';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const no_warnings = result['warnings'] !== undefined && result['warnings'].length == 0;

        if (no_warnings) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'warnings.length=' + (result['warnings'] ? result['warnings'].length : 'undefined')); }

        expect(result['warnings']).toBeDefined();
        expect(result['warnings'].length).toBe(0);
    });

    test('account flag is none when no events fire', function()
    {
        const test_name = 'account flag is none when no events fire';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const account_summary = result['accounts'][0];
        const flag_is_none = account_summary['flag'] == 'none';

        if (flag_is_none) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'flag=' + account_summary['flag']); }

        expect(account_summary['flag']).toBe('none');
    });
});
