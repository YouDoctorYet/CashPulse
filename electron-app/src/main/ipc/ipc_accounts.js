const { ipcMain, shell } = require('electron');

function registerAccountHandlers(database_module, credential_store, plaid_module, merchant_module, config_ref, recurring_detector)
{
    ipcMain.handle('accounts:getLinked', async function(event)
    {
        const query_result = database_module.runDatabaseQuery(
            `SELECT a.id, a.plaid_account_id, a.plaid_item_id, a.institution_name,
                    a.account_name, a.account_type, a.account_mask, a.current_balance,
                    a.custom_display_name, a.created_at, a.updated_at,
                    ps.last_sync_at, ps.transaction_count
               FROM accounts a
          LEFT JOIN plaid_sync_state ps ON ps.account_id = a.id
           ORDER BY a.institution_name, a.account_name`,
            []
        );

        if (query_result['result'] != 'SUCCESS')
        {
            return { result: 'ERROR', message: query_result['message'] };
        }

        const response_payload = {};
        response_payload['result'] = 'SUCCESS';
        response_payload['data'] = query_result['data'];
        return response_payload;
    });

    ipcMain.handle('accounts:getLinkToken', async function(event, user_id)
    {
        if (!user_id) return { result: 'ERROR', message: 'missing user_id parameter' };
        if (typeof user_id != 'string') return { result: 'ERROR', message: 'user_id must be a string' };

        const backend_url = config_ref['backend_url'] || '';
        const auth_token = config_ref['auth_token'] || '';

        if (!backend_url) return { result: 'ERROR', message: 'backend_url not configured' };
        if (!auth_token) return { result: 'ERROR', message: 'no auth token available' };

        const link_result = await plaid_module.createProviderLinkToken(user_id, backend_url, auth_token);
        return link_result;
    });

    ipcMain.handle('accounts:startHostedLink', async function(event, user_id)
    {
        if (!user_id) return { result: 'ERROR', message: 'missing user_id parameter' };
        if (typeof user_id != 'string') return { result: 'ERROR', message: 'user_id must be a string' };

        const backend_url = config_ref['backend_url'] || '';
        const auth_token = config_ref['auth_token'] || '';

        if (!backend_url) return { result: 'ERROR', message: 'backend_url not configured' };
        if (!auth_token) return { result: 'ERROR', message: 'no auth token available' };

        const hosted_result = await plaid_module.createHostedLinkToken(user_id, backend_url, auth_token);
        if (hosted_result['result'] != 'SUCCESS') return hosted_result;

        const hosted_link_url = hosted_result['hosted_link_url'];
        const link_token = hosted_result['link_token'];

        if (!hosted_link_url) return { result: 'ERROR', message: 'no hosted link URL returned' };

        shell.openExternal(hosted_link_url);

        const max_poll_attempts = 120;
        const poll_interval_ms = 3000;
        let poll_count = 0;

        while (poll_count < max_poll_attempts)
        {
            await new Promise(function(resolve) { setTimeout(resolve, poll_interval_ms); });
            poll_count = poll_count + 1;

            const current_auth = config_ref['auth_token'] || '';
            if (!current_auth) return { result: 'ERROR', message: 'auth token expired during linking' };

            const poll_result = await plaid_module.pollHostedLinkSession(link_token, backend_url, current_auth);

            if (poll_result['result'] != 'SUCCESS') continue;

            const session_status = poll_result['status'];

            if (session_status == 'connected')
            {
                const public_token = poll_result['public_token'];
                if (!public_token) return { result: 'ERROR', message: 'connected but no public token returned' };

                const link_result = await plaid_module.linkNewAccount(
                    public_token,
                    credential_store,
                    database_module,
                    merchant_module,
                    backend_url,
                    current_auth
                );

                return link_result;
            }

            if (session_status == 'failed' || session_status == 'expired' || session_status == 'finished_no_accounts')
            {
                return { result: 'ERROR', message: 'bank linking ' + session_status };
            }
        }

        return { result: 'ERROR', message: 'bank linking timed out (6 minutes). Please try again.' };
    });

    ipcMain.handle('accounts:exchangeToken', async function(event, public_token)
    {
        if (!public_token) return { result: 'ERROR', message: 'missing public_token parameter' };
        if (typeof public_token != 'string') return { result: 'ERROR', message: 'public_token must be a string' };

        const backend_url = config_ref['backend_url'] || '';
        const auth_token = config_ref['auth_token'] || '';

        if (!backend_url) return { result: 'ERROR', message: 'backend_url not configured' };
        if (!auth_token) return { result: 'ERROR', message: 'no auth token available' };

        const link_result = await plaid_module.linkNewAccount(
            public_token,
            credential_store,
            database_module,
            merchant_module,
            backend_url,
            auth_token
        );

        return link_result;
    });

    ipcMain.handle('accounts:unlinkAccount', async function(event, account_id)
    {
        if (!account_id) return { result: 'ERROR', message: 'missing account_id parameter' };
        if (typeof account_id != 'number') return { result: 'ERROR', message: 'account_id must be a number' };

        const unlink_result = await plaid_module.unlinkAccount(account_id, credential_store, database_module);
        return unlink_result;
    });

    ipcMain.handle('accounts:syncAll', async function(event)
    {
        const backend_url = config_ref['backend_url'] || '';
        const auth_token = config_ref['auth_token'] || '';

        if (!backend_url) return { result: 'ERROR', message: 'backend_url not configured' };
        if (!auth_token) return { result: 'ERROR', message: 'no auth token available' };

        const sync_result = await plaid_module.syncAllLinkedAccounts(
            credential_store,
            database_module,
            merchant_module,
            backend_url,
            auth_token
        );

        return sync_result;
    });

    ipcMain.handle('accounts:getTransactions', async function(event, filter_params)
    {
        if (!filter_params) return { result: 'ERROR', message: 'missing filter_params parameter' };
        if (typeof filter_params != 'object') return { result: 'ERROR', message: 'filter_params must be an object' };

        let where_clauses = [];
        let query_params = [];

        if (filter_params['account_id'])
        {
            where_clauses.push('t.account_id = ?');
            query_params.push(filter_params['account_id']);
        }

        if (filter_params['start_date'])
        {
            where_clauses.push('t.date >= ?');
            query_params.push(filter_params['start_date']);
        }

        if (filter_params['end_date'])
        {
            where_clauses.push('t.date <= ?');
            query_params.push(filter_params['end_date']);
        }

        if (filter_params['category'])
        {
            where_clauses.push('t.category = ?');
            query_params.push(filter_params['category']);
        }

        if (filter_params['merchant'])
        {
            where_clauses.push('t.normalized_merchant_name = ?');
            query_params.push(filter_params['merchant']);
        }

        let where_string = '';
        if (where_clauses.length > 0)
        {
            where_string = ' WHERE ' + where_clauses.join(' AND ');
        }

        const transaction_sql = `
            SELECT t.id, t.plaid_transaction_id, t.account_id, t.date, t.amount,
                   t.raw_merchant_name, t.normalized_merchant_name, t.category,
                   t.original_category, t.is_pending,
                   a.account_name, a.institution_name, a.account_type
              FROM transactions t
              JOIN accounts a ON a.id = t.account_id
        ` + where_string + `
          ORDER BY t.date DESC, t.id DESC
        `;

        const query_result = database_module.runDatabaseQuery(transaction_sql, query_params);

        if (query_result['result'] != 'SUCCESS')
        {
            return { result: 'ERROR', message: query_result['message'] };
        }

        for (let i = 0; i < query_result['data'].length; i++)
        {
            query_result['data'][i]['normalized_merchant_name'] = merchant_module.cleanBankDescription(
                query_result['data'][i]['normalized_merchant_name']
            );
        }

        const response_payload = {};
        response_payload['result'] = 'SUCCESS';
        response_payload['data'] = query_result['data'];
        return response_payload;
    });

    ipcMain.handle('accounts:backfillData', async function(event)
    {
        const backend_url = config_ref['backend_url'] || '';
        const auth_token = config_ref['auth_token'] || '';

        if (!backend_url) return { result: 'ERROR', message: 'backend_url not configured' };
        if (!auth_token) return { result: 'ERROR', message: 'no auth token available' };

        const inst_result = await plaid_module.backfillInstitutionNames(database_module, backend_url, auth_token);

        const cursor_result = await plaid_module.resetSyncCursors(database_module);

        const sync_result = await plaid_module.syncAllLinkedAccounts(
            credential_store,
            database_module,
            merchant_module,
            backend_url,
            auth_token
        );

        const backfill_result = {};
        backfill_result['result'] = 'SUCCESS';
        backfill_result['institution_backfill'] = inst_result;
        backfill_result['sync_result'] = sync_result;
        return backfill_result;
    });

    ipcMain.handle('accounts:updateDisplayName', async function(event, account_id, display_name)
    {
        if (!account_id) return { result: 'ERROR', message: 'missing account_id parameter' };
        if (typeof account_id != 'number') return { result: 'ERROR', message: 'account_id must be a number' };
        if (!display_name) return { result: 'ERROR', message: 'missing display_name parameter' };
        if (typeof display_name != 'string') return { result: 'ERROR', message: 'display_name must be a string' };

        const update_result = database_module.runDatabaseExecute(
            "UPDATE accounts SET custom_display_name = ?, updated_at = datetime('now') WHERE id = ?",
            [display_name, account_id]
        );

        return update_result;
    });

    ipcMain.handle('accounts:updateAuthToken', async function(event, new_token)
    {
        if (!new_token) return { result: 'ERROR', message: 'missing new_token parameter' };
        if (typeof new_token != 'string') return { result: 'ERROR', message: 'new_token must be a string' };

        config_ref['auth_token'] = new_token;

        return { result: 'SUCCESS' };
    });
}

module.exports = registerAccountHandlers;
