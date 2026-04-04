const { ipcMain } = require('electron');
const merchant_normalizer = require('../modules/merchant_normalizer/merchant_normalizer.js');

function registerProjectionHandlers(database_module, recurring_detector_module, projection_engine_module)
{
    ipcMain.handle('projection:detectAndSave', async function(event)
    {
        const detect_result = recurring_detector_module.detectAllPatterns(database_module);
        if (detect_result['result'] != 'SUCCESS') return detect_result;

        const existing_result = database_module.runDatabaseQuery(
            'SELECT pattern_type, account_id, description FROM recurring_patterns',
            []
        );
        const existing_patterns = (existing_result['result'] == 'SUCCESS') ? existing_result['data'] : [];

        const suggestions = [];
        for (const pattern of detect_result['patterns'])
        {
            let already_saved = false;
            const cleaned_desc = merchant_normalizer.cleanBankDescription(pattern['description']);
            for (const existing of existing_patterns)
            {
                const existing_cleaned = merchant_normalizer.cleanBankDescription(existing['description']);
                if (existing['pattern_type'] == pattern['pattern_type']
                    && existing['account_id'] == pattern['account_id']
                    && (existing['description'] == pattern['description'] || existing_cleaned == cleaned_desc))
                {
                    already_saved = true;
                    break;
                }
            }
            if (!already_saved)
            {
                pattern['description'] = cleaned_desc;
                suggestions.push(pattern);
            }
        }

        const suggestion_result = {};
        suggestion_result['result'] = 'SUCCESS';
        suggestion_result['patterns_found'] = detect_result['patterns_found'];
        suggestion_result['suggestions'] = suggestions;
        return suggestion_result;
    });

    ipcMain.handle('projection:saveDetectedPattern', async function(event, pattern_data)
    {
        if (!pattern_data) return { result: 'ERROR', message: 'missing pattern_data parameter' };
        if (typeof pattern_data != 'object') return { result: 'ERROR', message: 'pattern_data must be an object' };

        return recurring_detector_module.saveDetectedPattern(database_module, pattern_data);
    });

    ipcMain.handle('projection:getPatterns', async function(event)
    {
        const patterns_result = database_module.runDatabaseQuery(
            `SELECT rp.id, rp.pattern_type, rp.account_id, rp.description,
                    rp.typical_amount, rp.frequency_days, rp.last_occurrence_date,
                    rp.next_projected_date, rp.is_user_override, rp.override_amount,
                    rp.override_day_of_month, a.account_name
               FROM recurring_patterns rp
               JOIN accounts a ON rp.account_id = a.id
              ORDER BY rp.pattern_type, rp.account_id`,
            []
        );

        if (patterns_result['result'] != 'SUCCESS') return patterns_result;

        for (let i = 0; i < patterns_result['data'].length; i++)
        {
            patterns_result['data'][i]['description'] = merchant_normalizer.cleanBankDescription(
                patterns_result['data'][i]['description']
            );
        }

        return patterns_result;
    });

    ipcMain.handle('projection:calculateProjection', async function(event, target_date, anchor_override)
    {
        if (!target_date) return { result: 'ERROR', message: 'missing target_date parameter' };
        if (typeof target_date != 'string') return { result: 'ERROR', message: 'target_date must be a string' };

        const projection_result = projection_engine_module.calculateProjection(target_date, database_module, anchor_override || null);
        if (projection_result['result'] != 'SUCCESS') return projection_result;

        for (let i = 0; i < projection_result['ledger'].length; i++)
        {
            projection_result['ledger'][i]['description'] = merchant_normalizer.cleanBankDescription(
                projection_result['ledger'][i]['description']
            );
        }

        return projection_result;
    });


    ipcMain.handle('projection:getCalendarFlags', async function(event, year, month)
    {
        if (!year || typeof year != 'number') return { result: 'ERROR', message: 'invalid year parameter' };
        if (!month || typeof month != 'number' || month < 1 || month > 12) return { result: 'ERROR', message: 'invalid month parameter' };

        return projection_engine_module.getCalendarFlags(year, month, database_module);
    });

    ipcMain.handle('projection:updatePattern', async function(event, pattern_id, update_data)
    {
        if (!pattern_id || typeof pattern_id != 'number') return { result: 'ERROR', message: 'invalid pattern_id parameter' };
        if (!update_data) return { result: 'ERROR', message: 'missing update_data parameter' };

        const description = update_data['description'];
        const override_amount = update_data['override_amount'];
        const override_dom = update_data['override_day_of_month'];

        if (description !== undefined && typeof description != 'string') return { result: 'ERROR', message: 'description must be a string' };
        if (override_amount !== undefined && override_amount !== null && typeof override_amount != 'number') return { result: 'ERROR', message: 'override_amount must be a number' };
        if (override_dom !== undefined && override_dom !== null && (typeof override_dom != 'number' || override_dom < 1 || override_dom > 31)) return { result: 'ERROR', message: 'override_day_of_month must be 1-31' };

        const current_result = database_module.runDatabaseQuery(
            'SELECT description FROM recurring_patterns WHERE id = ?',
            [pattern_id]
        );
        if (current_result['result'] != 'SUCCESS' || current_result['data'].length == 0)
        {
            return { result: 'ERROR', message: 'pattern not found' };
        }

        const new_description = (description !== undefined && description !== '') ? description : current_result['data'][0]['description'];

        const update_sql = `
            UPDATE recurring_patterns
               SET is_user_override = 1,
                   description = ?,
                   override_amount = ?,
                   override_day_of_month = ?,
                   updated_at = datetime('now')
             WHERE id = ?
        `;
        return database_module.runDatabaseExecute(update_sql, [
            new_description,
            override_amount !== undefined ? override_amount : null,
            override_dom !== undefined ? override_dom : null,
            pattern_id
        ]);
    });

    ipcMain.handle('projection:deletePattern', async function(event, pattern_id)
    {
        if (!pattern_id || typeof pattern_id != 'number') return { result: 'ERROR', message: 'invalid pattern_id parameter' };

        return database_module.runDatabaseExecute(
            'DELETE FROM recurring_patterns WHERE id = ?',
            [pattern_id]
        );
    });

    ipcMain.handle('projection:createOverride', async function(event, override_data)
    {
        if (!override_data) return { result: 'ERROR', message: 'missing override_data parameter' };
        if (typeof override_data != 'object') return { result: 'ERROR', message: 'override_data must be an object' };

        const source_type = override_data['source_type'];
        const source_id = override_data['source_id'];
        const override_type = override_data['override_type'];
        const override_date = override_data['override_date'];
        const override_amount = override_data['override_amount'];

        if (!source_type || typeof source_type != 'string') return { result: 'ERROR', message: 'invalid source_type' };
        if (source_type != 'manual_entry' && source_type != 'detected_pattern') return { result: 'ERROR', message: 'source_type must be manual_entry or detected_pattern' };
        if (!source_id || typeof source_id != 'number') return { result: 'ERROR', message: 'invalid source_id' };
        if (!override_type || typeof override_type != 'string') return { result: 'ERROR', message: 'invalid override_type' };

        const valid_types = ['edit_single', 'edit_future', 'skip_single', 'end_future', 'delete_all'];
        let type_valid = false;
        for (const vt of valid_types)
        {
            if (override_type == vt) { type_valid = true; break; }
        }
        if (!type_valid) return { result: 'ERROR', message: 'override_type must be one of: edit_single, edit_future, skip_single, end_future, delete_all' };

        if (override_type != 'delete_all' && (!override_date || typeof override_date != 'string'))
        {
            return { result: 'ERROR', message: 'override_date is required for this override type' };
        }

        if ((override_type == 'edit_single' || override_type == 'edit_future') && (override_amount == null || typeof override_amount != 'number'))
        {
            return { result: 'ERROR', message: 'override_amount is required for edit overrides' };
        }

        if (override_type == 'delete_all' && source_type == 'manual_entry')
        {
            const delete_result = database_module.runDatabaseExecute(
                'DELETE FROM manual_entries WHERE id = ?',
                [source_id]
            );
            if (delete_result['result'] != 'SUCCESS') return delete_result;

            database_module.runDatabaseExecute(
                'DELETE FROM event_overrides WHERE source_type = ? AND source_id = ?',
                ['manual_entry', source_id]
            );

            return { result: 'SUCCESS', action: 'manual_entry_deleted' };
        }

        if (override_type == 'end_future' && source_type == 'manual_entry')
        {
            const update_result = database_module.runDatabaseExecute(
                "UPDATE manual_entries SET end_date = ?, updated_at = datetime('now') WHERE id = ?",
                [override_date, source_id]
            );
            if (update_result['result'] != 'SUCCESS') return update_result;

            return { result: 'SUCCESS', action: 'manual_entry_end_date_set' };
        }

        if (override_type == 'edit_future' && source_type == 'manual_entry')
        {
            const update_result = database_module.runDatabaseExecute(
                "UPDATE manual_entries SET amount = ?, updated_at = datetime('now') WHERE id = ?",
                [override_amount, source_id]
            );
            if (update_result['result'] != 'SUCCESS') return update_result;

            return { result: 'SUCCESS', action: 'manual_entry_amount_updated' };
        }

        const effective_date = override_date || '9999-12-31';

        const insert_result = database_module.runDatabaseExecute(
            `INSERT INTO event_overrides (source_type, source_id, override_type, override_date, override_amount)
             VALUES (?, ?, ?, ?, ?)`,
            [source_type, source_id, override_type, effective_date, override_amount || null]
        );

        return insert_result;
    });

    ipcMain.handle('projection:deleteOverride', async function(event, override_id)
    {
        if (!override_id || typeof override_id != 'number') return { result: 'ERROR', message: 'invalid override_id parameter' };

        return database_module.runDatabaseExecute(
            'DELETE FROM event_overrides WHERE id = ?',
            [override_id]
        );
    });

    ipcMain.handle('projection:getOverrides', async function(event, source_type, source_id)
    {
        if (source_type && source_id)
        {
            return database_module.runDatabaseQuery(
                'SELECT * FROM event_overrides WHERE source_type = ? AND source_id = ? ORDER BY override_date ASC',
                [source_type, source_id]
            );
        }

        return database_module.runDatabaseQuery(
            'SELECT * FROM event_overrides ORDER BY override_date ASC',
            []
        );
    });

    ipcMain.handle('projection:convertPatternToManualEntry', async function(event, pattern_id)
    {
        if (!pattern_id || typeof pattern_id != 'number') return { result: 'ERROR', message: 'invalid pattern_id parameter' };

        const pattern_result = database_module.runDatabaseQuery(
            'SELECT * FROM recurring_patterns WHERE id = ?',
            [pattern_id]
        );
        if (pattern_result['result'] != 'SUCCESS') return pattern_result;
        if (pattern_result['data'].length == 0) return { result: 'ERROR', message: 'pattern not found' };

        const pattern = pattern_result['data'][0];

        const entry_type = (pattern['pattern_type'] == 'paycheck' || pattern['pattern_type'] == 'deposit')
            ? 'income' : 'expense';

        const amount = pattern['override_amount'] || pattern['typical_amount'];

        let frequency = 'monthly';
        if (pattern['frequency_days'] >= 12 && pattern['frequency_days'] <= 16) frequency = 'biweekly';
        if (pattern['frequency_days'] >= 6 && pattern['frequency_days'] <= 8) frequency = 'weekly';

        let day_of_month = pattern['override_day_of_month'] || null;
        if (!day_of_month && pattern['last_occurrence_date'] && frequency == 'monthly')
        {
            day_of_month = parseInt(pattern['last_occurrence_date'].substring(8, 10));
        }

        let anchor_date = null;
        if (frequency == 'biweekly' && pattern['last_occurrence_date'])
        {
            anchor_date = pattern['last_occurrence_date'];
        }

        const cleaned_desc = merchant_normalizer.cleanBankDescription(pattern['description']);

        const insert_result = database_module.runDatabaseExecute(
            `INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, anchor_date, source_account_id, is_active)
             VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
            [entry_type, cleaned_desc, amount, frequency, day_of_month, anchor_date, pattern['account_id']]
        );

        if (insert_result['result'] != 'SUCCESS') return insert_result;

        database_module.runDatabaseExecute(
            `INSERT INTO event_overrides (source_type, source_id, override_type, override_date)
             VALUES ('detected_pattern', ?, 'delete_all', '9999-12-31')`,
            [pattern_id]
        );

        const convert_result = {};
        convert_result['result'] = 'SUCCESS';
        convert_result['action'] = 'converted_to_manual_entry';
        convert_result['pattern_id'] = pattern_id;
        convert_result['entry_type'] = entry_type;
        convert_result['description'] = cleaned_desc;
        convert_result['amount'] = amount;
        convert_result['frequency'] = frequency;
        return convert_result;
    });

    ipcMain.handle('projection:cleanupOrphanedOverrides', async function(event)
    {
        const overrides_result = database_module.runDatabaseQuery(
            "SELECT * FROM event_overrides WHERE override_type = 'delete_all' AND source_type = 'detected_pattern'",
            []
        );
        if (overrides_result['result'] != 'SUCCESS') return overrides_result;

        let cleaned = 0;
        for (const override of overrides_result['data'])
        {
            const pattern_check = database_module.runDatabaseQuery(
                'SELECT id, description FROM recurring_patterns WHERE id = ?',
                [override['source_id']]
            );

            if (pattern_check['result'] != 'SUCCESS' || pattern_check['data'].length == 0) continue;

            const pattern_desc = pattern_check['data'][0]['description'];
            const cleaned_desc = merchant_normalizer.cleanBankDescription(pattern_desc);

            const manual_check = database_module.runDatabaseQuery(
                'SELECT id FROM manual_entries WHERE is_active = 1 AND description = ?',
                [cleaned_desc]
            );

            const has_manual = manual_check['result'] == 'SUCCESS' && manual_check['data'].length > 0;
            if (!has_manual)
            {
                database_module.runDatabaseExecute(
                    'DELETE FROM event_overrides WHERE id = ?',
                    [override['id']]
                );
                cleaned++;
            }
        }

        const cleanup_result = {};
        cleanup_result['result'] = 'SUCCESS';
        cleanup_result['cleaned_count'] = cleaned;
        return cleanup_result;
    });

    ipcMain.handle('projection:debugState', async function(event)
    {
        const patterns = database_module.runDatabaseQuery('SELECT id, description, pattern_type, account_id FROM recurring_patterns', []);
        const entries = database_module.runDatabaseQuery('SELECT id, description, entry_type, amount, frequency, is_active FROM manual_entries', []);
        const overrides = database_module.runDatabaseQuery('SELECT * FROM event_overrides', []);

        const debug = {};
        debug['result'] = 'SUCCESS';
        debug['patterns'] = patterns['result'] == 'SUCCESS' ? patterns['data'] : [];
        debug['manual_entries'] = entries['result'] == 'SUCCESS' ? entries['data'] : [];
        debug['overrides'] = overrides['result'] == 'SUCCESS' ? overrides['data'] : [];
        return debug;
    });
}

module.exports = registerProjectionHandlers;
