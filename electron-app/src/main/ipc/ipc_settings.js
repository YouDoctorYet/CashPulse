const { ipcMain } = require('electron');

function registerSettingsHandlers(database_module)
{
    ipcMain.handle('settings:getAll', async function(event)
    {
        const query_result = database_module.runDatabaseQuery(
            'SELECT setting_key, setting_value FROM settings',
            []
        );

        if (query_result['result'] != 'SUCCESS')
        {
            return { result: 'ERROR', message: query_result['message'] };
        }

        const settings_map = {};
        for (const row_item of query_result['data'])
        {
            settings_map[row_item['setting_key']] = row_item['setting_value'];
        }

        const response_payload = {};
        response_payload['result'] = 'SUCCESS';
        response_payload['data'] = settings_map;
        return response_payload;
    });

    ipcMain.handle('settings:update', async function(event, setting_key, setting_value)
    {
        if (!setting_key) return { result: 'ERROR', message: 'missing setting_key parameter' };
        if (typeof setting_key != 'string') return { result: 'ERROR', message: 'setting_key must be a string' };
        if (setting_value === undefined || setting_value === null) return { result: 'ERROR', message: 'missing setting_value parameter' };

        const update_sql = `
            INSERT INTO settings (setting_key, setting_value, updated_at)
                 VALUES (?, ?, datetime('now'))
            ON CONFLICT(setting_key)
            DO UPDATE SET setting_value = excluded.setting_value,
                          updated_at = excluded.updated_at
        `;

        const exec_result = database_module.runDatabaseExecute(update_sql, [setting_key, String(setting_value)]);

        if (exec_result['result'] != 'SUCCESS')
        {
            return { result: 'ERROR', message: exec_result['message'] };
        }

        const response_payload = {};
        response_payload['result'] = 'SUCCESS';
        return response_payload;
    });
}

module.exports = registerSettingsHandlers;
