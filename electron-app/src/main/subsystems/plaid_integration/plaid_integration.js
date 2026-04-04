const https = require('https');
const http = require('http');
const url_module = require('url');

function makeBackendRequest(backend_url, endpoint_path, request_body, auth_token)
{
    return new Promise(function(resolve)
    {
        if (!backend_url) { resolve({ result: 'ERROR', message: 'missing backend_url' }); return; }
        if (!endpoint_path) { resolve({ result: 'ERROR', message: 'missing endpoint_path' }); return; }
        if (!auth_token) { resolve({ result: 'ERROR', message: 'missing auth_token' }); return; }

        const parsed_url = new URL(backend_url + endpoint_path);
        const is_https = parsed_url.protocol == 'https:';
        const request_module = is_https ? https : http;

        const post_data = JSON.stringify(request_body || {});

        const request_options = {};
        request_options['hostname'] = parsed_url.hostname;
        request_options['port'] = parsed_url.port || (is_https ? 443 : 80);
        request_options['path'] = parsed_url.pathname;
        request_options['method'] = 'POST';
        request_options['headers'] = {};
        request_options['headers']['Content-Type'] = 'application/json';
        request_options['headers']['Content-Length'] = Buffer.byteLength(post_data);
        request_options['headers']['Authorization'] = 'Bearer ' + auth_token;

        const is_local_host = parsed_url.hostname == 'localhost' || parsed_url.hostname == '127.0.0.1';
        request_options['rejectUnauthorized'] = !is_local_host;

        const backend_request = request_module.request(request_options, function(backend_response)
        {
            let response_body = '';
            backend_response.on('data', function(chunk) { response_body = response_body + chunk; });
            backend_response.on('end', function()
            {
                let parsed_response = null;
                try { parsed_response = JSON.parse(response_body); } catch (e) { parsed_response = null; }

                if (!parsed_response)
                {
                    resolve({ result: 'ERROR', message: 'failed to parse backend response' });
                    return;
                }

                resolve(parsed_response);
            });
        });

        backend_request.on('error', function(request_error)
        {
            resolve({ result: 'ERROR', message: 'backend request failed: ' + request_error.message });
        });

        backend_request.write(post_data);
        backend_request.end();
    });
}

async function createProviderLinkToken(user_id, backend_url, auth_token)
{
    if (!user_id) return { result: 'ERROR', message: 'missing user_id parameter' };
    if (typeof user_id != 'string') return { result: 'ERROR', message: 'user_id must be a string' };
    if (!backend_url) return { result: 'ERROR', message: 'missing backend_url parameter' };
    if (!auth_token) return { result: 'ERROR', message: 'missing auth_token parameter' };

    const request_body = {};
    request_body['user_id'] = user_id;

    const response_data = await makeBackendRequest(backend_url, '/plaid/createLinkToken', request_body, auth_token);
    return response_data;
}

async function exchangeProviderToken(public_token, backend_url, auth_token)
{
    if (!public_token) return { result: 'ERROR', message: 'missing public_token parameter' };
    if (typeof public_token != 'string') return { result: 'ERROR', message: 'public_token must be a string' };
    if (!backend_url) return { result: 'ERROR', message: 'missing backend_url parameter' };
    if (!auth_token) return { result: 'ERROR', message: 'missing auth_token parameter' };

    const request_body = {};
    request_body['public_token'] = public_token;

    const response_data = await makeBackendRequest(backend_url, '/plaid/exchangeToken', request_body, auth_token);
    return response_data;
}

async function fetchProviderTransactions(access_token, cursor, backend_url, auth_token)
{
    if (!access_token) return { result: 'ERROR', message: 'missing access_token parameter' };
    if (typeof access_token != 'string') return { result: 'ERROR', message: 'access_token must be a string' };
    if (!backend_url) return { result: 'ERROR', message: 'missing backend_url parameter' };
    if (!auth_token) return { result: 'ERROR', message: 'missing auth_token parameter' };

    const request_body = {};
    request_body['access_token'] = access_token;
    if (cursor && typeof cursor == 'string')
    {
        request_body['cursor'] = cursor;
    }

    const response_data = await makeBackendRequest(backend_url, '/plaid/getTransactions', request_body, auth_token);
    return response_data;
}

async function fetchProviderBalances(access_token, backend_url, auth_token)
{
    if (!access_token) return { result: 'ERROR', message: 'missing access_token parameter' };
    if (typeof access_token != 'string') return { result: 'ERROR', message: 'access_token must be a string' };
    if (!backend_url) return { result: 'ERROR', message: 'missing backend_url parameter' };
    if (!auth_token) return { result: 'ERROR', message: 'missing auth_token parameter' };

    const request_body = {};
    request_body['access_token'] = access_token;

    const response_data = await makeBackendRequest(backend_url, '/plaid/getBalances', request_body, auth_token);
    return response_data;
}

async function fetchProviderLiabilities(access_token, backend_url, auth_token)
{
    if (!access_token) return { result: 'ERROR', message: 'missing access_token parameter' };
    if (typeof access_token != 'string') return { result: 'ERROR', message: 'access_token must be a string' };
    if (!backend_url) return { result: 'ERROR', message: 'missing backend_url parameter' };
    if (!auth_token) return { result: 'ERROR', message: 'missing auth_token parameter' };

    const request_body = {};
    request_body['access_token'] = access_token;

    const response_data = await makeBackendRequest(backend_url, '/plaid/getLiabilities', request_body, auth_token);
    return response_data;
}

async function linkNewAccount(public_token, credential_store, database_module, merchant_module, backend_url, auth_token)
{
    if (!public_token) return { result: 'ERROR', message: 'missing public_token parameter' };
    if (typeof public_token != 'string') return { result: 'ERROR', message: 'public_token must be a string' };
    if (!credential_store) return { result: 'ERROR', message: 'missing credential_store parameter' };
    if (!database_module) return { result: 'ERROR', message: 'missing database_module parameter' };
    if (!merchant_module) return { result: 'ERROR', message: 'missing merchant_module parameter' };
    if (!backend_url) return { result: 'ERROR', message: 'missing backend_url parameter' };
    if (!auth_token) return { result: 'ERROR', message: 'missing auth_token parameter' };

    const exchange_result = await exchangeProviderToken(public_token, backend_url, auth_token);
    if (exchange_result['result'] != 'SUCCESS') return exchange_result;

    const access_token = exchange_result['access_token'];
    const item_id = exchange_result['item_id'];

    const cred_key = 'plaid_access_token_' + item_id;
    const store_cred_result = credential_store.storeCredential(cred_key, access_token);
    if (store_cred_result['result'] != 'SUCCESS') return store_cred_result;

    const balance_result = await fetchProviderBalances(access_token, backend_url, auth_token);
    if (balance_result['result'] != 'SUCCESS') return balance_result;

    const institution_id = balance_result['institution_id'] || '';

    let institution_display_name = institution_id;
    if (institution_id)
    {
        const inst_name_result = await fetchInstitutionName(institution_id, backend_url, auth_token);
        if (inst_name_result['result'] == 'SUCCESS' && inst_name_result['institution_name'])
        {
            institution_display_name = inst_name_result['institution_name'];
        }
    }

    const inserted_accounts = [];

    for (const account_item of balance_result['accounts'] || [])
    {
        const account_type = account_item['type'] || '';
        const account_subtype = account_item['subtype'] || '';

        if (account_type != 'depository' && account_type != 'credit')
        {
            continue;
        }

        const display_type = account_subtype || account_type;

        const insert_sql = `
            INSERT INTO accounts (plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
        `;

        const insert_params = [
            account_item['account_id'],
            item_id,
            institution_display_name,
            account_item['official_name'] || account_item['name'] || 'Unknown Account',
            display_type,
            account_item['mask'] || '',
            account_item['current_balance'],
        ];

        const insert_result = database_module.runDatabaseExecute(insert_sql, insert_params);
        if (insert_result['result'] == 'SUCCESS')
        {
            inserted_accounts.push(account_item['account_id']);
        }
    }

    const sync_result = await performAccountSync(item_id, credential_store, database_module, merchant_module, backend_url, auth_token);

    const link_result = {};
    link_result['result'] = 'SUCCESS';
    link_result['item_id'] = item_id;
    link_result['accounts_linked'] = inserted_accounts.length;
    link_result['sync_result'] = sync_result;
    return link_result;
}

async function performAccountSync(item_id, credential_store, database_module, merchant_module, backend_url, auth_token)
{
    if (!item_id) return { result: 'ERROR', message: 'missing item_id parameter' };
    if (typeof item_id != 'string') return { result: 'ERROR', message: 'item_id must be a string' };
    if (!credential_store) return { result: 'ERROR', message: 'missing credential_store parameter' };
    if (!database_module) return { result: 'ERROR', message: 'missing database_module parameter' };
    if (!merchant_module) return { result: 'ERROR', message: 'missing merchant_module parameter' };
    if (!backend_url) return { result: 'ERROR', message: 'missing backend_url parameter' };
    if (!auth_token) return { result: 'ERROR', message: 'missing auth_token parameter' };

    const cred_key = 'plaid_access_token_' + item_id;
    const cred_result = credential_store.retrieveCredential(cred_key);
    if (cred_result['result'] != 'SUCCESS') return { result: 'ERROR', message: 'failed to retrieve access token for item ' + item_id };

    const access_token = cred_result['value'];

    const account_rows = database_module.runDatabaseQuery(
        'SELECT id, plaid_account_id FROM accounts WHERE plaid_item_id = ?',
        [item_id]
    );
    if (account_rows['result'] != 'SUCCESS') return account_rows;

    const account_map = {};
    for (const account_row of account_rows['data'])
    {
        account_map[account_row['plaid_account_id']] = account_row['id'];
    }

    let sync_cursor = '';
    const first_account_id = account_rows['data'].length > 0 ? account_rows['data'][0]['id'] : null;

    if (first_account_id)
    {
        const cursor_result = database_module.runDatabaseQuery(
            'SELECT sync_cursor FROM plaid_sync_state WHERE account_id = ?',
            [first_account_id]
        );
        if (cursor_result['result'] == 'SUCCESS' && cursor_result['data'].length > 0)
        {
            sync_cursor = cursor_result['data'][0]['sync_cursor'] || '';
        }
    }

    const transaction_result = await fetchProviderTransactions(access_token, sync_cursor, backend_url, auth_token);
    if (transaction_result['result'] != 'SUCCESS') return transaction_result;

    let added_count = 0;
    let modified_count = 0;
    let removed_count = 0;

    for (const added_tx of transaction_result['added'] || [])
    {
        const local_account_id = account_map[added_tx['account_id']];
        if (!local_account_id) continue;

        const raw_name = added_tx['name'] || '';
        const plaid_merchant = added_tx['merchant_name'] || '';
        const normalized_name = merchant_module.normalizeMerchantName(raw_name, plaid_merchant, database_module);

        const personal_finance_cat = added_tx['personal_finance_category'] || null;
        const legacy_category_list = added_tx['category'] || [];
        const category_string = formatPlaidCategory(personal_finance_cat, legacy_category_list);
        const subcategory_string = extractPlaidSubcategory(personal_finance_cat);

        const insert_tx_sql = `
            INSERT OR IGNORE INTO transactions
                   (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category, original_category, subcategory, is_pending, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        `;

        const insert_tx_params = [
            added_tx['transaction_id'],
            local_account_id,
            added_tx['date'] || '',
            added_tx['amount'] || 0,
            raw_name,
            normalized_name,
            category_string,
            category_string,
            subcategory_string,
            added_tx['pending'] ? 1 : 0
        ];

        const tx_insert_result = database_module.runDatabaseExecute(insert_tx_sql, insert_tx_params);
        if (tx_insert_result['result'] == 'SUCCESS' && tx_insert_result['changes'] > 0)
        {
            added_count = added_count + 1;
        }
    }

    for (const modified_tx of transaction_result['modified'] || [])
    {
        const local_account_id = account_map[modified_tx['account_id']];
        if (!local_account_id) continue;

        const raw_name = modified_tx['name'] || '';
        const plaid_merchant = modified_tx['merchant_name'] || '';
        const normalized_name = merchant_module.normalizeMerchantName(raw_name, plaid_merchant, database_module);

        const personal_finance_cat_mod = modified_tx['personal_finance_category'] || null;
        const legacy_category_list_mod = modified_tx['category'] || [];
        const category_string = formatPlaidCategory(personal_finance_cat_mod, legacy_category_list_mod);
        const subcategory_string = extractPlaidSubcategory(personal_finance_cat_mod);

        const update_tx_sql = `
            UPDATE transactions
               SET date = ?,
                   amount = ?,
                   raw_merchant_name = ?,
                   normalized_merchant_name = ?,
                   category = CASE WHEN category != original_category THEN category ELSE ? END,
                   original_category = ?,
                   subcategory = ?,
                   is_pending = ?,
                   updated_at = datetime('now')
             WHERE plaid_transaction_id = ?
        `;

        const update_tx_params = [
            modified_tx['date'] || '',
            modified_tx['amount'] || 0,
            raw_name,
            normalized_name,
            category_string,
            category_string,
            subcategory_string,
            modified_tx['pending'] ? 1 : 0,
            modified_tx['transaction_id']
        ];

        const tx_update_result = database_module.runDatabaseExecute(update_tx_sql, update_tx_params);
        if (tx_update_result['result'] == 'SUCCESS' && tx_update_result['changes'] > 0)
        {
            modified_count = modified_count + 1;
        }
    }

    for (const removed_tx of transaction_result['removed'] || [])
    {
        const remove_id = removed_tx['transaction_id'];
        if (!remove_id) continue;

        const delete_tx_sql = 'DELETE FROM transactions WHERE plaid_transaction_id = ?';
        const tx_delete_result = database_module.runDatabaseExecute(delete_tx_sql, [remove_id]);
        if (tx_delete_result['result'] == 'SUCCESS' && tx_delete_result['changes'] > 0)
        {
            removed_count = removed_count + 1;
        }
    }

    const new_cursor = transaction_result['next_cursor'] || '';

    for (const account_row of account_rows['data'])
    {
        const local_id = account_row['id'];
        const count_result = database_module.runDatabaseQuery(
            'SELECT COUNT(*) as tx_count FROM transactions WHERE account_id = ?',
            [local_id]
        );
        const tx_count = (count_result['result'] == 'SUCCESS' && count_result['data'].length > 0)
            ? count_result['data'][0]['tx_count']
            : 0;

        const upsert_sync_sql = `
            INSERT INTO plaid_sync_state (account_id, sync_cursor, last_sync_at, transaction_count, updated_at)
                 VALUES (?, ?, datetime('now'), ?, datetime('now'))
            ON CONFLICT(account_id)
            DO UPDATE SET sync_cursor = excluded.sync_cursor,
                          last_sync_at = excluded.last_sync_at,
                          transaction_count = excluded.transaction_count,
                          updated_at = excluded.updated_at
        `;

        database_module.runDatabaseExecute(upsert_sync_sql, [local_id, new_cursor, tx_count]);
    }

    const balance_result = await fetchProviderBalances(access_token, backend_url, auth_token);
    if (balance_result['result'] == 'SUCCESS')
    {
        for (const balance_account of balance_result['accounts'] || [])
        {
            const update_balance_sql = `
                UPDATE accounts
                   SET current_balance = ?,
                       updated_at = datetime('now')
                 WHERE plaid_account_id = ?
            `;
            database_module.runDatabaseExecute(update_balance_sql, [
                balance_account['current_balance'],
                balance_account['account_id']
            ]);
        }
    }

    const liabilities_result = await fetchProviderLiabilities(access_token, backend_url, auth_token);
    if (liabilities_result['result'] == 'SUCCESS')
    {
        for (const liability_item of liabilities_result['credit_liabilities'] || [])
        {
            const local_acct_id = account_map[liability_item['account_id']];
            if (!local_acct_id) continue;

            const stmt_balance = liability_item['last_statement_balance'];
            const stmt_date = liability_item['last_statement_issue_date'];
            const min_payment = liability_item['minimum_payment_amount'];
            const due_date = liability_item['next_payment_due_date'];

            database_module.runDatabaseExecute(
                `UPDATE accounts
                    SET last_statement_balance = ?,
                        last_statement_issue_date = ?,
                        minimum_payment_amount = ?,
                        next_payment_due_date = ?,
                        updated_at = datetime('now')
                  WHERE id = ?`,
                [stmt_balance, stmt_date, min_payment, due_date, local_acct_id]
            );

            if (stmt_date && stmt_balance != null)
            {
                database_module.runDatabaseExecute(
                    `INSERT OR REPLACE INTO statement_history
                         (account_id, statement_balance, statement_issue_date, minimum_payment, due_date)
                     VALUES (?, ?, ?, ?, ?)`,
                    [local_acct_id, stmt_balance, stmt_date, min_payment, due_date]
                );
            }
        }
    }

    const sync_result = {};
    sync_result['result'] = 'SUCCESS';
    sync_result['added'] = added_count;
    sync_result['modified'] = modified_count;
    sync_result['removed'] = removed_count;
    sync_result['cursor'] = new_cursor;
    return sync_result;
}

async function syncAllLinkedAccounts(credential_store, database_module, merchant_module, backend_url, auth_token)
{
    if (!credential_store) return { result: 'ERROR', message: 'missing credential_store parameter' };
    if (!database_module) return { result: 'ERROR', message: 'missing database_module parameter' };
    if (!merchant_module) return { result: 'ERROR', message: 'missing merchant_module parameter' };
    if (!backend_url) return { result: 'ERROR', message: 'missing backend_url parameter' };
    if (!auth_token) return { result: 'ERROR', message: 'missing auth_token parameter' };

    const item_query = database_module.runDatabaseQuery(
        'SELECT DISTINCT plaid_item_id FROM accounts WHERE plaid_item_id IS NOT NULL',
        []
    );

    if (item_query['result'] != 'SUCCESS') return item_query;

    const sync_results = [];
    for (const item_row of item_query['data'])
    {
        const item_id = item_row['plaid_item_id'];
        const item_sync = await performAccountSync(item_id, credential_store, database_module, merchant_module, backend_url, auth_token);
        sync_results.push({ item_id: item_id, result: item_sync });
    }

    const all_result = {};
    all_result['result'] = 'SUCCESS';
    all_result['synced_items'] = sync_results.length;
    all_result['details'] = sync_results;
    return all_result;
}

async function unlinkAccount(account_id, credential_store, database_module)
{
    if (!account_id) return { result: 'ERROR', message: 'missing account_id parameter' };
    if (typeof account_id != 'number') return { result: 'ERROR', message: 'account_id must be a number' };
    if (!credential_store) return { result: 'ERROR', message: 'missing credential_store parameter' };
    if (!database_module) return { result: 'ERROR', message: 'missing database_module parameter' };

    const account_query = database_module.runDatabaseQuery(
        'SELECT plaid_item_id FROM accounts WHERE id = ?',
        [account_id]
    );

    if (account_query['result'] != 'SUCCESS') return account_query;
    if (account_query['data'].length == 0) return { result: 'ERROR', message: 'account not found' };

    const item_id = account_query['data'][0]['plaid_item_id'];

    database_module.runDatabaseExecute(
        'DELETE FROM transactions WHERE account_id = ?',
        [account_id]
    );

    database_module.runDatabaseExecute(
        'DELETE FROM plaid_sync_state WHERE account_id = ?',
        [account_id]
    );

    database_module.runDatabaseExecute(
        'DELETE FROM accounts WHERE id = ?',
        [account_id]
    );

    const remaining_query = database_module.runDatabaseQuery(
        'SELECT COUNT(*) as remaining FROM accounts WHERE plaid_item_id = ?',
        [item_id]
    );

    let remaining_count = 0;
    if (remaining_query['result'] == 'SUCCESS' && remaining_query['data'].length > 0)
    {
        remaining_count = remaining_query['data'][0]['remaining'];
    }

    if (remaining_count == 0 && item_id)
    {
        const cred_key = 'plaid_access_token_' + item_id;
        const cred_exists = credential_store.checkCredentialExists(cred_key);
        if (cred_exists['result'] == 'SUCCESS' && cred_exists['exists'])
        {
            credential_store.deleteCredential(cred_key);
        }
    }

    const unlink_result = {};
    unlink_result['result'] = 'SUCCESS';
    return unlink_result;
}

async function fetchInstitutionName(institution_id, backend_url, auth_token)
{
    if (!institution_id) return { result: 'ERROR', message: 'missing institution_id parameter' };
    if (typeof institution_id != 'string') return { result: 'ERROR', message: 'institution_id must be a string' };
    if (!backend_url) return { result: 'ERROR', message: 'missing backend_url parameter' };
    if (!auth_token) return { result: 'ERROR', message: 'missing auth_token parameter' };

    const request_body = {};
    request_body['institution_id'] = institution_id;

    const response_data = await makeBackendRequest(backend_url, '/plaid/getInstitutionName', request_body, auth_token);
    return response_data;
}

function formatPlaidCategory(personal_finance_category, legacy_category_array)
{
    if (personal_finance_category && personal_finance_category['primary'])
    {
        const primary_raw = personal_finance_category['primary'];
        const words = primary_raw.split('_');
        const formatted_words = [];
        for (const word_item of words)
        {
            if (word_item == 'AND') { formatted_words.push('&'); continue; }
            const lower_word = word_item.toLowerCase();
            const capitalized = lower_word.charAt(0).toUpperCase() + lower_word.slice(1);
            formatted_words.push(capitalized);
        }
        return formatted_words.join(' ');
    }

    if (legacy_category_array && legacy_category_array.length > 0)
    {
        return legacy_category_array[legacy_category_array.length - 1];
    }

    return '';
}

function extractPlaidSubcategory(personal_finance_category)
{
    if (!personal_finance_category) return '';
    if (!personal_finance_category['detailed']) return '';

    const detailed_raw = personal_finance_category['detailed'];
    const words = detailed_raw.split('_');
    const formatted_words = [];
    for (const word_item of words)
    {
        if (word_item == 'AND') { formatted_words.push('&'); continue; }
        const lower_word = word_item.toLowerCase();
        const capitalized = lower_word.charAt(0).toUpperCase() + lower_word.slice(1);
        formatted_words.push(capitalized);
    }
    return formatted_words.join(' ');
}

async function backfillInstitutionNames(database_module, backend_url, auth_token)
{
    if (!database_module) return { result: 'ERROR', message: 'missing database_module parameter' };
    if (!backend_url) return { result: 'ERROR', message: 'missing backend_url parameter' };
    if (!auth_token) return { result: 'ERROR', message: 'missing auth_token parameter' };

    const accounts_query = database_module.runDatabaseQuery(
        'SELECT DISTINCT institution_name FROM accounts WHERE institution_name IS NOT NULL',
        []
    );
    if (accounts_query['result'] != 'SUCCESS') return accounts_query;

    let updated_count = 0;
    for (const row_item of accounts_query['data'])
    {
        const current_name = row_item['institution_name'] || '';
        if (!current_name.startsWith('ins_')) continue;

        const inst_result = await fetchInstitutionName(current_name, backend_url, auth_token);
        if (inst_result['result'] != 'SUCCESS') continue;
        if (!inst_result['institution_name']) continue;

        database_module.runDatabaseExecute(
            'UPDATE accounts SET institution_name = ?, updated_at = datetime(\'now\') WHERE institution_name = ?',
            [inst_result['institution_name'], current_name]
        );
        updated_count = updated_count + 1;
    }

    const backfill_result = {};
    backfill_result['result'] = 'SUCCESS';
    backfill_result['updated_institutions'] = updated_count;
    return backfill_result;
}

async function resetSyncCursors(database_module)
{
    if (!database_module) return { result: 'ERROR', message: 'missing database_module parameter' };

    database_module.runDatabaseExecute(
        "UPDATE plaid_sync_state SET sync_cursor = '', updated_at = datetime('now')",
        []
    );

    return { result: 'SUCCESS' };
}

async function createHostedLinkToken(user_id, backend_url, auth_token)
{
    if (!user_id) return { result: 'ERROR', message: 'missing user_id parameter' };
    if (typeof user_id != 'string') return { result: 'ERROR', message: 'user_id must be a string' };
    if (!backend_url) return { result: 'ERROR', message: 'missing backend_url parameter' };
    if (!auth_token) return { result: 'ERROR', message: 'missing auth_token parameter' };

    const request_body = {};
    request_body['user_id'] = user_id;

    const response_data = await makeBackendRequest(backend_url, '/plaid/createHostedLinkToken', request_body, auth_token);
    return response_data;
}

async function pollHostedLinkSession(link_token, backend_url, auth_token)
{
    if (!link_token) return { result: 'ERROR', message: 'missing link_token parameter' };
    if (typeof link_token != 'string') return { result: 'ERROR', message: 'link_token must be a string' };
    if (!backend_url) return { result: 'ERROR', message: 'missing backend_url parameter' };
    if (!auth_token) return { result: 'ERROR', message: 'missing auth_token parameter' };

    const request_body = {};
    request_body['link_token'] = link_token;

    const response_data = await makeBackendRequest(backend_url, '/plaid/pollLinkSession', request_body, auth_token);
    return response_data;
}

module.exports = {
    createProviderLinkToken: createProviderLinkToken,
    exchangeProviderToken: exchangeProviderToken,
    fetchProviderTransactions: fetchProviderTransactions,
    fetchProviderBalances: fetchProviderBalances,
    fetchProviderLiabilities: fetchProviderLiabilities,
    linkNewAccount: linkNewAccount,
    performAccountSync: performAccountSync,
    syncAllLinkedAccounts: syncAllLinkedAccounts,
    unlinkAccount: unlinkAccount,
    makeBackendRequest: makeBackendRequest,
    createHostedLinkToken: createHostedLinkToken,
    pollHostedLinkSession: pollHostedLinkSession,
    fetchInstitutionName: fetchInstitutionName,
    backfillInstitutionNames: backfillInstitutionNames,
    resetSyncCursors: resetSyncCursors,
    formatPlaidCategory: formatPlaidCategory,
    extractPlaidSubcategory: extractPlaidSubcategory
};
