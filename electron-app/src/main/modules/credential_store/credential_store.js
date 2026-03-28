const { safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');

let credentials_directory = null;

function initializeCredentialStore(app_data_path)
{
    if (!app_data_path) return { result: 'ERROR', message: 'missing app_data_path parameter' };
    if (typeof app_data_path != 'string') return { result: 'ERROR', message: 'app_data_path must be a string' };

    credentials_directory = path.join(app_data_path, 'credentials');

    if (!fs.existsSync(credentials_directory))
    {
        fs.mkdirSync(credentials_directory, { recursive: true });
    }

    const init_result = {};
    init_result['result'] = 'SUCCESS';
    return init_result;
}

function buildCredentialPath(credential_key)
{
    return path.join(credentials_directory, credential_key + '.enc');
}

function storeCredential(credential_key, credential_value)
{
    if (!credentials_directory) return { result: 'ERROR', message: 'credential store not initialized' };
    if (!credential_key) return { result: 'ERROR', message: 'missing credential_key parameter' };
    if (typeof credential_key != 'string') return { result: 'ERROR', message: 'credential_key must be a string' };
    if (!credential_value) return { result: 'ERROR', message: 'missing credential_value parameter' };
    if (typeof credential_value != 'string') return { result: 'ERROR', message: 'credential_value must be a string' };

    if (!safeStorage.isEncryptionAvailable())
    {
        return { result: 'ERROR', message: 'encryption not available on this system' };
    }

    const encrypted_buffer = safeStorage.encryptString(credential_value);
    const credential_path = buildCredentialPath(credential_key);
    fs.writeFileSync(credential_path, encrypted_buffer);

    const store_result = {};
    store_result['result'] = 'SUCCESS';
    return store_result;
}

function retrieveCredential(credential_key)
{
    if (!credentials_directory) return { result: 'ERROR', message: 'credential store not initialized' };
    if (!credential_key) return { result: 'ERROR', message: 'missing credential_key parameter' };
    if (typeof credential_key != 'string') return { result: 'ERROR', message: 'credential_key must be a string' };

    const credential_path = buildCredentialPath(credential_key);

    if (!fs.existsSync(credential_path))
    {
        return { result: 'ERROR', message: 'credential not found' };
    }

    if (!safeStorage.isEncryptionAvailable())
    {
        return { result: 'ERROR', message: 'encryption not available on this system' };
    }

    const encrypted_buffer = fs.readFileSync(credential_path);
    const decrypted_value = safeStorage.decryptString(encrypted_buffer);

    const retrieve_result = {};
    retrieve_result['result'] = 'SUCCESS';
    retrieve_result['value'] = decrypted_value;
    return retrieve_result;
}

function deleteCredential(credential_key)
{
    if (!credentials_directory) return { result: 'ERROR', message: 'credential store not initialized' };
    if (!credential_key) return { result: 'ERROR', message: 'missing credential_key parameter' };
    if (typeof credential_key != 'string') return { result: 'ERROR', message: 'credential_key must be a string' };

    const credential_path = buildCredentialPath(credential_key);

    if (!fs.existsSync(credential_path))
    {
        return { result: 'ERROR', message: 'credential not found' };
    }

    fs.unlinkSync(credential_path);

    const delete_result = {};
    delete_result['result'] = 'SUCCESS';
    return delete_result;
}

function checkCredentialExists(credential_key)
{
    if (!credentials_directory) return { result: 'ERROR', message: 'credential store not initialized' };
    if (!credential_key) return { result: 'ERROR', message: 'missing credential_key parameter' };
    if (typeof credential_key != 'string') return { result: 'ERROR', message: 'credential_key must be a string' };

    const credential_path = buildCredentialPath(credential_key);
    const credential_exists = fs.existsSync(credential_path);

    const check_result = {};
    check_result['result'] = 'SUCCESS';
    check_result['exists'] = credential_exists;
    return check_result;
}

module.exports = {
    initializeCredentialStore: initializeCredentialStore,
    storeCredential: storeCredential,
    retrieveCredential: retrieveCredential,
    deleteCredential: deleteCredential,
    checkCredentialExists: checkCredentialExists
};
