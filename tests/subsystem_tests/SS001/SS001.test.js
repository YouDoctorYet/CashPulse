const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'SS001';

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

let mock_encrypted_store = {};

jest.mock('electron', function()
{
    return {
        safeStorage: {
            isEncryptionAvailable: function() { return true; },
            encryptString: function(plain_text)
            {
                return Buffer.from('ENC:' + plain_text, 'utf8');
            },
            decryptString: function(encrypted_buffer)
            {
                return encrypted_buffer.toString('utf8').replace('ENC:', '');
            }
        },
        ipcMain: {
            handle: function(channel, handler)
            {
                mock_ipc_handlers[channel] = handler;
            }
        }
    };
});

let mock_ipc_handlers = {};

const credential_store = require('../../../electron-app/src/main/modules/credential_store/credential_store.js');
const { registerAuthHandlers, getAppLockState } = require('../../../electron-app/src/main/ipc/ipc_auth.js');

const test_base_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_ss001');

afterAll(function()
{
    flushTestLogs();
});

describe('auth flow subsystem', function()
{
    beforeAll(function()
    {
        if (!fs.existsSync(test_base_dir))
        {
            fs.mkdirSync(test_base_dir, { recursive: true });
        }

        credential_store.initializeCredentialStore(test_base_dir);
        registerAuthHandlers(credential_store);
    });

    test('stores Firebase refresh token via auth:storeToken IPC', async function()
    {
        const handler = mock_ipc_handlers['auth:storeToken'];
        if (!handler)
        {
            fail_count++;
            writeTestLog('FAIL', 'stores Firebase refresh token via auth:storeToken IPC', 'Handler not registered');
            expect(handler).toBeTruthy();
            return;
        }

        const store_result = await handler(null, 'test_refresh_token_abc123');

        if (store_result['result'] == 'SUCCESS')
        {
            pass_count++;
            writeTestLog('PASS', 'stores Firebase refresh token via auth:storeToken IPC');
        }

        if (store_result['result'] != 'SUCCESS')
        {
            fail_count++;
            writeTestLog('FAIL', 'stores Firebase refresh token via auth:storeToken IPC', store_result['message']);
        }

        expect(store_result['result']).toBe('SUCCESS');
    });

    test('retrieves stored token via auth:getToken IPC', async function()
    {
        const handler = mock_ipc_handlers['auth:getToken'];
        const retrieve_result = await handler(null);

        const is_correct = retrieve_result['result'] == 'SUCCESS' && retrieve_result['value'] == 'test_refresh_token_abc123';

        if (is_correct)
        {
            pass_count++;
            writeTestLog('PASS', 'retrieves stored token via auth:getToken IPC');
        }

        if (!is_correct)
        {
            fail_count++;
            writeTestLog('FAIL', 'retrieves stored token via auth:getToken IPC', JSON.stringify(retrieve_result));
        }

        expect(is_correct).toBe(true);
    });

    test('lock IPC sets app to locked state', async function()
    {
        const lock_handler = mock_ipc_handlers['auth:lock'];
        const lock_result = await lock_handler(null);

        const is_locked = getAppLockState();

        if (lock_result['result'] == 'SUCCESS' && is_locked == true)
        {
            pass_count++;
            writeTestLog('PASS', 'lock IPC sets app to locked state');
        }

        if (lock_result['result'] != 'SUCCESS' || is_locked != true)
        {
            fail_count++;
            writeTestLog('FAIL', 'lock IPC sets app to locked state', 'locked: ' + is_locked);
        }

        expect(lock_result['result']).toBe('SUCCESS');
        expect(is_locked).toBe(true);
    });

    test('unlock IPC clears locked state', async function()
    {
        const unlock_handler = mock_ipc_handlers['auth:unlock'];
        const unlock_result = await unlock_handler(null);

        const is_locked = getAppLockState();

        if (unlock_result['result'] == 'SUCCESS' && is_locked == false)
        {
            pass_count++;
            writeTestLog('PASS', 'unlock IPC clears locked state');
        }

        if (unlock_result['result'] != 'SUCCESS' || is_locked != false)
        {
            fail_count++;
            writeTestLog('FAIL', 'unlock IPC clears locked state', 'locked: ' + is_locked);
        }

        expect(unlock_result['result']).toBe('SUCCESS');
        expect(is_locked).toBe(false);
    });

    test('clears token via auth:clearToken IPC', async function()
    {
        const clear_handler = mock_ipc_handlers['auth:clearToken'];
        const clear_result = await clear_handler(null);

        expect(clear_result['result']).toBe('SUCCESS');

        const get_handler = mock_ipc_handlers['auth:getToken'];
        const get_result = await get_handler(null);

        const is_cleared = get_result['result'] == 'SUCCESS' && get_result['value'] == null;

        if (is_cleared)
        {
            pass_count++;
            writeTestLog('PASS', 'clears token via auth:clearToken IPC');
        }

        if (!is_cleared)
        {
            fail_count++;
            writeTestLog('FAIL', 'clears token via auth:clearToken IPC', JSON.stringify(get_result));
        }

        expect(is_cleared).toBe(true);
    });

    test('returns ERROR for invalid token data', async function()
    {
        const handler = mock_ipc_handlers['auth:storeToken'];

        const null_result = await handler(null, null);
        expect(null_result['result']).toBe('ERROR');

        const num_result = await handler(null, 12345);
        expect(num_result['result']).toBe('ERROR');

        pass_count++;
        writeTestLog('PASS', 'returns ERROR for invalid token data');
    });
});
