const { Configuration, PlaidApi, PlaidEnvironments, Products, CountryCode } = require('plaid');

let plaid_client = null;

function initializePlaidClient()
{
    if (plaid_client) return plaid_client;

    const plaid_env = process.env['PLAID_ENV'] || 'sandbox';
    const client_id = process.env['PLAID_CLIENT_ID'] || '';
    const plaid_secret = process.env['PLAID_SECRET'] || '';

    const plaid_config = new Configuration({
        basePath: PlaidEnvironments[plaid_env],
        baseOptions: {
            headers: {
                'PLAID-CLIENT-ID': client_id,
                'PLAID-SECRET': plaid_secret
            }
        }
    });

    plaid_client = new PlaidApi(plaid_config);
    return plaid_client;
}

async function replyToCreateHostedLinkToken(req, res)
{
    if (!req['validated_user_id']) return res.json({ result: 'ERROR', message: 'unauthorized' });

    const user_id = req['validated_user_id'];
    if (!user_id) return res.json({ result: 'ERROR', message: 'missing user_id' });
    if (typeof user_id != 'string') return res.json({ result: 'ERROR', message: 'user_id must be a string' });

    const client_instance = initializePlaidClient();

    const link_request = {};
    link_request['user'] = { client_user_id: user_id };
    link_request['client_name'] = 'CashPulse';
    link_request['products'] = [Products.Transactions];
    link_request['country_codes'] = [CountryCode.Us];
    link_request['language'] = 'en';
    link_request['hosted_link'] = {};
    link_request['hosted_link']['url_lifetime_seconds'] = 600;
    link_request['hosted_link']['is_mobile_app'] = false;

    let link_response = null;
    let link_error = null;
    try { link_response = await client_instance.linkTokenCreate(link_request); }
    catch (e) { link_error = e; }

    if (link_error)
    {
        const error_message = link_error['response'] && link_error['response']['data']
            ? link_error['response']['data']['error_message'] || 'plaid link token creation failed'
            : 'plaid link token creation failed';
        return res.json({ result: 'ERROR', message: error_message });
    }

    if (!link_response || !link_response['data']) return res.json({ result: 'ERROR', message: 'empty plaid response' });

    const response_payload = {};
    response_payload['result'] = 'SUCCESS';
    response_payload['link_token'] = link_response['data']['link_token'];
    response_payload['hosted_link_url'] = link_response['data']['hosted_link_url'] || '';
    response_payload['expiration'] = link_response['data']['expiration'];
    return res.json(response_payload);
}

async function replyToPollLinkSession(req, res)
{
    if (!req['validated_user_id']) return res.json({ result: 'ERROR', message: 'unauthorized' });
    if (!req.body) return res.json({ result: 'ERROR', message: 'missing request body' });
    if (!req.body['link_token']) return res.json({ result: 'ERROR', message: 'missing link_token parameter' });
    if (typeof req.body['link_token'] != 'string') return res.json({ result: 'ERROR', message: 'link_token must be a string' });

    const client_instance = initializePlaidClient();

    const get_request = {};
    get_request['link_token'] = req.body['link_token'];

    let get_response = null;
    let get_error = null;
    try { get_response = await client_instance.linkTokenGet(get_request); }
    catch (e) { get_error = e; }

    if (get_error)
    {
        const error_message = get_error['response'] && get_error['response']['data']
            ? get_error['response']['data']['error_message'] || 'plaid link token get failed'
            : 'plaid link token get failed';
        return res.json({ result: 'ERROR', message: error_message });
    }

    if (!get_response || !get_response['data']) return res.json({ result: 'ERROR', message: 'empty plaid response' });

    const link_data = get_response['data'];
    const link_sessions = link_data['link_sessions'] || [];

    const response_payload = {};
    response_payload['result'] = 'SUCCESS';
    response_payload['status'] = 'waiting';
    response_payload['public_token'] = null;

    if (link_sessions.length == 0)
    {
        return res.json(response_payload);
    }

    const latest_session = link_sessions[link_sessions.length - 1];
    const finished_at = latest_session['finished_at'] || null;

    if (!finished_at)
    {
        response_payload['status'] = 'in_progress';
        return res.json(response_payload);
    }

    const session_results = latest_session['results'] || {};
    const item_add_results = session_results['item_add_results'] || [];

    if (item_add_results.length > 0)
    {
        response_payload['status'] = 'connected';
        response_payload['public_token'] = item_add_results[0]['public_token'] || null;
        return res.json(response_payload);
    }

    const exit_data = latest_session['exit'] || null;
    if (exit_data)
    {
        response_payload['status'] = 'failed';
        return res.json(response_payload);
    }

    response_payload['status'] = 'finished_no_accounts';
    return res.json(response_payload);
}

async function replyToCreateLinkToken(req, res)
{
    if (!req['validated_user_id']) return res.json({ result: 'ERROR', message: 'unauthorized' });

    const user_id = req['validated_user_id'];
    if (!user_id) return res.json({ result: 'ERROR', message: 'missing user_id' });
    if (typeof user_id != 'string') return res.json({ result: 'ERROR', message: 'user_id must be a string' });

    const client_instance = initializePlaidClient();

    const link_request = {};
    link_request['user'] = { client_user_id: user_id };
    link_request['client_name'] = 'CashPulse';
    link_request['products'] = [Products.Transactions];
    link_request['country_codes'] = [CountryCode.Us];
    link_request['language'] = 'en';

    let link_response = null;
    let link_error = null;
    try { link_response = await client_instance.linkTokenCreate(link_request); }
    catch (e) { link_error = e; }

    if (link_error)
    {
        const error_message = link_error['response'] && link_error['response']['data']
            ? link_error['response']['data']['error_message'] || 'plaid link token creation failed'
            : 'plaid link token creation failed';
        return res.json({ result: 'ERROR', message: error_message });
    }

    if (!link_response || !link_response['data']) return res.json({ result: 'ERROR', message: 'empty plaid response' });

    const response_payload = {};
    response_payload['result'] = 'SUCCESS';
    response_payload['link_token'] = link_response['data']['link_token'];
    response_payload['expiration'] = link_response['data']['expiration'];
    return res.json(response_payload);
}

async function replyToExchangeToken(req, res)
{
    if (!req['validated_user_id']) return res.json({ result: 'ERROR', message: 'unauthorized' });
    if (!req.body) return res.json({ result: 'ERROR', message: 'missing request body' });
    if (!req.body['public_token']) return res.json({ result: 'ERROR', message: 'missing public_token parameter' });
    if (typeof req.body['public_token'] != 'string') return res.json({ result: 'ERROR', message: 'public_token must be a string' });

    const client_instance = initializePlaidClient();

    const exchange_request = {};
    exchange_request['public_token'] = req.body['public_token'];

    let exchange_response = null;
    let exchange_error = null;
    try { exchange_response = await client_instance.itemPublicTokenExchange(exchange_request); }
    catch (e) { exchange_error = e; }

    if (exchange_error)
    {
        const error_message = exchange_error['response'] && exchange_error['response']['data']
            ? exchange_error['response']['data']['error_message'] || 'plaid token exchange failed'
            : 'plaid token exchange failed';
        return res.json({ result: 'ERROR', message: error_message });
    }

    if (!exchange_response || !exchange_response['data']) return res.json({ result: 'ERROR', message: 'empty plaid response' });

    const response_payload = {};
    response_payload['result'] = 'SUCCESS';
    response_payload['access_token'] = exchange_response['data']['access_token'];
    response_payload['item_id'] = exchange_response['data']['item_id'];
    return res.json(response_payload);
}

async function replyToGetTransactions(req, res)
{
    if (!req['validated_user_id']) return res.json({ result: 'ERROR', message: 'unauthorized' });
    if (!req.body) return res.json({ result: 'ERROR', message: 'missing request body' });
    if (!req.body['access_token']) return res.json({ result: 'ERROR', message: 'missing access_token parameter' });
    if (typeof req.body['access_token'] != 'string') return res.json({ result: 'ERROR', message: 'access_token must be a string' });

    const client_instance = initializePlaidClient();

    const sync_request = {};
    sync_request['access_token'] = req.body['access_token'];

    if (req.body['cursor'] && typeof req.body['cursor'] == 'string')
    {
        sync_request['cursor'] = req.body['cursor'];
    }

    let has_more = true;
    const all_added = [];
    const all_modified = [];
    const all_removed = [];
    let next_cursor = sync_request['cursor'] || '';

    while (has_more)
    {
        const page_request = {};
        page_request['access_token'] = sync_request['access_token'];
        if (next_cursor) page_request['cursor'] = next_cursor;

        let sync_response = null;
        let sync_error = null;
        try { sync_response = await client_instance.transactionsSync(page_request); }
        catch (e) { sync_error = e; }

        if (sync_error)
        {
            const error_message = sync_error['response'] && sync_error['response']['data']
                ? sync_error['response']['data']['error_message'] || 'plaid transaction sync failed'
                : 'plaid transaction sync failed';
            return res.json({ result: 'ERROR', message: error_message });
        }

        if (!sync_response || !sync_response['data']) return res.json({ result: 'ERROR', message: 'empty plaid response' });

        const response_data = sync_response['data'];

        for (const added_item of response_data['added'] || [])
        {
            all_added.push(added_item);
        }
        for (const modified_item of response_data['modified'] || [])
        {
            all_modified.push(modified_item);
        }
        for (const removed_item of response_data['removed'] || [])
        {
            all_removed.push(removed_item);
        }

        next_cursor = response_data['next_cursor'] || '';
        has_more = response_data['has_more'] || false;
    }

    const response_payload = {};
    response_payload['result'] = 'SUCCESS';
    response_payload['added'] = all_added;
    response_payload['modified'] = all_modified;
    response_payload['removed'] = all_removed;
    response_payload['next_cursor'] = next_cursor;
    return res.json(response_payload);
}

async function replyToGetBalances(req, res)
{
    if (!req['validated_user_id']) return res.json({ result: 'ERROR', message: 'unauthorized' });
    if (!req.body) return res.json({ result: 'ERROR', message: 'missing request body' });
    if (!req.body['access_token']) return res.json({ result: 'ERROR', message: 'missing access_token parameter' });
    if (typeof req.body['access_token'] != 'string') return res.json({ result: 'ERROR', message: 'access_token must be a string' });

    const client_instance = initializePlaidClient();

    const balance_request = {};
    balance_request['access_token'] = req.body['access_token'];

    let balance_response = null;
    let balance_error = null;
    try { balance_response = await client_instance.accountsBalanceGet(balance_request); }
    catch (e) { balance_error = e; }

    if (balance_error)
    {
        const error_message = balance_error['response'] && balance_error['response']['data']
            ? balance_error['response']['data']['error_message'] || 'plaid balance fetch failed'
            : 'plaid balance fetch failed';
        return res.json({ result: 'ERROR', message: error_message });
    }

    if (!balance_response || !balance_response['data']) return res.json({ result: 'ERROR', message: 'empty plaid response' });

    const account_list = [];
    for (const account_item of balance_response['data']['accounts'] || [])
    {
        const formatted_account = {};
        formatted_account['account_id'] = account_item['account_id'];
        formatted_account['name'] = account_item['name'];
        formatted_account['official_name'] = account_item['official_name'] || '';
        formatted_account['type'] = account_item['type'];
        formatted_account['subtype'] = account_item['subtype'];
        formatted_account['mask'] = account_item['mask'] || '';
        formatted_account['current_balance'] = account_item['balances'] ? account_item['balances']['current'] : null;
        formatted_account['available_balance'] = account_item['balances'] ? account_item['balances']['available'] : null;
        account_list.push(formatted_account);
    }

    const response_payload = {};
    response_payload['result'] = 'SUCCESS';
    response_payload['accounts'] = account_list;
    response_payload['item_id'] = balance_response['data']['item'] ? balance_response['data']['item']['item_id'] : '';
    response_payload['institution_id'] = balance_response['data']['item'] ? balance_response['data']['item']['institution_id'] : '';
    return res.json(response_payload);
}

async function replyToGetLiabilities(req, res)
{
    if (!req['validated_user_id']) return res.json({ result: 'ERROR', message: 'unauthorized' });
    if (!req.body) return res.json({ result: 'ERROR', message: 'missing request body' });
    if (!req.body['access_token']) return res.json({ result: 'ERROR', message: 'missing access_token parameter' });
    if (typeof req.body['access_token'] != 'string') return res.json({ result: 'ERROR', message: 'access_token must be a string' });

    const client_instance = initializePlaidClient();

    const liabilities_request = {};
    liabilities_request['access_token'] = req.body['access_token'];

    let liabilities_response = null;
    let liabilities_error = null;
    try { liabilities_response = await client_instance.liabilitiesGet(liabilities_request); }
    catch (e) { liabilities_error = e; }

    if (liabilities_error)
    {
        const error_message = liabilities_error['response'] && liabilities_error['response']['data']
            ? liabilities_error['response']['data']['error_message'] || 'plaid liabilities fetch failed'
            : 'plaid liabilities fetch failed';
        return res.json({ result: 'ERROR', message: error_message });
    }

    if (!liabilities_response || !liabilities_response['data']) return res.json({ result: 'ERROR', message: 'empty plaid response' });

    const credit_items = liabilities_response['data']['liabilities']
        ? liabilities_response['data']['liabilities']['credit'] || []
        : [];

    const credit_liabilities = [];
    for (const credit_item of credit_items)
    {
        const liability_entry = {};
        liability_entry['account_id'] = credit_item['account_id'] || '';
        liability_entry['last_statement_balance'] = credit_item['last_statement_balance'] || null;
        liability_entry['last_statement_issue_date'] = credit_item['last_statement_issue_date'] || null;
        liability_entry['minimum_payment_amount'] = credit_item['minimum_payment_amount'] || null;
        liability_entry['next_payment_due_date'] = credit_item['next_payment_due_date'] || null;
        credit_liabilities.push(liability_entry);
    }

    const response_payload = {};
    response_payload['result'] = 'SUCCESS';
    response_payload['credit_liabilities'] = credit_liabilities;
    return res.json(response_payload);
}

async function replyToGetInstitutionName(req, res)
{
    if (!req['validated_user_id']) return res.json({ result: 'ERROR', message: 'unauthorized' });
    if (!req.body) return res.json({ result: 'ERROR', message: 'missing request body' });
    if (!req.body['institution_id']) return res.json({ result: 'ERROR', message: 'missing institution_id parameter' });
    if (typeof req.body['institution_id'] != 'string') return res.json({ result: 'ERROR', message: 'institution_id must be a string' });

    const client_instance = initializePlaidClient();

    const inst_request = {};
    inst_request['institution_id'] = req.body['institution_id'];
    inst_request['country_codes'] = [CountryCode.Us];

    let inst_response = null;
    let inst_error = null;
    try { inst_response = await client_instance.institutionsGetById(inst_request); }
    catch (e) { inst_error = e; }

    if (inst_error)
    {
        const error_message = inst_error['response'] && inst_error['response']['data']
            ? inst_error['response']['data']['error_message'] || 'institution lookup failed'
            : 'institution lookup failed';
        return res.json({ result: 'ERROR', message: error_message });
    }

    if (!inst_response || !inst_response['data']) return res.json({ result: 'ERROR', message: 'empty plaid response' });

    const institution_data = inst_response['data']['institution'] || {};
    const response_payload = {};
    response_payload['result'] = 'SUCCESS';
    response_payload['institution_name'] = institution_data['name'] || '';
    return res.json(response_payload);
}

function registerPlaidEndpoints(app_instance)
{
    app_instance.post('/plaid/createLinkToken', replyToCreateLinkToken);
    app_instance.post('/plaid/createHostedLinkToken', replyToCreateHostedLinkToken);
    app_instance.post('/plaid/pollLinkSession', replyToPollLinkSession);
    app_instance.post('/plaid/exchangeToken', replyToExchangeToken);
    app_instance.post('/plaid/getTransactions', replyToGetTransactions);
    app_instance.post('/plaid/getBalances', replyToGetBalances);
    app_instance.post('/plaid/getLiabilities', replyToGetLiabilities);
    app_instance.post('/plaid/getInstitutionName', replyToGetInstitutionName);
}

module.exports = registerPlaidEndpoints;
