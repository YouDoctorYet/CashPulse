const path = require('path');
const fs = require('fs');
const http = require('http');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'SS002';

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
const merchant_normalizer = require('../../../electron-app/src/main/modules/merchant_normalizer/merchant_normalizer.js');
const plaid_integration = require('../../../electron-app/src/main/subsystems/plaid_integration/plaid_integration.js');

let mock_server = null;
let mock_server_port = 0;
let db_initialized = false;

const mock_plaid_accounts = [
    { account_id: 'plaid-acct-checking', name: 'My Checking', official_name: 'Premium Checking', type: 'depository', subtype: 'checking', mask: '4567', current_balance: 3500.00, available_balance: 3200.00 },
    { account_id: 'plaid-acct-credit', name: 'My Credit Card', official_name: 'Rewards Card', type: 'credit', subtype: 'credit card', mask: '8901', current_balance: 1200.00, available_balance: 8800.00 }
];

const mock_plaid_transactions = [
    { transaction_id: 'tx-ss002-001', account_id: 'plaid-acct-checking', name: 'DOORDASH*STORE99999', merchant_name: null, amount: 35.50, date: '2026-03-18', category: ['Food and Drink', 'Restaurants'], pending: false },
    { transaction_id: 'tx-ss002-002', account_id: 'plaid-acct-checking', name: 'AMZN MKTP US*ZZ1YY2XX3', merchant_name: 'Amazon', amount: 67.99, date: '2026-03-19', category: ['Shopping', 'Online Marketplaces'], pending: false },
    { transaction_id: 'tx-ss002-003', account_id: 'plaid-acct-credit', name: 'UBER EATS ORDER 12345', merchant_name: null, amount: 22.00, date: '2026-03-20', category: ['Food and Drink', 'Restaurants'], pending: false },
    { transaction_id: 'tx-ss002-004', account_id: 'plaid-acct-credit', name: 'BOBS UNIQUE SHOP', merchant_name: null, amount: 15.00, date: '2026-03-21', category: ['Shopping'], pending: true }
];

function startMockPlaidBackend()
{
    return new Promise(function(resolve)
    {
        const route_handlers = {};

        route_handlers['/plaid/exchangeToken'] = function(body)
        {
            return { result: 'SUCCESS', access_token: 'access-sandbox-ss002-token', item_id: 'item-ss002-test' };
        };

        route_handlers['/plaid/getInstitutionName'] = function(body)
        {
            return { result: 'SUCCESS', institution_name: 'Test Bank' };
        };

        route_handlers['/plaid/getBalances'] = function(body)
        {
            return { result: 'SUCCESS', accounts: mock_plaid_accounts, item_id: 'item-ss002-test', institution_id: 'ins_test_bank' };
        };

        route_handlers['/plaid/getTransactions'] = function(body)
        {
            if (body['cursor'] && body['cursor'] == 'cursor-after-initial')
            {
                return { result: 'SUCCESS', added: [], modified: [], removed: [], next_cursor: 'cursor-after-initial' };
            }
            return { result: 'SUCCESS', added: mock_plaid_transactions, modified: [], removed: [], next_cursor: 'cursor-after-initial' };
        };

        mock_server = http.createServer(function(req, res)
        {
            let body_data = '';
            req.on('data', function(chunk) { body_data = body_data + chunk; });
            req.on('end', function()
            {
                let parsed_body = null;
                try { parsed_body = JSON.parse(body_data); } catch (e) { parsed_body = {}; }

                const handler_fn = route_handlers[req.url];
                if (handler_fn)
                {
                    const response_data = handler_fn(parsed_body);
                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify(response_data));
                    return;
                }

                res.writeHead(404, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ result: 'ERROR', message: 'not found' }));
            });
        });

        mock_server.listen(0, '127.0.0.1', function()
        {
            mock_server_port = mock_server.address().port;
            resolve();
        });
    });
}

beforeAll(async function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_ss002');
    if (!fs.existsSync(temp_dir))
    {
        fs.mkdirSync(temp_dir, { recursive: true });
    }

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';

    merchant_normalizer.clearOverrideCache();
    merchant_normalizer.loadUserOverrides(database_access);

    await startMockPlaidBackend();
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    if (mock_server) mock_server.close();
    flushTestLogs();
});

describe('Full sync flow - link account, sync transactions, verify DB', function()
{
    test('database initializes for SS002', function()
    {
        if (db_initialized) { pass_count++; writeTestLog('PASS', 'database initializes for SS002'); }
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', 'database initializes for SS002'); }

        expect(db_initialized).toBe(true);
    });

    test('linkNewAccount exchanges token, stores credential, inserts accounts, and syncs transactions', async function()
    {
        const backend_url = 'http://127.0.0.1:' + mock_server_port;

        const link_result = await plaid_integration.linkNewAccount(
            'public-sandbox-ss002-token',
            mock_credential_store,
            database_access,
            merchant_normalizer,
            backend_url,
            'fake-auth-token-ss002'
        );

        const is_success = link_result['result'] == 'SUCCESS';

        if (is_success) { pass_count++; writeTestLog('PASS', 'linkNewAccount exchanges token, stores credential, inserts accounts, and syncs transactions'); }
        if (!is_success) { fail_count++; writeTestLog('FAIL', 'linkNewAccount exchanges token, stores credential, inserts accounts, and syncs transactions', JSON.stringify(link_result)); }

        expect(link_result['result']).toBe('SUCCESS');
        expect(link_result['item_id']).toBe('item-ss002-test');
        expect(link_result['accounts_linked']).toBe(2);
    });

    test('Plaid access token is stored in credential store', function()
    {
        const cred_key = 'plaid_access_token_item-ss002-test';
        const stored_value = mock_stored_values[cred_key];

        const is_correct = stored_value == 'access-sandbox-ss002-token';

        if (is_correct) { pass_count++; writeTestLog('PASS', 'Plaid access token is stored in credential store'); }
        if (!is_correct) { fail_count++; writeTestLog('FAIL', 'Plaid access token is stored in credential store', 'Got: ' + stored_value); }

        expect(stored_value).toBe('access-sandbox-ss002-token');
    });

    test('two accounts (checking + credit) are inserted in the database', function()
    {
        const query_result = database_access.runDatabaseQuery(
            "SELECT account_name, account_type, account_mask, plaid_item_id FROM accounts WHERE plaid_item_id = ?",
            ['item-ss002-test']
        );

        const has_two = query_result['result'] == 'SUCCESS' && query_result['data'].length == 2;

        if (has_two) { pass_count++; writeTestLog('PASS', 'two accounts (checking + credit) are inserted in the database'); }
        if (!has_two) { fail_count++; writeTestLog('FAIL', 'two accounts (checking + credit) are inserted in the database', 'count=' + (query_result['data'] ? query_result['data'].length : 0)); }

        expect(query_result['data'].length).toBe(2);
    });

    test('transactions are stored with normalized merchant names', function()
    {
        const query_result = database_access.runDatabaseQuery(
            "SELECT plaid_transaction_id, raw_merchant_name, normalized_merchant_name, category FROM transactions ORDER BY date",
            []
        );

        const tx_list = query_result['data'] || [];
        const has_four = tx_list.length == 4;

        let doordash_normalized = false;
        let amazon_normalized = false;
        let uber_eats_normalized = false;
        let unknown_passthrough = false;

        for (const tx_row of tx_list)
        {
            if (tx_row['plaid_transaction_id'] == 'tx-ss002-001' && tx_row['normalized_merchant_name'] == 'DoorDash') doordash_normalized = true;
            if (tx_row['plaid_transaction_id'] == 'tx-ss002-002' && tx_row['normalized_merchant_name'] == 'Amazon') amazon_normalized = true;
            if (tx_row['plaid_transaction_id'] == 'tx-ss002-003' && tx_row['normalized_merchant_name'] == 'Uber Eats') uber_eats_normalized = true;
            if (tx_row['plaid_transaction_id'] == 'tx-ss002-004' && tx_row['normalized_merchant_name'] == 'BOBS UNIQUE SHOP') unknown_passthrough = true;
        }

        const all_correct = has_four && doordash_normalized && amazon_normalized && uber_eats_normalized && unknown_passthrough;

        if (all_correct) { pass_count++; writeTestLog('PASS', 'transactions are stored with normalized merchant names'); }
        if (!all_correct) { fail_count++; writeTestLog('FAIL', 'transactions are stored with normalized merchant names', 'four=' + has_four + ' dd=' + doordash_normalized + ' amzn=' + amazon_normalized + ' ue=' + uber_eats_normalized + ' unknown=' + unknown_passthrough); }

        expect(has_four).toBe(true);
        expect(doordash_normalized).toBe(true);
        expect(amazon_normalized).toBe(true);
        expect(uber_eats_normalized).toBe(true);
        expect(unknown_passthrough).toBe(true);
    });

    test('plaid_sync_state is updated with cursor', function()
    {
        const query_result = database_access.runDatabaseQuery(
            "SELECT sync_cursor, last_sync_at FROM plaid_sync_state",
            []
        );

        const has_state = query_result['result'] == 'SUCCESS' && query_result['data'].length > 0;
        let cursor_correct = false;

        if (has_state)
        {
            cursor_correct = query_result['data'][0]['sync_cursor'] == 'cursor-after-initial';
        }

        const is_correct = has_state && cursor_correct;

        if (is_correct) { pass_count++; writeTestLog('PASS', 'plaid_sync_state is updated with cursor'); }
        if (!is_correct) { fail_count++; writeTestLog('FAIL', 'plaid_sync_state is updated with cursor', JSON.stringify(query_result['data'])); }

        expect(has_state).toBe(true);
        expect(cursor_correct).toBe(true);
    });

    test('account balances are updated after sync', function()
    {
        const query_result = database_access.runDatabaseQuery(
            "SELECT account_name, current_balance FROM accounts WHERE plaid_item_id = ? ORDER BY account_name",
            ['item-ss002-test']
        );

        let checking_balance_correct = false;
        let credit_balance_correct = false;

        for (const row of query_result['data'] || [])
        {
            if (row['account_name'] == 'Premium Checking' && row['current_balance'] == 3500.00) checking_balance_correct = true;
            if (row['account_name'] == 'Rewards Card' && row['current_balance'] == 1200.00) credit_balance_correct = true;
        }

        const is_correct = checking_balance_correct && credit_balance_correct;

        if (is_correct) { pass_count++; writeTestLog('PASS', 'account balances are updated after sync'); }
        if (!is_correct) { fail_count++; writeTestLog('FAIL', 'account balances are updated after sync', JSON.stringify(query_result['data'])); }

        expect(checking_balance_correct).toBe(true);
        expect(credit_balance_correct).toBe(true);
    });

    test('syncAllLinkedAccounts re-syncs without duplicating transactions', async function()
    {
        const backend_url = 'http://127.0.0.1:' + mock_server_port;

        const sync_result = await plaid_integration.syncAllLinkedAccounts(
            mock_credential_store,
            database_access,
            merchant_normalizer,
            backend_url,
            'fake-auth-token-ss002'
        );

        const count_result = database_access.runDatabaseQuery(
            "SELECT COUNT(*) as tx_count FROM transactions",
            []
        );

        const tx_count = count_result['data'][0]['tx_count'];
        const is_correct = sync_result['result'] == 'SUCCESS' && tx_count == 4;

        if (is_correct) { pass_count++; writeTestLog('PASS', 'syncAllLinkedAccounts re-syncs without duplicating transactions'); }
        if (!is_correct) { fail_count++; writeTestLog('FAIL', 'syncAllLinkedAccounts re-syncs without duplicating transactions', 'tx_count=' + tx_count); }

        expect(sync_result['result']).toBe('SUCCESS');
        expect(tx_count).toBe(4);
    });

    test('unlinkAccount removes account, transactions, sync state, and credential', async function()
    {
        const account_query = database_access.runDatabaseQuery(
            "SELECT id FROM accounts WHERE plaid_account_id = ?",
            ['plaid-acct-checking']
        );

        const checking_id = account_query['data'][0]['id'];

        const unlink_result = await plaid_integration.unlinkAccount(checking_id, mock_credential_store, database_access);

        const remaining_tx = database_access.runDatabaseQuery(
            "SELECT COUNT(*) as tx_count FROM transactions WHERE account_id = ?",
            [checking_id]
        );

        const remaining_sync = database_access.runDatabaseQuery(
            "SELECT COUNT(*) as sync_count FROM plaid_sync_state WHERE account_id = ?",
            [checking_id]
        );

        const remaining_account = database_access.runDatabaseQuery(
            "SELECT COUNT(*) as acct_count FROM accounts WHERE id = ?",
            [checking_id]
        );

        const tx_gone = remaining_tx['data'][0]['tx_count'] == 0;
        const sync_gone = remaining_sync['data'][0]['sync_count'] == 0;
        const acct_gone = remaining_account['data'][0]['acct_count'] == 0;
        const all_correct = unlink_result['result'] == 'SUCCESS' && tx_gone && sync_gone && acct_gone;

        if (all_correct) { pass_count++; writeTestLog('PASS', 'unlinkAccount removes account, transactions, sync state, and credential'); }
        if (!all_correct) { fail_count++; writeTestLog('FAIL', 'unlinkAccount removes account, transactions, sync state, and credential', 'tx=' + tx_gone + ' sync=' + sync_gone + ' acct=' + acct_gone); }

        expect(unlink_result['result']).toBe('SUCCESS');
        expect(tx_gone).toBe(true);
        expect(sync_gone).toBe(true);
        expect(acct_gone).toBe(true);
    });

    test('credential is removed only when last account for item is unlinked', async function()
    {
        const remaining_acct = database_access.runDatabaseQuery(
            "SELECT id FROM accounts WHERE plaid_item_id = ?",
            ['item-ss002-test']
        );

        const credit_id = remaining_acct['data'][0]['id'];
        const unlink_result = await plaid_integration.unlinkAccount(credit_id, mock_credential_store, database_access);

        const cred_key = 'plaid_access_token_item-ss002-test';
        const cred_exists = mock_stored_values[cred_key] !== undefined;

        const is_correct = unlink_result['result'] == 'SUCCESS' && !cred_exists;

        if (is_correct) { pass_count++; writeTestLog('PASS', 'credential is removed only when last account for item is unlinked'); }
        if (!is_correct) { fail_count++; writeTestLog('FAIL', 'credential is removed only when last account for item is unlinked', 'cred_exists=' + cred_exists); }

        expect(unlink_result['result']).toBe('SUCCESS');
        expect(cred_exists).toBe(false);
    });
});
