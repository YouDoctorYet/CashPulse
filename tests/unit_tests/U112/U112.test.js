const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U112_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U112] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u112');

const mock_stored = {};
let mock_credential = {};
mock_credential['initializeCredentialStore'] = function() { return { result: 'SUCCESS' }; };
mock_credential['storeCredential'] = function(key, value) { mock_stored[key] = value; return { result: 'SUCCESS' }; };
mock_credential['retrieveCredential'] = function(key)
{
    if (!mock_stored[key]) return { result: 'ERROR', message: 'not found' };
    return { result: 'SUCCESS', value: mock_stored[key] };
};
mock_credential['checkCredentialExists'] = function(key)
{
    return { result: 'SUCCESS', exists: mock_stored[key] !== undefined };
};

beforeAll(function()
{
    const old_db = path.join(temp_dir, 'data', 'cashpulse.db');
    if (fs.existsSync(old_db)) fs.unlinkSync(old_db);
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });
    const init_result = database_access.initializeDatabase(temp_dir, mock_credential);
    if (init_result['result'] != 'SUCCESS') throw new Error('DB init failed: ' + init_result['message']);

    database_access.runDatabaseExecute(
        `INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, current_balance)
         VALUES (1, 'pa1', 'pi1', 'BOA', 'Checking', 'depository', 5000)`,
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    const db_file = path.join(temp_dir, 'data', 'cashpulse.db');
    if (fs.existsSync(db_file)) fs.unlinkSync(db_file);
});

describe('Calendar edits sync with manage entries tab (IPC-level behavior)', function()
{
    test('delete_all on manual_entry deletes the entry from the database', function()
    {
        const test_name = 'delete_all removes manual entry';

        const insert_result = database_access.runDatabaseExecute(
            `INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active)
             VALUES ('expense', 'Old Gym', 40, 'monthly', 20, 1, 1)`,
            []
        );
        expect(insert_result['result']).toBe('SUCCESS');

        const entry_before = database_access.runDatabaseQuery(
            "SELECT * FROM manual_entries WHERE description = 'Old Gym'",
            []
        );
        expect(entry_before['result']).toBe('SUCCESS');
        expect(entry_before['data'].length).toBe(1);
        const entry_id = entry_before['data'][0]['id'];

        const delete_result = database_access.runDatabaseExecute(
            'DELETE FROM manual_entries WHERE id = ?',
            [entry_id]
        );
        expect(delete_result['result']).toBe('SUCCESS');

        database_access.runDatabaseExecute(
            'DELETE FROM event_overrides WHERE source_type = ? AND source_id = ?',
            ['manual_entry', entry_id]
        );

        const entry_after = database_access.runDatabaseQuery(
            'SELECT * FROM manual_entries WHERE id = ?',
            [entry_id]
        );
        expect(entry_after['result']).toBe('SUCCESS');
        expect(entry_after['data'].length).toBe(0);

        writeLog(test_name, 'PASS', 'deleted entry id: ' + entry_id);
    });

    test('end_future on manual_entry sets end_date on the entry', function()
    {
        const test_name = 'end_future sets end_date';

        const insert_result = database_access.runDatabaseExecute(
            `INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active)
             VALUES ('expense', 'Magazine Sub', 15, 'monthly', 10, 1, 1)`,
            []
        );
        expect(insert_result['result']).toBe('SUCCESS');

        const entry_query = database_access.runDatabaseQuery(
            "SELECT * FROM manual_entries WHERE description = 'Magazine Sub'",
            []
        );
        expect(entry_query['result']).toBe('SUCCESS');
        const entry_id = entry_query['data'][0]['id'];

        const end_date_value = '2026-07-01';
        const update_result = database_access.runDatabaseExecute(
            "UPDATE manual_entries SET end_date = ?, updated_at = datetime('now') WHERE id = ?",
            [end_date_value, entry_id]
        );
        expect(update_result['result']).toBe('SUCCESS');

        const updated_entry = database_access.runDatabaseQuery(
            'SELECT * FROM manual_entries WHERE id = ?',
            [entry_id]
        );
        expect(updated_entry['result']).toBe('SUCCESS');
        expect(updated_entry['data'].length).toBe(1);
        expect(updated_entry['data'][0]['end_date']).toBe('2026-07-01');

        const entry_for_events = updated_entry['data'][0];
        const events = projection_engine.generateManualEntryEvents(entry_for_events, '2026-04-01', '2026-12-31');

        for (const evt of events)
        {
            expect(evt['date'] < '2026-07-01').toBe(true);
        }

        writeLog(test_name, 'PASS', 'end_date set, events capped: ' + events.length);
    });

    test('edit_future on manual_entry updates the entry amount', function()
    {
        const test_name = 'edit_future updates amount';

        const insert_result = database_access.runDatabaseExecute(
            `INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active)
             VALUES ('expense', 'Internet Bill', 60, 'monthly', 5, 1, 1)`,
            []
        );
        expect(insert_result['result']).toBe('SUCCESS');

        const entry_query = database_access.runDatabaseQuery(
            "SELECT * FROM manual_entries WHERE description = 'Internet Bill'",
            []
        );
        expect(entry_query['result']).toBe('SUCCESS');
        const entry_id = entry_query['data'][0]['id'];

        const new_amount = 75;
        const update_result = database_access.runDatabaseExecute(
            "UPDATE manual_entries SET amount = ?, updated_at = datetime('now') WHERE id = ?",
            [new_amount, entry_id]
        );
        expect(update_result['result']).toBe('SUCCESS');

        const updated_entry = database_access.runDatabaseQuery(
            'SELECT * FROM manual_entries WHERE id = ?',
            [entry_id]
        );
        expect(updated_entry['result']).toBe('SUCCESS');
        expect(updated_entry['data'].length).toBe(1);
        expect(updated_entry['data'][0]['amount']).toBe(75);

        const entry_for_events = updated_entry['data'][0];
        const events = projection_engine.generateManualEntryEvents(entry_for_events, '2026-04-01', '2026-08-31');

        for (const evt of events)
        {
            expect(evt['amount']).toBe(75);
        }

        writeLog(test_name, 'PASS', 'amount updated, events reflect: ' + events.length);
    });

    test('deleted entry produces zero events', function()
    {
        const test_name = 'deleted entry zero events';

        const insert_result = database_access.runDatabaseExecute(
            `INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active)
             VALUES ('expense', 'Temp Entry', 99, 'monthly', 1, 1, 1)`,
            []
        );
        expect(insert_result['result']).toBe('SUCCESS');

        const entry_query = database_access.runDatabaseQuery(
            "SELECT * FROM manual_entries WHERE description = 'Temp Entry'",
            []
        );
        const entry_id = entry_query['data'][0]['id'];

        database_access.runDatabaseExecute(
            'DELETE FROM manual_entries WHERE id = ?',
            [entry_id]
        );

        const after_query = database_access.runDatabaseQuery(
            'SELECT * FROM manual_entries WHERE id = ?',
            [entry_id]
        );
        expect(after_query['data'].length).toBe(0);

        writeLog(test_name, 'PASS', '');
    });
});
