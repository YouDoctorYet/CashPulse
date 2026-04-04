const { ipcMain } = require('electron');
const merchant_normalizer = require('../modules/merchant_normalizer/merchant_normalizer.js');

function registerDashboardHandlers(database_module, projection_engine_module)
{
    ipcMain.handle('dashboard:getSummary', async function(event)
    {
        let checking_total = 0;
        let credit_total = 0;
        let account_cards = [];
        let recent_transactions = [];
        let next_income = null;
        let next_expense = null;
        let warnings_list = [];

        const accounts_result = database_module.runDatabaseQuery(
            `SELECT id, institution_name, account_name, account_type,
                    current_balance, custom_display_name
               FROM accounts
           ORDER BY institution_name, account_name`,
            []
        );

        if (accounts_result['result'] == 'SUCCESS')
        {
            for (const acct_row of accounts_result['data'])
            {
                const balance_val = acct_row['current_balance'] || 0;
                const acct_type = acct_row['account_type'] || '';

                if (acct_type == 'depository' || acct_type == 'checking' || acct_type == 'savings')
                {
                    checking_total += balance_val;
                }

                if (acct_type == 'credit')
                {
                    credit_total += balance_val;
                }

                account_cards.push(acct_row);
            }
        }

        const recent_result = database_module.runDatabaseQuery(
            `SELECT t.id, t.date, t.amount, t.normalized_merchant_name, t.category,
                    a.institution_name, a.account_name, a.account_type,
                    a.custom_display_name
               FROM transactions t
               JOIN accounts a ON a.id = t.account_id
           ORDER BY t.date DESC, t.id DESC
              LIMIT 10`,
            []
        );
        if (recent_result['result'] == 'SUCCESS')
        {
            for (let i = 0; i < recent_result['data'].length; i++)
            {
                recent_result['data'][i]['normalized_merchant_name'] = merchant_normalizer.cleanBankDescription(
                    recent_result['data'][i]['normalized_merchant_name']
                );
            }
            recent_transactions = recent_result['data'];
        }

        try
        {
            const target_obj = new Date();
            target_obj.setDate(target_obj.getDate() + 30);
            const target_date_str = target_obj.toISOString().slice(0, 10);

            const proj_result = projection_engine_module.calculateProjection(target_date_str, database_module);
            if (proj_result && proj_result['result'] == 'SUCCESS')
            {
                if (proj_result['ledger'])
                {
                    for (const ledger_item of proj_result['ledger'])
                    {
                        if (!next_income && ledger_item['entry_type'] == 'income')
                        {
                            next_income = {};
                            next_income['date'] = ledger_item['date'];
                            next_income['description'] = merchant_normalizer.cleanBankDescription(ledger_item['description']);
                            next_income['amount'] = ledger_item['amount'];
                            next_income['account'] = ledger_item['account_display_name'];
                        }

                        if (!next_expense && ledger_item['entry_type'] == 'expense')
                        {
                            next_expense = {};
                            next_expense['date'] = ledger_item['date'];
                            next_expense['description'] = merchant_normalizer.cleanBankDescription(ledger_item['description']);
                            next_expense['amount'] = ledger_item['amount'];
                            next_expense['account'] = ledger_item['account_display_name'];
                        }

                        if (next_income && next_expense) break;
                    }
                }

                if (proj_result['warnings'])
                {
                    warnings_list = proj_result['warnings'];
                }
            }
        }
        catch (proj_err) { /* projection is optional, dashboard works without it */ }

        const response_payload = {};
        response_payload['result'] = 'SUCCESS';
        response_payload['checking_total'] = Math.round(checking_total * 100) / 100;
        response_payload['credit_total'] = Math.round(credit_total * 100) / 100;
        response_payload['net_position'] = Math.round((checking_total - credit_total) * 100) / 100;
        response_payload['accounts'] = account_cards;
        response_payload['recent_transactions'] = recent_transactions;
        response_payload['next_income'] = next_income;
        response_payload['next_expense'] = next_expense;
        response_payload['warnings'] = warnings_list;
        return response_payload;
    });
}

module.exports = registerDashboardHandlers;
