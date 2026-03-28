const { ipcMain, shell } = require('electron');
const http = require('http');
const crypto = require('crypto');
const https = require('https');
const url_module = require('url');

let app_locked = false;

function performTokenExchange(auth_code, code_verifier, client_id, client_secret, redirect_uri)
{
    return new Promise(function(resolve)
    {
        const post_data = 'code=' + encodeURIComponent(auth_code) +
            '&code_verifier=' + encodeURIComponent(code_verifier) +
            '&client_id=' + encodeURIComponent(client_id) +
            '&client_secret=' + encodeURIComponent(client_secret) +
            '&redirect_uri=' + encodeURIComponent(redirect_uri) +
            '&grant_type=authorization_code';

        const request_options = {};
        request_options['hostname'] = 'oauth2.googleapis.com';
        request_options['port'] = 443;
        request_options['path'] = '/token';
        request_options['method'] = 'POST';
        request_options['headers'] = {};
        request_options['headers']['Content-Type'] = 'application/x-www-form-urlencoded';
        request_options['headers']['Content-Length'] = Buffer.byteLength(post_data);

        const token_request = https.request(request_options, function(token_response)
        {
            let response_body = '';
            token_response.on('data', function(chunk) { response_body = response_body + chunk; });
            token_response.on('end', function()
            {
                let parsed_response = null;
                try { parsed_response = JSON.parse(response_body); } catch (e) { parsed_response = null; }

                if (!parsed_response)
                {
                    resolve({ result: 'ERROR', message: 'failed to parse token response' });
                    return;
                }

                if (parsed_response['error'])
                {
                    resolve({ result: 'ERROR', message: parsed_response['error_description'] || parsed_response['error'] });
                    return;
                }

                const exchange_result = {};
                exchange_result['result'] = 'SUCCESS';
                exchange_result['id_token'] = parsed_response['id_token'];
                exchange_result['access_token'] = parsed_response['access_token'];
                exchange_result['refresh_token'] = parsed_response['refresh_token'];
                resolve(exchange_result);
            });
        });

        token_request.on('error', function(request_error)
        {
            resolve({ result: 'ERROR', message: request_error.message });
        });

        token_request.write(post_data);
        token_request.end();
    });
}

function registerAuthHandlers(credential_store_module)
{
    ipcMain.handle('auth:googleSignIn', async function(event, oauth_config)
    {
        if (!oauth_config) return { result: 'ERROR', message: 'missing oauth_config parameter' };

        const client_id = oauth_config['client_id'];
        const client_secret = oauth_config['client_secret'];

        if (!client_id) return { result: 'ERROR', message: 'missing client_id' };
        if (typeof client_id != 'string') return { result: 'ERROR', message: 'client_id must be a string' };

        const oauth_port = 42813;
        const state_value = crypto.randomBytes(16).toString('hex');
        const code_verifier = crypto.randomBytes(32).toString('base64url');
        const code_challenge = crypto.createHash('sha256').update(code_verifier).digest('base64url');
        const redirect_uri = 'http://127.0.0.1:' + oauth_port + '/callback';

        const auth_url = 'https://accounts.google.com/o/oauth2/v2/auth' +
            '?client_id=' + encodeURIComponent(client_id) +
            '&redirect_uri=' + encodeURIComponent(redirect_uri) +
            '&response_type=code' +
            '&scope=' + encodeURIComponent('openid profile email') +
            '&access_type=offline' +
            '&state=' + encodeURIComponent(state_value) +
            '&code_challenge=' + encodeURIComponent(code_challenge) +
            '&code_challenge_method=S256';

        return new Promise(function(resolve)
        {
            let server_closed = false;

            const local_server = http.createServer(function(req, res)
            {
                const parsed_url = url_module.parse(req['url'], true);

                if (parsed_url['pathname'] != '/callback')
                {
                    res.writeHead(404);
                    res.end('Not found');
                    return;
                }

                res.writeHead(200, { 'Content-Type': 'text/html' });
                res.end('<html><body style="background:#1a1a2e;color:#e0e0e0;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0"><h2>Authentication complete. You can close this tab.</h2></body></html>');

                if (!server_closed)
                {
                    server_closed = true;
                    local_server.close();
                }

                const received_state = parsed_url['query']['state'];
                const auth_code = parsed_url['query']['code'];
                const error_param = parsed_url['query']['error'];

                if (error_param)
                {
                    resolve({ result: 'ERROR', message: error_param });
                    return;
                }

                if (received_state != state_value)
                {
                    resolve({ result: 'ERROR', message: 'state mismatch - possible CSRF attack' });
                    return;
                }

                if (!auth_code)
                {
                    resolve({ result: 'ERROR', message: 'no authorization code received' });
                    return;
                }

                async function finishExchange()
                {
                    const exchange_result = await performTokenExchange(auth_code, code_verifier, client_id, client_secret || '', redirect_uri);
                    resolve(exchange_result);
                }
                finishExchange();
            });

            local_server.on('error', function(server_error)
            {
                resolve({ result: 'ERROR', message: 'failed to start local server: ' + server_error.message });
            });

            local_server.listen(oauth_port, '127.0.0.1', function()
            {
                shell.openExternal(auth_url);
            });

            setTimeout(function()
            {
                if (!server_closed)
                {
                    server_closed = true;
                    local_server.close();
                    resolve({ result: 'ERROR', message: 'Google sign-in timed out' });
                }
            }, 120000);
        });
    });

    ipcMain.handle('auth:storeToken', async function(event, token_data)
    {
        if (!token_data) return { result: 'ERROR', message: 'missing token_data parameter' };
        if (typeof token_data != 'string') return { result: 'ERROR', message: 'token_data must be a string' };

        const store_result = credential_store_module.storeCredential('firebase_refresh_token', token_data);
        return store_result;
    });

    ipcMain.handle('auth:clearToken', async function(event)
    {
        const exists_check = credential_store_module.checkCredentialExists('firebase_refresh_token');
        if (exists_check['result'] != 'SUCCESS') return exists_check;

        if (!exists_check['exists'])
        {
            return { result: 'SUCCESS' };
        }

        const delete_result = credential_store_module.deleteCredential('firebase_refresh_token');
        return delete_result;
    });

    ipcMain.handle('auth:getToken', async function(event)
    {
        const exists_check = credential_store_module.checkCredentialExists('firebase_refresh_token');
        if (exists_check['result'] != 'SUCCESS') return exists_check;

        if (!exists_check['exists'])
        {
            const not_found = {};
            not_found['result'] = 'SUCCESS';
            not_found['value'] = null;
            return not_found;
        }

        const retrieve_result = credential_store_module.retrieveCredential('firebase_refresh_token');
        return retrieve_result;
    });

    ipcMain.handle('auth:lock', async function(event)
    {
        app_locked = true;

        const lock_result = {};
        lock_result['result'] = 'SUCCESS';
        return lock_result;
    });

    ipcMain.handle('auth:unlock', async function(event)
    {
        app_locked = false;

        const unlock_result = {};
        unlock_result['result'] = 'SUCCESS';
        return unlock_result;
    });

    ipcMain.handle('auth:isLocked', async function(event)
    {
        const status_result = {};
        status_result['result'] = 'SUCCESS';
        status_result['locked'] = app_locked;
        return status_result;
    });
}

function getAppLockState()
{
    return app_locked;
}

module.exports = {
    registerAuthHandlers: registerAuthHandlers,
    getAppLockState: getAppLockState
};
