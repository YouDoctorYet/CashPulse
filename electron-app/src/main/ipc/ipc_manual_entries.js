const { ipcMain } = require('electron');

const merchant_normalizer = require('../modules/merchant_normalizer/merchant_normalizer.js');

function registerManualEntryHandlers(database_module, recurring_detector)
{
    ipcMain.handle('manualEntries:getAll', async function(event)
    {
        const query_sql = `
            SELECT me.id, me.entry_type, me.description, me.amount, me.frequency,
                   me.day_of_month, me.day_of_week, me.anchor_date, me.start_date, me.end_date,
                   me.source_account_id, me.linked_cc_account_id, me.is_active,
                   me.created_at, me.updated_at,
                   sa.account_name AS source_account_name,
                   sa.institution_name AS source_institution_name,
                   sa.custom_display_name AS source_custom_name,
                   cc.account_name AS cc_account_name,
                   cc.institution_name AS cc_institution_name,
                   cc.custom_display_name AS cc_custom_name
              FROM manual_entries me
         LEFT JOIN accounts sa ON sa.id = me.source_account_id
         LEFT JOIN accounts cc ON cc.id = me.linked_cc_account_id
          ORDER BY me.entry_type ASC, me.description ASC
        `;

        const query_result = database_module.runDatabaseQuery(query_sql, []);
        if (query_result['result'] != 'SUCCESS')
        {
            return { result: 'ERROR', message: query_result['message'] };
        }

        for (let i = 0; i < query_result['data'].length; i++)
        {
            query_result['data'][i]['description'] = merchant_normalizer.cleanBankDescription(
                query_result['data'][i]['description']
            );
        }

        return { result: 'SUCCESS', data: query_result['data'] };
    });

    ipcMain.handle('manualEntries:create', async function(event, entry_data)
    {
        if (!entry_data) return { result: 'ERROR', message: 'missing entry_data parameter' };
        if (typeof entry_data != 'object') return { result: 'ERROR', message: 'entry_data must be an object' };

        const entry_type = entry_data['entry_type'];
        if (!entry_type) return { result: 'ERROR', message: 'missing entry_type' };
        if (entry_type != 'income' && entry_type != 'expense') return { result: 'ERROR', message: 'entry_type must be income or expense' };

        const description = entry_data['description'];
        if (!description) return { result: 'ERROR', message: 'missing description' };
        if (typeof description != 'string') return { result: 'ERROR', message: 'description must be a string' };

        const amount = entry_data['amount'];
        if (amount == null || amount == undefined) return { result: 'ERROR', message: 'missing amount' };
        if (typeof amount != 'number' || amount <= 0) return { result: 'ERROR', message: 'amount must be a positive number' };

        const frequency = entry_data['frequency'];
        if (!frequency) return { result: 'ERROR', message: 'missing frequency' };
        const valid_frequencies = ['one-time', 'weekly', 'bi-weekly', 'monthly', 'yearly'];
        let frequency_valid = false;
        for (const vf of valid_frequencies)
        {
            if (frequency == vf) frequency_valid = true;
        }
        if (!frequency_valid) return { result: 'ERROR', message: 'frequency must be one of: ' + valid_frequencies.join(', ') };

        const source_account_id = entry_data['source_account_id'] || null;
        const linked_cc_account_id = entry_data['linked_cc_account_id'] || null;
        const day_of_month = entry_data['day_of_month'] || null;
        const day_of_week = entry_data['day_of_week'] || null;
        const anchor_date = entry_data['anchor_date'] || null;
        const start_date = entry_data['start_date'] || null;
        const end_date = entry_data['end_date'] || null;

        const insert_sql = `
            INSERT INTO manual_entries
                   (entry_type, description, amount, frequency, day_of_month, day_of_week,
                    anchor_date, start_date, end_date, source_account_id, linked_cc_account_id, is_active, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now'))
        `;

        const insert_params = [
            entry_type, description, amount, frequency,
            day_of_month, day_of_week, anchor_date, start_date, end_date,
            source_account_id, linked_cc_account_id
        ];

        const insert_result = database_module.runDatabaseExecute(insert_sql, insert_params);
        if (insert_result['result'] != 'SUCCESS')
        {
            return { result: 'ERROR', message: insert_result['message'] };
        }

        return { result: 'SUCCESS', changes: insert_result['changes'] };
    });

    ipcMain.handle('manualEntries:update', async function(event, entry_id, entry_data)
    {
        if (!entry_id) return { result: 'ERROR', message: 'missing entry_id parameter' };
        if (typeof entry_id != 'number') return { result: 'ERROR', message: 'entry_id must be a number' };
        if (!entry_data) return { result: 'ERROR', message: 'missing entry_data parameter' };
        if (typeof entry_data != 'object') return { result: 'ERROR', message: 'entry_data must be an object' };

        const set_clauses = [];
        const set_params = [];

        if (entry_data['description'] != undefined)
        {
            set_clauses.push('description = ?');
            set_params.push(entry_data['description']);
        }
        if (entry_data['amount'] != undefined)
        {
            set_clauses.push('amount = ?');
            set_params.push(entry_data['amount']);
        }
        if (entry_data['frequency'] != undefined)
        {
            set_clauses.push('frequency = ?');
            set_params.push(entry_data['frequency']);
        }
        if (entry_data['day_of_month'] !== undefined)
        {
            set_clauses.push('day_of_month = ?');
            set_params.push(entry_data['day_of_month']);
        }
        if (entry_data['day_of_week'] !== undefined)
        {
            set_clauses.push('day_of_week = ?');
            set_params.push(entry_data['day_of_week']);
        }
        if (entry_data['anchor_date'] !== undefined)
        {
            set_clauses.push('anchor_date = ?');
            set_params.push(entry_data['anchor_date']);
        }
        if (entry_data['start_date'] !== undefined)
        {
            set_clauses.push('start_date = ?');
            set_params.push(entry_data['start_date']);
        }
        if (entry_data['end_date'] !== undefined)
        {
            set_clauses.push('end_date = ?');
            set_params.push(entry_data['end_date']);
        }
        if (entry_data['source_account_id'] !== undefined)
        {
            set_clauses.push('source_account_id = ?');
            set_params.push(entry_data['source_account_id']);
        }
        if (entry_data['linked_cc_account_id'] !== undefined)
        {
            set_clauses.push('linked_cc_account_id = ?');
            set_params.push(entry_data['linked_cc_account_id']);
        }
        if (entry_data['is_active'] !== undefined)
        {
            set_clauses.push('is_active = ?');
            set_params.push(entry_data['is_active'] ? 1 : 0);
        }

        if (set_clauses.length == 0) return { result: 'ERROR', message: 'no fields to update' };

        set_clauses.push("updated_at = datetime('now')");
        set_params.push(entry_id);

        const update_sql = 'UPDATE manual_entries SET ' + set_clauses.join(', ') + ' WHERE id = ?';
        const update_result = database_module.runDatabaseExecute(update_sql, set_params);

        if (update_result['result'] != 'SUCCESS')
        {
            return { result: 'ERROR', message: update_result['message'] };
        }

        return { result: 'SUCCESS', changes: update_result['changes'] };
    });

    ipcMain.handle('manualEntries:delete', async function(event, entry_id)
    {
        if (!entry_id) return { result: 'ERROR', message: 'missing entry_id parameter' };
        if (typeof entry_id != 'number') return { result: 'ERROR', message: 'entry_id must be a number' };

        const delete_result = database_module.runDatabaseExecute(
            'DELETE FROM manual_entries WHERE id = ?',
            [entry_id]
        );

        if (delete_result['result'] != 'SUCCESS')
        {
            return { result: 'ERROR', message: delete_result['message'] };
        }

        return { result: 'SUCCESS', changes: delete_result['changes'] };
    });

    ipcMain.handle('manualEntries:toggleActive', async function(event, entry_id)
    {
        if (!entry_id) return { result: 'ERROR', message: 'missing entry_id parameter' };
        if (typeof entry_id != 'number') return { result: 'ERROR', message: 'entry_id must be a number' };

        const toggle_result = database_module.runDatabaseExecute(
            "UPDATE manual_entries SET is_active = CASE WHEN is_active = 1 THEN 0 ELSE 1 END, updated_at = datetime('now') WHERE id = ?",
            [entry_id]
        );

        if (toggle_result['result'] != 'SUCCESS')
        {
            return { result: 'ERROR', message: toggle_result['message'] };
        }

        return { result: 'SUCCESS', changes: toggle_result['changes'] };
    });

    ipcMain.handle('manualEntries:getSuggestions', async function(event)
    {
        if (!recurring_detector) return { result: 'ERROR', message: 'recurring detector not available' };

        const paycheck_patterns = recurring_detector.detectPaycheckDeposits(database_module);
        const expense_patterns = recurring_detector.detectRecurringExpenses(database_module);
        const cc_payment_patterns = recurring_detector.detectCreditCardPayments(database_module);

        const suggestions = [];

        for (const pattern of paycheck_patterns)
        {
            const suggestion = {};
            suggestion['entry_type'] = 'income';
            suggestion['description'] = merchant_normalizer.cleanBankDescription(pattern['description'] || 'Paycheck');
            suggestion['amount'] = Math.round(pattern['typical_amount'] * 100) / 100;
            suggestion['frequency'] = pattern['frequency_days'] == 14 ? 'bi-weekly' : 'monthly';
            suggestion['account_id'] = pattern['account_id'];
            suggestion['anchor_date'] = pattern['last_occurrence_date'] || '';
            suggestion['source'] = 'auto_detected';
            suggestions.push(suggestion);
        }

        for (const pattern of expense_patterns)
        {
            const suggestion = {};
            suggestion['entry_type'] = 'expense';
            suggestion['description'] = merchant_normalizer.cleanBankDescription(pattern['description'] || 'Recurring Payment');
            suggestion['amount'] = Math.round(pattern['typical_amount'] * 100) / 100;
            suggestion['frequency'] = pattern['frequency_days'] == 14 ? 'bi-weekly' : 'monthly';
            suggestion['account_id'] = pattern['account_id'];
            suggestion['anchor_date'] = pattern['last_occurrence_date'] || '';
            suggestion['source'] = 'auto_detected';
            suggestions.push(suggestion);
        }

        for (const pattern of cc_payment_patterns)
        {
            const suggestion = {};
            suggestion['entry_type'] = 'expense';
            suggestion['description'] = merchant_normalizer.cleanBankDescription(pattern['description'] || 'Credit Card Payment');
            suggestion['amount'] = Math.round(pattern['typical_amount'] * 100) / 100;
            suggestion['frequency'] = 'monthly';
            suggestion['account_id'] = pattern['account_id'];
            suggestion['anchor_date'] = pattern['last_occurrence_date'] || '';
            suggestion['source'] = 'auto_detected';
            suggestions.push(suggestion);
        }

        const category_patterns = recurring_detector.detectCategoryBasedRecurring(database_module);
        for (const pattern of category_patterns)
        {
            let is_cat_dup = false;
            for (const existing_sug of suggestions)
            {
                if (existing_sug['account_id'] != pattern['account_id']) continue;
                const sug_amt = existing_sug['amount'];
                const pat_amt = Math.round(pattern['typical_amount'] * 100) / 100;
                if (pat_amt >= sug_amt * 0.85 && pat_amt <= sug_amt * 1.15)
                {
                    is_cat_dup = true;
                    break;
                }
            }
            if (is_cat_dup) continue;

            const suggestion = {};
            suggestion['entry_type'] = 'expense';
            suggestion['description'] = merchant_normalizer.cleanBankDescription(pattern['description'] || 'Recurring Payment');
            suggestion['amount'] = Math.round(pattern['typical_amount'] * 100) / 100;
            suggestion['frequency'] = 'monthly';
            suggestion['account_id'] = pattern['account_id'];
            suggestion['anchor_date'] = pattern['last_occurrence_date'] || '';
            suggestion['source'] = 'auto_detected';
            suggestions.push(suggestion);
        }

        const large_outflow_patterns = recurring_detector.detectLargeRecurringOutflows(database_module);
        for (const pattern of large_outflow_patterns)
        {
            let is_dup = false;
            for (const existing_sug of suggestions)
            {
                if (existing_sug['account_id'] != pattern['account_id']) continue;
                const sug_amt = existing_sug['amount'];
                const pat_amt = Math.round(pattern['typical_amount'] * 100) / 100;
                if (pat_amt >= sug_amt * 0.85 && pat_amt <= sug_amt * 1.15)
                {
                    is_dup = true;
                    break;
                }
            }
            if (is_dup) continue;

            const suggestion = {};
            suggestion['entry_type'] = 'expense';
            suggestion['description'] = merchant_normalizer.cleanBankDescription(pattern['description'] || 'Recurring Payment');
            suggestion['amount'] = Math.round(pattern['typical_amount'] * 100) / 100;
            suggestion['frequency'] = 'monthly';
            suggestion['account_id'] = pattern['account_id'];
            suggestion['anchor_date'] = pattern['last_occurrence_date'] || '';
            suggestion['source'] = 'auto_detected';
            suggestions.push(suggestion);
        }

        const existing_result = database_module.runDatabaseQuery(
            'SELECT entry_type, amount, frequency, source_account_id FROM manual_entries WHERE is_active = 1',
            []
        );
        const existing_entries = (existing_result['result'] == 'SUCCESS') ? existing_result['data'] : [];

        const filtered_suggestions = [];
        for (const suggestion of suggestions)
        {
            let already_covered = false;
            for (const existing of existing_entries)
            {
                const type_match = existing['entry_type'] == suggestion['entry_type'];
                const freq_match = existing['frequency'] == suggestion['frequency'];
                const acct_match = existing['source_account_id'] == suggestion['account_id'];
                const lower_bound = existing['amount'] * 0.85;
                const upper_bound = existing['amount'] * 1.15;
                const amount_match = suggestion['amount'] >= lower_bound && suggestion['amount'] <= upper_bound;

                if (type_match && freq_match && acct_match && amount_match)
                {
                    already_covered = true;
                    break;
                }
            }
            if (!already_covered) filtered_suggestions.push(suggestion);
        }

        return { result: 'SUCCESS', data: filtered_suggestions };
    });
}

module.exports = registerManualEntryHandlers;
