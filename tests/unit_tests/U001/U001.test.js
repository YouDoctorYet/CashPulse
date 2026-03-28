const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U001';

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
    if (!fs.existsSync(LOGS_DIR))
    {
        fs.mkdirSync(LOGS_DIR, { recursive: true });
    }

    const date_string = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const log_file_path = path.join(LOGS_DIR, 'test_' + TEST_ID + '_' + date_string + '.log');

    const summary_line = '[' + new Date().toISOString() + '] [TEST] [' + TEST_ID + '] [SUMMARY] ' + pass_count + ' passed, ' + fail_count + ' failed, 0 skipped';
    test_log_lines.push(summary_line);

    fs.writeFileSync(log_file_path, test_log_lines.join('\n') + '\n');
}

const mock_credential_store = {};
const mock_stored_values = {};

mock_credential_store['initializeCredentialStore'] = function(app_data_path)
{
    return { result: 'SUCCESS' };
};

mock_credential_store['storeCredential'] = function(credential_key, credential_value)
{
    mock_stored_values[credential_key] = credential_value;
    return { result: 'SUCCESS' };
};

mock_credential_store['retrieveCredential'] = function(credential_key)
{
    if (!mock_stored_values[credential_key])
    {
        return { result: 'ERROR', message: 'credential not found' };
    }
    return { result: 'SUCCESS', value: mock_stored_values[credential_key] };
};

mock_credential_store['checkCredentialExists'] = function(credential_key)
{
    const exists_flag = mock_stored_values[credential_key] !== undefined;
    return { result: 'SUCCESS', exists: exists_flag };
};

mock_credential_store['deleteCredential'] = function(credential_key)
{
    delete mock_stored_values[credential_key];
    return { result: 'SUCCESS' };
};

const database_access = require('../../../electron-app/src/main/modules/database_access/database_access.js');

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('database_access module', function()
{
    test('initializes database successfully with mock credential store', async function()
    {
        const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u001');
        if (!fs.existsSync(temp_dir))
        {
            fs.mkdirSync(temp_dir, { recursive: true });
        }

        const init_result = await database_access.initializeDatabase(temp_dir, mock_credential_store);

        if (init_result['result'] == 'SUCCESS')
        {
            pass_count++;
            writeTestLog('PASS', 'initializes database successfully with mock credential store');
        }

        if (init_result['result'] != 'SUCCESS')
        {
            fail_count++;
            writeTestLog('FAIL', 'initializes database successfully with mock credential store', 'Got: ' + init_result['message']);
        }

        expect(init_result['result']).toBe('SUCCESS');
    });

    test('stores encryption key in credential store on first init', function()
    {
        const has_key = mock_stored_values['database_encryption_key'] !== undefined;

        if (has_key)
        {
            pass_count++;
            writeTestLog('PASS', 'stores encryption key in credential store on first init');
        }

        if (!has_key)
        {
            fail_count++;
            writeTestLog('FAIL', 'stores encryption key in credential store on first init');
        }

        expect(has_key).toBe(true);
    });

    test('encryption key is 64 hex characters (256-bit)', function()
    {
        const stored_key = mock_stored_values['database_encryption_key'];
        const is_valid = stored_key && stored_key.length == 64 && /^[0-9a-f]+$/.test(stored_key);

        if (is_valid)
        {
            pass_count++;
            writeTestLog('PASS', 'encryption key is 64 hex characters (256-bit)');
        }

        if (!is_valid)
        {
            fail_count++;
            writeTestLog('FAIL', 'encryption key is 64 hex characters (256-bit)', 'Key length: ' + (stored_key ? stored_key.length : 'null'));
        }

        expect(is_valid).toBe(true);
    });

    test('migrations table is created and migration 1 is recorded', async function()
    {
        const query_result = await database_access.runDatabaseQuery('SELECT version, description FROM migrations', []);

        const has_migration = query_result['result'] == 'SUCCESS' && query_result['data'].length > 0;

        if (has_migration)
        {
            pass_count++;
            writeTestLog('PASS', 'migrations table is created and migration 1 is recorded');
        }

        if (!has_migration)
        {
            fail_count++;
            writeTestLog('FAIL', 'migrations table is created and migration 1 is recorded', JSON.stringify(query_result));
        }

        expect(query_result['result']).toBe('SUCCESS');
        expect(query_result['data'].length).toBeGreaterThan(0);
        expect(query_result['data'][0]['version']).toBe(1);
    });

    test('settings table has default auto_lock_timeout', async function()
    {
        const query_result = await database_access.runDatabaseQuery(
            "SELECT setting_value FROM settings WHERE setting_key = ?",
            ['auto_lock_timeout']
        );

        const has_setting = query_result['result'] == 'SUCCESS' && query_result['data'].length == 1;

        if (has_setting && query_result['data'][0]['setting_value'] == '300000')
        {
            pass_count++;
            writeTestLog('PASS', 'settings table has default auto_lock_timeout');
        }

        if (!has_setting || query_result['data'][0]['setting_value'] != '300000')
        {
            fail_count++;
            writeTestLog('FAIL', 'settings table has default auto_lock_timeout', JSON.stringify(query_result));
        }

        expect(query_result['data'][0]['setting_value']).toBe('300000');
    });

    test('can insert and query accounts table', async function()
    {
        const insert_result = await database_access.runDatabaseExecute(
            "INSERT INTO accounts (institution_name, account_name, account_type, account_mask) VALUES (?, ?, ?, ?)",
            ['Test Bank', 'Checking', 'depository', '1234']
        );

        const query_result = await database_access.runDatabaseQuery(
            "SELECT institution_name, account_name FROM accounts WHERE account_mask = ?",
            ['1234']
        );

        const is_correct = insert_result['result'] == 'SUCCESS' &&
            query_result['result'] == 'SUCCESS' &&
            query_result['data'].length == 1 &&
            query_result['data'][0]['institution_name'] == 'Test Bank';

        if (is_correct)
        {
            pass_count++;
            writeTestLog('PASS', 'can insert and query accounts table');
        }

        if (!is_correct)
        {
            fail_count++;
            writeTestLog('FAIL', 'can insert and query accounts table', JSON.stringify(query_result));
        }

        expect(is_correct).toBe(true);
    });

    test('can insert and query transactions table', async function()
    {
        const insert_result = await database_access.runDatabaseExecute(
            "INSERT INTO transactions (account_id, date, amount, raw_merchant_name, normalized_merchant_name, category) VALUES (?, ?, ?, ?, ?, ?)",
            [1, '2026-03-15', -25.50, 'DOORDASH*STORE123', 'DoorDash', 'Food & Drink']
        );

        const query_result = await database_access.runDatabaseQuery(
            "SELECT amount, normalized_merchant_name FROM transactions WHERE account_id = ?",
            [1]
        );

        const is_correct = insert_result['result'] == 'SUCCESS' &&
            query_result['result'] == 'SUCCESS' &&
            query_result['data'].length == 1 &&
            query_result['data'][0]['normalized_merchant_name'] == 'DoorDash';

        if (is_correct)
        {
            pass_count++;
            writeTestLog('PASS', 'can insert and query transactions table');
        }

        if (!is_correct)
        {
            fail_count++;
            writeTestLog('FAIL', 'can insert and query transactions table', JSON.stringify(query_result));
        }

        expect(is_correct).toBe(true);
    });

    test('returns ERROR for invalid SQL', async function()
    {
        const bad_result = await database_access.runDatabaseQuery('SELECT * FROM nonexistent_table_xyz', []);

        if (bad_result['result'] == 'ERROR')
        {
            pass_count++;
            writeTestLog('PASS', 'returns ERROR for invalid SQL');
        }

        if (bad_result['result'] != 'ERROR')
        {
            fail_count++;
            writeTestLog('FAIL', 'returns ERROR for invalid SQL', 'Expected ERROR, got: ' + bad_result['result']);
        }

        expect(bad_result['result']).toBe('ERROR');
    });

    test('returns ERROR when sql_string is missing', function()
    {
        const null_result = database_access.runDatabaseQuery(null, []);

        expect(null_result['result']).toBe('ERROR');
        expect(null_result['message']).toBe('missing sql_string parameter');

        pass_count++;
        writeTestLog('PASS', 'returns ERROR when sql_string is missing');
    });
});
