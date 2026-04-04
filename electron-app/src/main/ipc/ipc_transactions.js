const { ipcMain } = require('electron');
const merchant_normalizer = require('../modules/merchant_normalizer/merchant_normalizer.js');

function buildSpendingFilterConditions(filter_params)
{
    const where_clauses = [];
    const query_params = [];

    where_clauses.push('t.amount > 0');
    where_clauses.push('t.is_pending = 0');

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

    if (filter_params['account_id'])
    {
        where_clauses.push('t.account_id = ?');
        query_params.push(filter_params['account_id']);
    }

    const filter_result = {};
    filter_result['where_string'] = 'WHERE ' + where_clauses.join(' AND ');
    filter_result['params_array'] = query_params;
    return filter_result;
}

function registerTransactionHandlers(database_module, merchant_module)
{
    ipcMain.handle('transactions:getSpendingByCategory', async function(event, filter_params)
    {
        if (!filter_params) return { result: 'ERROR', message: 'missing filter_params parameter' };
        if (typeof filter_params != 'object') return { result: 'ERROR', message: 'filter_params must be an object' };

        const filter_data = buildSpendingFilterConditions(filter_params);

        const category_sql = `
            SELECT t.category,
                   SUM(t.amount) AS total_amount,
                   COUNT(*) AS transaction_count
              FROM transactions t
             ` + filter_data['where_string'] + `
          GROUP BY t.category
          ORDER BY total_amount DESC
        `;

        const query_result = database_module.runDatabaseQuery(category_sql, filter_data['params_array']);
        if (query_result['result'] != 'SUCCESS') return { result: 'ERROR', message: query_result['message'] };

        const response_payload = {};
        response_payload['result'] = 'SUCCESS';
        response_payload['data'] = query_result['data'];
        return response_payload;
    });

    ipcMain.handle('transactions:getSpendingByMerchant', async function(event, filter_params)
    {
        if (!filter_params) return { result: 'ERROR', message: 'missing filter_params parameter' };
        if (typeof filter_params != 'object') return { result: 'ERROR', message: 'filter_params must be an object' };

        const filter_data = buildSpendingFilterConditions(filter_params);

        const merchant_sql = `
            SELECT t.normalized_merchant_name AS merchant_name,
                   SUM(t.amount) AS total_amount,
                   COUNT(*) AS transaction_count
              FROM transactions t
             ` + filter_data['where_string'] + `
          GROUP BY t.normalized_merchant_name
          ORDER BY total_amount DESC
             LIMIT 20
        `;

        const query_result = database_module.runDatabaseQuery(merchant_sql, filter_data['params_array']);
        if (query_result['result'] != 'SUCCESS') return { result: 'ERROR', message: query_result['message'] };

        for (let i = 0; i < query_result['data'].length; i++)
        {
            query_result['data'][i]['merchant_name'] = merchant_normalizer.cleanBankDescription(
                query_result['data'][i]['merchant_name']
            );
        }

        const response_payload = {};
        response_payload['result'] = 'SUCCESS';
        response_payload['data'] = query_result['data'];
        return response_payload;
    });

    ipcMain.handle('transactions:getMonthlySpendingTotals', async function(event, filter_params)
    {
        if (!filter_params) return { result: 'ERROR', message: 'missing filter_params parameter' };
        if (typeof filter_params != 'object') return { result: 'ERROR', message: 'filter_params must be an object' };

        const filter_data = buildSpendingFilterConditions(filter_params);

        const monthly_sql = `
            SELECT strftime('%Y-%m', t.date) AS year_month,
                   SUM(t.amount) AS total_amount,
                   COUNT(*) AS transaction_count
              FROM transactions t
             ` + filter_data['where_string'] + `
          GROUP BY year_month
          ORDER BY year_month ASC
        `;

        const query_result = database_module.runDatabaseQuery(monthly_sql, filter_data['params_array']);
        if (query_result['result'] != 'SUCCESS') return { result: 'ERROR', message: query_result['message'] };

        const response_payload = {};
        response_payload['result'] = 'SUCCESS';
        response_payload['data'] = query_result['data'];
        return response_payload;
    });

    ipcMain.handle('transactions:updateTransactionCategory', async function(event, transaction_id, new_category)
    {
        if (!transaction_id) return { result: 'ERROR', message: 'missing transaction_id parameter' };
        if (typeof transaction_id != 'number') return { result: 'ERROR', message: 'transaction_id must be a number' };
        if (!new_category) return { result: 'ERROR', message: 'missing new_category parameter' };
        if (typeof new_category != 'string') return { result: 'ERROR', message: 'new_category must be a string' };
        if (new_category.length > 100) return { result: 'ERROR', message: 'new_category exceeds maximum length' };

        const lookup_result = database_module.runDatabaseQuery(
            'SELECT original_category FROM transactions WHERE id = ?',
            [transaction_id]
        );
        if (lookup_result['result'] != 'SUCCESS') return { result: 'ERROR', message: lookup_result['message'] };
        if (lookup_result['data'].length == 0) return { result: 'ERROR', message: 'transaction not found' };

        const original_category = lookup_result['data'][0]['original_category'];

        const update_result = database_module.runDatabaseExecute(
            `UPDATE transactions SET category = ?, updated_at = datetime('now') WHERE id = ?`,
            [new_category, transaction_id]
        );
        if (update_result['result'] != 'SUCCESS') return { result: 'ERROR', message: update_result['message'] };

        if (original_category)
        {
            database_module.runDatabaseExecute(
                `INSERT INTO category_overrides (original_category, new_category)
                      VALUES (?, ?)
                 ON CONFLICT(original_category) DO UPDATE SET new_category = excluded.new_category,
                                                               updated_at = datetime('now')`,
                [original_category, new_category]
            );
        }

        return { result: 'SUCCESS' };
    });

    ipcMain.handle('transactions:updateTransactionMerchant', async function(event, transaction_id, new_merchant_name)
    {
        if (!transaction_id) return { result: 'ERROR', message: 'missing transaction_id parameter' };
        if (typeof transaction_id != 'number') return { result: 'ERROR', message: 'transaction_id must be a number' };
        if (!new_merchant_name) return { result: 'ERROR', message: 'missing new_merchant_name parameter' };
        if (typeof new_merchant_name != 'string') return { result: 'ERROR', message: 'new_merchant_name must be a string' };
        if (new_merchant_name.length > 200) return { result: 'ERROR', message: 'new_merchant_name exceeds maximum length' };

        const lookup_result = database_module.runDatabaseQuery(
            'SELECT raw_merchant_name FROM transactions WHERE id = ?',
            [transaction_id]
        );
        if (lookup_result['result'] != 'SUCCESS') return { result: 'ERROR', message: lookup_result['message'] };
        if (lookup_result['data'].length == 0) return { result: 'ERROR', message: 'transaction not found' };

        const raw_merchant = lookup_result['data'][0]['raw_merchant_name'];

        const update_result = database_module.runDatabaseExecute(
            `UPDATE transactions SET normalized_merchant_name = ?, updated_at = datetime('now') WHERE id = ?`,
            [new_merchant_name, transaction_id]
        );
        if (update_result['result'] != 'SUCCESS') return { result: 'ERROR', message: update_result['message'] };

        if (raw_merchant && merchant_module)
        {
            merchant_module.storeNormalizationOverride(raw_merchant, new_merchant_name, database_module);
        }

        return { result: 'SUCCESS' };
    });

    ipcMain.handle('transactions:getMerchantOverrides', async function(event)
    {
        const query_result = database_module.runDatabaseQuery(
            `SELECT id, raw_pattern, display_name, created_at, updated_at
               FROM merchant_overrides
           ORDER BY raw_pattern ASC`,
            []
        );
        if (query_result['result'] != 'SUCCESS') return { result: 'ERROR', message: query_result['message'] };

        const response_payload = {};
        response_payload['result'] = 'SUCCESS';
        response_payload['data'] = query_result['data'];
        return response_payload;
    });

    ipcMain.handle('transactions:deleteMerchantOverride', async function(event, override_id)
    {
        if (!override_id) return { result: 'ERROR', message: 'missing override_id parameter' };
        if (typeof override_id != 'number') return { result: 'ERROR', message: 'override_id must be a number' };

        const delete_result = database_module.runDatabaseExecute(
            'DELETE FROM merchant_overrides WHERE id = ?',
            [override_id]
        );
        if (delete_result['result'] != 'SUCCESS') return { result: 'ERROR', message: delete_result['message'] };

        return { result: 'SUCCESS' };
    });

    ipcMain.handle('transactions:getCategoryOverrides', async function(event)
    {
        const query_result = database_module.runDatabaseQuery(
            `SELECT id, original_category, new_category, created_at, updated_at
               FROM category_overrides
           ORDER BY original_category ASC`,
            []
        );
        if (query_result['result'] != 'SUCCESS') return { result: 'ERROR', message: query_result['message'] };

        const response_payload = {};
        response_payload['result'] = 'SUCCESS';
        response_payload['data'] = query_result['data'];
        return response_payload;
    });

    ipcMain.handle('transactions:deleteCategoryOverride', async function(event, override_id)
    {
        if (!override_id) return { result: 'ERROR', message: 'missing override_id parameter' };
        if (typeof override_id != 'number') return { result: 'ERROR', message: 'override_id must be a number' };

        const delete_result = database_module.runDatabaseExecute(
            'DELETE FROM category_overrides WHERE id = ?',
            [override_id]
        );
        if (delete_result['result'] != 'SUCCESS') return { result: 'ERROR', message: delete_result['message'] };

        return { result: 'SUCCESS' };
    });
}

module.exports = registerTransactionHandlers;
