const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U004';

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

const mock_stored_values = {};

const mock_credential_store = {};

mock_credential_store['initializeCredentialStore'] = function() { return { result: 'SUCCESS' }; };
mock_credential_store['storeCredential'] = function(key, val) { mock_stored_values[key] = val; return { result: 'SUCCESS' }; };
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

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('settings read/write via database_access', function()
{
    beforeAll(async function()
    {
        const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u004');
        if (!fs.existsSync(temp_dir))
        {
            fs.mkdirSync(temp_dir, { recursive: true });
        }
        await database_access.initializeDatabase(temp_dir, mock_credential_store);
    });

    test('reads default auto_lock_timeout setting', async function()
    {
        const query_result = await database_access.runDatabaseQuery(
            "SELECT setting_value FROM settings WHERE setting_key = ?",
            ['auto_lock_timeout']
        );

        const is_correct = query_result['result'] == 'SUCCESS' &&
            query_result['data'].length == 1 &&
            query_result['data'][0]['setting_value'] == '300000';

        if (is_correct)
        {
            pass_count++;
            writeTestLog('PASS', 'reads default auto_lock_timeout setting');
        }

        if (!is_correct)
        {
            fail_count++;
            writeTestLog('FAIL', 'reads default auto_lock_timeout setting', JSON.stringify(query_result));
        }

        expect(is_correct).toBe(true);
    });

    test('reads default projection_threshold setting', async function()
    {
        const query_result = await database_access.runDatabaseQuery(
            "SELECT setting_value FROM settings WHERE setting_key = ?",
            ['projection_threshold']
        );

        const is_correct = query_result['result'] == 'SUCCESS' &&
            query_result['data'].length == 1 &&
            query_result['data'][0]['setting_value'] == '500';

        if (is_correct)
        {
            pass_count++;
            writeTestLog('PASS', 'reads default projection_threshold setting');
        }

        if (!is_correct)
        {
            fail_count++;
            writeTestLog('FAIL', 'reads default projection_threshold setting', JSON.stringify(query_result));
        }

        expect(is_correct).toBe(true);
    });

    test('updates a setting value', async function()
    {
        const update_sql = `
            INSERT INTO settings (setting_key, setting_value, updated_at)
                 VALUES (?, ?, datetime('now'))
            ON CONFLICT(setting_key)
            DO UPDATE SET setting_value = excluded.setting_value,
                          updated_at = excluded.updated_at
        `;

        const update_result = await database_access.runDatabaseExecute(update_sql, ['auto_lock_timeout', '600000']);
        expect(update_result['result']).toBe('SUCCESS');

        const verify_result = await database_access.runDatabaseQuery(
            "SELECT setting_value FROM settings WHERE setting_key = ?",
            ['auto_lock_timeout']
        );

        const is_correct = verify_result['data'][0]['setting_value'] == '600000';

        if (is_correct)
        {
            pass_count++;
            writeTestLog('PASS', 'updates a setting value');
        }

        if (!is_correct)
        {
            fail_count++;
            writeTestLog('FAIL', 'updates a setting value', 'Expected 600000, got: ' + verify_result['data'][0]['setting_value']);
        }

        expect(is_correct).toBe(true);
    });

    test('inserts a new setting', async function()
    {
        const insert_sql = `
            INSERT INTO settings (setting_key, setting_value, updated_at)
                 VALUES (?, ?, datetime('now'))
            ON CONFLICT(setting_key)
            DO UPDATE SET setting_value = excluded.setting_value,
                          updated_at = excluded.updated_at
        `;

        const insert_result = await database_access.runDatabaseExecute(insert_sql, ['custom_setting', 'custom_value']);
        expect(insert_result['result']).toBe('SUCCESS');

        const verify_result = await database_access.runDatabaseQuery(
            "SELECT setting_value FROM settings WHERE setting_key = ?",
            ['custom_setting']
        );

        const is_correct = verify_result['data'].length == 1 && verify_result['data'][0]['setting_value'] == 'custom_value';

        if (is_correct)
        {
            pass_count++;
            writeTestLog('PASS', 'inserts a new setting');
        }

        if (!is_correct)
        {
            fail_count++;
            writeTestLog('FAIL', 'inserts a new setting', JSON.stringify(verify_result));
        }

        expect(is_correct).toBe(true);
    });

    test('reads all settings', async function()
    {
        const query_result = await database_access.runDatabaseQuery('SELECT setting_key, setting_value FROM settings', []);

        const has_multiple = query_result['result'] == 'SUCCESS' && query_result['data'].length >= 3;

        if (has_multiple)
        {
            pass_count++;
            writeTestLog('PASS', 'reads all settings');
        }

        if (!has_multiple)
        {
            fail_count++;
            writeTestLog('FAIL', 'reads all settings', 'Count: ' + (query_result['data'] ? query_result['data'].length : 0));
        }

        expect(has_multiple).toBe(true);
    });
});
