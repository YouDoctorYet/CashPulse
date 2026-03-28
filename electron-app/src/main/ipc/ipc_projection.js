const { ipcMain } = require('electron');

function registerProjectionHandlers(database_module, recurring_detector_module, projection_engine_module)
{
    ipcMain.handle('projection:detectAndSave', async function(event)
    {
        return recurring_detector_module.detectRecurringPatterns(database_module);
    });

    ipcMain.handle('projection:getPatterns', async function(event)
    {
        return database_module.runDatabaseQuery(
            `SELECT rp.id, rp.pattern_type, rp.account_id, rp.description,
                    rp.typical_amount, rp.frequency_days, rp.last_occurrence_date,
                    rp.next_projected_date, rp.is_user_override, rp.override_amount,
                    rp.override_day_of_month, a.account_name
               FROM recurring_patterns rp
               JOIN accounts a ON rp.account_id = a.id
              ORDER BY rp.pattern_type, rp.account_id`,
            []
        );
    });

    ipcMain.handle('projection:calculateProjection', async function(event, target_date)
    {
        if (!target_date) return { result: 'ERROR', message: 'missing target_date parameter' };
        if (typeof target_date != 'string') return { result: 'ERROR', message: 'target_date must be a string' };

        return projection_engine_module.calculateProjection(target_date, database_module);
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
}

module.exports = registerProjectionHandlers;
