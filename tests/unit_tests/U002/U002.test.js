const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U002';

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

let mock_encryption_map = {};

jest.mock('electron', function()
{
    return {
        safeStorage: {
            isEncryptionAvailable: function() { return true; },
            encryptString: function(plain_text)
            {
                const encoded_buffer = Buffer.from('ENCRYPTED:' + plain_text, 'utf8');
                return encoded_buffer;
            },
            decryptString: function(encrypted_buffer)
            {
                const buffer_string = encrypted_buffer.toString('utf8');
                const plain_text = buffer_string.replace('ENCRYPTED:', '');
                return plain_text;
            }
        }
    };
});

const credential_store = require('../../../electron-app/src/main/modules/credential_store/credential_store.js');

const test_credentials_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u002_creds');

afterAll(function()
{
    if (fs.existsSync(test_credentials_dir))
    {
        const cred_files = fs.readdirSync(test_credentials_dir);
        for (const file_name of cred_files)
        {
            fs.unlinkSync(path.join(test_credentials_dir, file_name));
        }
        fs.rmdirSync(test_credentials_dir);
    }
    flushTestLogs();
});

describe('credential_store module', function()
{
    test('initializes credential store successfully', function()
    {
        const test_app_path = path.join(__dirname, '..', '..', '..', 'temp', 'test_u002');
        if (!fs.existsSync(test_app_path))
        {
            fs.mkdirSync(test_app_path, { recursive: true });
        }

        const init_result = credential_store.initializeCredentialStore(test_app_path);

        if (init_result['result'] == 'SUCCESS')
        {
            pass_count++;
            writeTestLog('PASS', 'initializes credential store successfully');
        }

        if (init_result['result'] != 'SUCCESS')
        {
            fail_count++;
            writeTestLog('FAIL', 'initializes credential store successfully', init_result['message']);
        }

        expect(init_result['result']).toBe('SUCCESS');
    });

    test('stores and retrieves a credential', function()
    {
        const store_result = credential_store.storeCredential('test_key_one', 'test_value_secret_123');
        expect(store_result['result']).toBe('SUCCESS');

        const retrieve_result = credential_store.retrieveCredential('test_key_one');
        expect(retrieve_result['result']).toBe('SUCCESS');
        expect(retrieve_result['value']).toBe('test_value_secret_123');

        pass_count++;
        writeTestLog('PASS', 'stores and retrieves a credential');
    });

    test('checkCredentialExists returns true for stored credential', function()
    {
        const exists_result = credential_store.checkCredentialExists('test_key_one');
        expect(exists_result['result']).toBe('SUCCESS');
        expect(exists_result['exists']).toBe(true);

        pass_count++;
        writeTestLog('PASS', 'checkCredentialExists returns true for stored credential');
    });

    test('checkCredentialExists returns false for non-existent credential', function()
    {
        const exists_result = credential_store.checkCredentialExists('nonexistent_key');
        expect(exists_result['result']).toBe('SUCCESS');
        expect(exists_result['exists']).toBe(false);

        pass_count++;
        writeTestLog('PASS', 'checkCredentialExists returns false for non-existent credential');
    });

    test('deletes a credential', function()
    {
        const delete_result = credential_store.deleteCredential('test_key_one');
        expect(delete_result['result']).toBe('SUCCESS');

        const exists_result = credential_store.checkCredentialExists('test_key_one');
        expect(exists_result['exists']).toBe(false);

        pass_count++;
        writeTestLog('PASS', 'deletes a credential');
    });

    test('returns ERROR for missing parameters', function()
    {
        const no_key_result = credential_store.storeCredential(null, 'value');
        expect(no_key_result['result']).toBe('ERROR');

        const no_value_result = credential_store.storeCredential('key', null);
        expect(no_value_result['result']).toBe('ERROR');

        const bad_type_result = credential_store.storeCredential(123, 'value');
        expect(bad_type_result['result']).toBe('ERROR');

        pass_count++;
        writeTestLog('PASS', 'returns ERROR for missing parameters');
    });

    test('returns ERROR when retrieving non-existent credential', function()
    {
        const retrieve_result = credential_store.retrieveCredential('does_not_exist');
        expect(retrieve_result['result']).toBe('ERROR');
        expect(retrieve_result['message']).toBe('credential not found');

        pass_count++;
        writeTestLog('PASS', 'returns ERROR when retrieving non-existent credential');
    });
});
