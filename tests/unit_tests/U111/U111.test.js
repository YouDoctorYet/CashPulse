const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U111_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U111] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u111');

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

describe('Adding event from calendar creates correct one-time entry', function()
{
    test('one-time manual entry is inserted into the database correctly', function()
    {
        const test_name = 'one-time entry inserted';

        const insert_result = database_access.runDatabaseExecute(
            `INSERT INTO manual_entries (entry_type, description, amount, frequency, anchor_date, source_account_id, is_active)
             VALUES ('expense', 'Car Repair', 450, 'one-time', '2026-05-20', 1, 1)`,
            []
        );
        expect(insert_result['result']).toBe('SUCCESS');

        const query_result = database_access.runDatabaseQuery(
            "SELECT * FROM manual_entries WHERE description = 'Car Repair'",
            []
        );
        expect(query_result['result']).toBe('SUCCESS');
        expect(query_result['data'].length).toBe(1);

        const entry = query_result['data'][0];
        expect(entry['entry_type']).toBe('expense');
        expect(entry['amount']).toBe(450);
        expect(entry['frequency']).toBe('one-time');
        expect(entry['anchor_date']).toBe('2026-05-20');
        expect(entry['source_account_id']).toBe(1);
        expect(entry['is_active']).toBe(1);

        writeLog(test_name, 'PASS', 'entry id: ' + entry['id']);
    });

    test('one-time entry generates event on the correct date', function()
    {
        const test_name = 'one-time event on correct date';

        const query_result = database_access.runDatabaseQuery(
            "SELECT * FROM manual_entries WHERE description = 'Car Repair'",
            []
        );
        expect(query_result['result']).toBe('SUCCESS');
        const entry = query_result['data'][0];

        const events = projection_engine.generateManualEntryEvents(entry, '2026-04-01', '2026-07-31');

        expect(events.length).toBe(1);
        expect(events[0]['date']).toBe('2026-05-20');
        expect(events[0]['description']).toBe('Car Repair');
        expect(events[0]['amount']).toBe(450);
        expect(events[0]['entry_type']).toBe('expense');
        expect(events[0]['account_id']).toBe(1);
        expect(events[0]['source']).toBe('manual');

        writeLog(test_name, 'PASS', '');
    });

    test('one-time entry does not appear outside its date range', function()
    {
        const test_name = 'one-time not outside range';

        const query_result = database_access.runDatabaseQuery(
            "SELECT * FROM manual_entries WHERE description = 'Car Repair'",
            []
        );
        expect(query_result['result']).toBe('SUCCESS');
        const entry = query_result['data'][0];

        const events_before = projection_engine.generateManualEntryEvents(entry, '2026-01-01', '2026-04-30');
        expect(events_before.length).toBe(0);

        const events_after = projection_engine.generateManualEntryEvents(entry, '2026-06-01', '2026-12-31');
        expect(events_after.length).toBe(0);

        writeLog(test_name, 'PASS', '');
    });

    test('one-time income entry from calendar works correctly', function()
    {
        const test_name = 'one-time income entry';

        const insert_result = database_access.runDatabaseExecute(
            `INSERT INTO manual_entries (entry_type, description, amount, frequency, anchor_date, source_account_id, is_active)
             VALUES ('income', 'Tax Refund', 1200, 'one-time', '2026-06-15', 1, 1)`,
            []
        );
        expect(insert_result['result']).toBe('SUCCESS');

        const query_result = database_access.runDatabaseQuery(
            "SELECT * FROM manual_entries WHERE description = 'Tax Refund'",
            []
        );
        expect(query_result['result']).toBe('SUCCESS');
        const entry = query_result['data'][0];

        const events = projection_engine.generateManualEntryEvents(entry, '2026-04-01', '2026-08-31');

        expect(events.length).toBe(1);
        expect(events[0]['date']).toBe('2026-06-15');
        expect(events[0]['entry_type']).toBe('income');
        expect(events[0]['amount']).toBe(1200);

        writeLog(test_name, 'PASS', '');
    });
});
