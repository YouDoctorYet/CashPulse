const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U005';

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

let mock_server = null;
let mock_server_port = 0;

const http = require('http');

function createMockBackend(route_handlers)
{
    return new Promise(function(resolve)
    {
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
                    const response_data = handler_fn(parsed_body, req);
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

const plaid_integration = require('../../../electron-app/src/main/subsystems/plaid_integration/plaid_integration.js');

afterAll(function()
{
    if (mock_server) mock_server.close();
    flushTestLogs();
});

describe('Provider abstraction - plaid_integration', function()
{
    test('createProviderLinkToken returns link_token from backend', async function()
    {
        const route_handlers = {};
        route_handlers['/plaid/createLinkToken'] = function(body, req)
        {
            return { result: 'SUCCESS', link_token: 'link-sandbox-test-token-123', expiration: '2026-04-01T00:00:00Z' };
        };

        await createMockBackend(route_handlers);

        const backend_url = 'http://127.0.0.1:' + mock_server_port;
        const result = await plaid_integration.createProviderLinkToken('test-user-id', backend_url, 'fake-auth-token');

        const is_correct = result['result'] == 'SUCCESS' && result['link_token'] == 'link-sandbox-test-token-123';

        if (is_correct) { pass_count++; writeTestLog('PASS', 'createProviderLinkToken returns link_token from backend'); }
        if (!is_correct) { fail_count++; writeTestLog('FAIL', 'createProviderLinkToken returns link_token from backend', JSON.stringify(result)); }

        expect(result['result']).toBe('SUCCESS');
        expect(result['link_token']).toBe('link-sandbox-test-token-123');

        mock_server.close();
        mock_server = null;
    });

    test('exchangeProviderToken returns access_token and item_id', async function()
    {
        const route_handlers = {};
        route_handlers['/plaid/exchangeToken'] = function(body, req)
        {
            return { result: 'SUCCESS', access_token: 'access-sandbox-abc123', item_id: 'item-sandbox-xyz789' };
        };

        await createMockBackend(route_handlers);

        const backend_url = 'http://127.0.0.1:' + mock_server_port;
        const result = await plaid_integration.exchangeProviderToken('public-sandbox-token', backend_url, 'fake-auth-token');

        const is_correct = result['result'] == 'SUCCESS' && result['access_token'] == 'access-sandbox-abc123' && result['item_id'] == 'item-sandbox-xyz789';

        if (is_correct) { pass_count++; writeTestLog('PASS', 'exchangeProviderToken returns access_token and item_id'); }
        if (!is_correct) { fail_count++; writeTestLog('FAIL', 'exchangeProviderToken returns access_token and item_id', JSON.stringify(result)); }

        expect(result['result']).toBe('SUCCESS');
        expect(result['access_token']).toBe('access-sandbox-abc123');
        expect(result['item_id']).toBe('item-sandbox-xyz789');

        mock_server.close();
        mock_server = null;
    });

    test('fetchProviderTransactions returns transaction data with cursor', async function()
    {
        const route_handlers = {};
        route_handlers['/plaid/getTransactions'] = function(body, req)
        {
            const response = {};
            response['result'] = 'SUCCESS';
            response['added'] = [
                { transaction_id: 'tx-001', account_id: 'acct-001', name: 'DOORDASH*STORE123', amount: 25.50, date: '2026-03-20', category: ['Food and Drink', 'Restaurants'], pending: false }
            ];
            response['modified'] = [];
            response['removed'] = [];
            response['next_cursor'] = 'cursor-page-2';
            return response;
        };

        await createMockBackend(route_handlers);

        const backend_url = 'http://127.0.0.1:' + mock_server_port;
        const result = await plaid_integration.fetchProviderTransactions('access-sandbox-abc123', '', backend_url, 'fake-auth-token');

        const is_correct = result['result'] == 'SUCCESS' && result['added'] && result['added'].length == 1 && result['next_cursor'] == 'cursor-page-2';

        if (is_correct) { pass_count++; writeTestLog('PASS', 'fetchProviderTransactions returns transaction data with cursor'); }
        if (!is_correct) { fail_count++; writeTestLog('FAIL', 'fetchProviderTransactions returns transaction data with cursor', JSON.stringify(result)); }

        expect(result['result']).toBe('SUCCESS');
        expect(result['added'].length).toBe(1);
        expect(result['added'][0]['transaction_id']).toBe('tx-001');
        expect(result['next_cursor']).toBe('cursor-page-2');

        mock_server.close();
        mock_server = null;
    });

    test('fetchProviderBalances returns account list with balances', async function()
    {
        const route_handlers = {};
        route_handlers['/plaid/getBalances'] = function(body, req)
        {
            const response = {};
            response['result'] = 'SUCCESS';
            response['accounts'] = [
                { account_id: 'acct-001', name: 'Checking', type: 'depository', subtype: 'checking', mask: '1234', current_balance: 5000.00, available_balance: 4800.00 }
            ];
            response['item_id'] = 'item-sandbox-xyz789';
            response['institution_id'] = 'ins_109508';
            return response;
        };

        await createMockBackend(route_handlers);

        const backend_url = 'http://127.0.0.1:' + mock_server_port;
        const result = await plaid_integration.fetchProviderBalances('access-sandbox-abc123', backend_url, 'fake-auth-token');

        const is_correct = result['result'] == 'SUCCESS' && result['accounts'] && result['accounts'].length == 1 && result['accounts'][0]['current_balance'] == 5000.00;

        if (is_correct) { pass_count++; writeTestLog('PASS', 'fetchProviderBalances returns account list with balances'); }
        if (!is_correct) { fail_count++; writeTestLog('FAIL', 'fetchProviderBalances returns account list with balances', JSON.stringify(result)); }

        expect(result['result']).toBe('SUCCESS');
        expect(result['accounts'].length).toBe(1);
        expect(result['accounts'][0]['current_balance']).toBe(5000.00);

        mock_server.close();
        mock_server = null;
    });

    test('returns ERROR when missing required parameters', async function()
    {
        const result_no_user = await plaid_integration.createProviderLinkToken(null, 'http://localhost', 'token');
        const result_no_url = await plaid_integration.createProviderLinkToken('user', null, 'token');
        const result_no_token = await plaid_integration.exchangeProviderToken('public', 'http://localhost', null);

        const all_errors = result_no_user['result'] == 'ERROR' && result_no_url['result'] == 'ERROR' && result_no_token['result'] == 'ERROR';

        if (all_errors) { pass_count++; writeTestLog('PASS', 'returns ERROR when missing required parameters'); }
        if (!all_errors) { fail_count++; writeTestLog('FAIL', 'returns ERROR when missing required parameters'); }

        expect(result_no_user['result']).toBe('ERROR');
        expect(result_no_url['result']).toBe('ERROR');
        expect(result_no_token['result']).toBe('ERROR');
    });

    test('sends Authorization header with auth token', async function()
    {
        let captured_auth_header = '';
        const route_handlers = {};
        route_handlers['/plaid/createLinkToken'] = function(body, req)
        {
            captured_auth_header = req.headers['authorization'] || '';
            return { result: 'SUCCESS', link_token: 'test-token' };
        };

        await createMockBackend(route_handlers);

        const backend_url = 'http://127.0.0.1:' + mock_server_port;
        await plaid_integration.createProviderLinkToken('test-user', backend_url, 'my-firebase-token');

        const is_correct = captured_auth_header == 'Bearer my-firebase-token';

        if (is_correct) { pass_count++; writeTestLog('PASS', 'sends Authorization header with auth token'); }
        if (!is_correct) { fail_count++; writeTestLog('FAIL', 'sends Authorization header with auth token', 'Got: ' + captured_auth_header); }

        expect(captured_auth_header).toBe('Bearer my-firebase-token');

        mock_server.close();
        mock_server = null;
    });
});
