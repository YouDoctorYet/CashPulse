const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'SS005';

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
const plaid_integration = require('../../../electron-app/src/main/subsystems/plaid_integration/plaid_integration.js');
const merchant_normalizer = require('../../../electron-app/src/main/modules/merchant_normalizer/merchant_normalizer.js');

let db_initialized = false;

const UNREACHABLE_BACKEND_URL = 'https://localhost:19999';
const FAKE_AUTH_TOKEN = 'test-token-ss005';
const ITEM_ID = 'item-ss005-001';

beforeAll(async function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_ss005');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (1, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-ss005-001', ITEM_ID, 'SS005 Bank', 'Checking', 'checking', '5555', 2500.00]
    );

    mock_stored_values['plaid_access_token_' + ITEM_ID] = 'access-sandbox-fake-token-ss005';
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('Sync failure handling - graceful degradation', function()
{
    test('syncAllLinkedAccounts does not throw when backend is unreachable', async function()
    {
        let threw_exception = false;
        let sync_result = null;

        try
        {
            sync_result = await plaid_integration.syncAllLinkedAccounts(
                mock_credential_store,
                database_access,
                merchant_normalizer,
                UNREACHABLE_BACKEND_URL,
                FAKE_AUTH_TOKEN
            );
        }
        catch (exception_obj)
        {
            threw_exception = true;
        }

        if (!threw_exception) { pass_count++; writeTestLog('PASS', 'syncAllLinkedAccounts does not throw when backend is unreachable'); }
        else { fail_count++; writeTestLog('FAIL', 'syncAllLinkedAccounts does not throw when backend is unreachable', 'exception thrown'); }
        expect(threw_exception).toBe(false);
    });

    test('syncAllLinkedAccounts returns a result object when backend is unreachable', async function()
    {
        const sync_result = await plaid_integration.syncAllLinkedAccounts(
            mock_credential_store,
            database_access,
            merchant_normalizer,
            UNREACHABLE_BACKEND_URL,
            FAKE_AUTH_TOKEN
        );

        const has_result_field = sync_result != null && typeof sync_result['result'] == 'string';
        const has_details = sync_result['details'] != null || sync_result['result'] == 'ERROR';

        if (has_result_field && has_details) { pass_count++; writeTestLog('PASS', 'syncAllLinkedAccounts returns a result object when backend is unreachable'); }
        else { fail_count++; writeTestLog('FAIL', 'syncAllLinkedAccounts returns a result object when backend is unreachable', JSON.stringify(sync_result)); }
        expect(has_result_field).toBe(true);
        expect(has_details).toBe(true);
    });

    test('syncAllLinkedAccounts details contain item-level failure information', async function()
    {
        const sync_result = await plaid_integration.syncAllLinkedAccounts(
            mock_credential_store,
            database_access,
            merchant_normalizer,
            UNREACHABLE_BACKEND_URL,
            FAKE_AUTH_TOKEN
        );

        const has_details_array = Array.isArray(sync_result['details']) && sync_result['details'].length > 0;
        const first_detail = has_details_array ? sync_result['details'][0] : null;
        const has_item_error = first_detail && first_detail['result'] && first_detail['result']['result'] == 'ERROR';

        if (has_details_array && has_item_error)
        {
            pass_count++;
            writeTestLog('PASS', 'syncAllLinkedAccounts details contain item-level failure information');
        }
        else
        {
            fail_count++;
            writeTestLog('FAIL', 'syncAllLinkedAccounts details contain item-level failure information', JSON.stringify(sync_result));
        }
        expect(has_details_array).toBe(true);
        expect(has_item_error).toBe(true);
    });

    test('createProviderLinkToken returns ERROR when auth token is missing', async function()
    {
        const link_result = await plaid_integration.createProviderLinkToken('user-123', UNREACHABLE_BACKEND_URL, '');
        const is_error = link_result['result'] == 'ERROR';
        const has_message = typeof link_result['message'] == 'string';

        if (is_error && has_message) { pass_count++; writeTestLog('PASS', 'createProviderLinkToken returns ERROR when auth token is missing'); }
        else { fail_count++; writeTestLog('FAIL', 'createProviderLinkToken returns ERROR when auth token is missing', JSON.stringify(link_result)); }
        expect(is_error).toBe(true);
        expect(has_message).toBe(true);
    });

    test('createProviderLinkToken returns ERROR when backend is unreachable', async function()
    {
        const link_result = await plaid_integration.createProviderLinkToken('user-123', UNREACHABLE_BACKEND_URL, FAKE_AUTH_TOKEN);
        const is_error = link_result['result'] == 'ERROR';

        if (is_error) { pass_count++; writeTestLog('PASS', 'createProviderLinkToken returns ERROR when backend is unreachable'); }
        else { fail_count++; writeTestLog('FAIL', 'createProviderLinkToken returns ERROR when backend is unreachable', JSON.stringify(link_result)); }
        expect(is_error).toBe(true);
    });

    test('exchangeProviderToken returns ERROR when backend is unreachable', async function()
    {
        const exchange_result = await plaid_integration.exchangeProviderToken('public-token-fake', UNREACHABLE_BACKEND_URL, FAKE_AUTH_TOKEN);
        const is_error = exchange_result['result'] == 'ERROR';

        if (is_error) { pass_count++; writeTestLog('PASS', 'exchangeProviderToken returns ERROR when backend is unreachable'); }
        else { fail_count++; writeTestLog('FAIL', 'exchangeProviderToken returns ERROR when backend is unreachable', JSON.stringify(exchange_result)); }
        expect(is_error).toBe(true);
    });

    test('database remains queryable after a sync failure', async function()
    {
        await plaid_integration.syncAllLinkedAccounts(
            mock_credential_store,
            database_access,
            merchant_normalizer,
            UNREACHABLE_BACKEND_URL,
            FAKE_AUTH_TOKEN
        );

        const query_result = database_access.runDatabaseQuery(
            'SELECT COUNT(*) AS cnt FROM accounts',
            []
        );

        const db_still_works = query_result['result'] == 'SUCCESS' && query_result['data'][0]['cnt'] >= 1;

        if (db_still_works) { pass_count++; writeTestLog('PASS', 'database remains queryable after a sync failure'); }
        else { fail_count++; writeTestLog('FAIL', 'database remains queryable after a sync failure', JSON.stringify(query_result)); }
        expect(db_still_works).toBe(true);
    });

    test('syncAllLinkedAccounts with missing auth token returns ERROR immediately', async function()
    {
        const sync_result = await plaid_integration.syncAllLinkedAccounts(
            mock_credential_store,
            database_access,
            merchant_normalizer,
            UNREACHABLE_BACKEND_URL,
            ''
        );

        const returns_error = sync_result['result'] == 'ERROR';

        if (returns_error) { pass_count++; writeTestLog('PASS', 'syncAllLinkedAccounts with missing auth token returns ERROR immediately'); }
        else { fail_count++; writeTestLog('FAIL', 'syncAllLinkedAccounts with missing auth token returns ERROR immediately', JSON.stringify(sync_result)); }
        expect(returns_error).toBe(true);
    });
});
