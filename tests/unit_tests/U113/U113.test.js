const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U113_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U113] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u113');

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

describe('Past date events and override engine behavior', function()
{
    test('applyOverridesToEvents applies skip_single regardless of date being past or future', function()
    {
        const test_name = 'skip_single works on past dates';

        const past_event = {};
        past_event['date'] = '2026-01-15';
        past_event['entry_id'] = 600;
        past_event['pattern_id'] = null;
        past_event['account_id'] = 1;
        past_event['description'] = 'Gym';
        past_event['entry_type'] = 'expense';
        past_event['amount'] = 50;
        past_event['amount_type'] = 'Actual';
        past_event['source'] = 'manual';

        const future_event = {};
        future_event['date'] = '2026-06-15';
        future_event['entry_id'] = 600;
        future_event['pattern_id'] = null;
        future_event['account_id'] = 1;
        future_event['description'] = 'Gym';
        future_event['entry_type'] = 'expense';
        future_event['amount'] = 50;
        future_event['amount_type'] = 'Actual';
        future_event['source'] = 'manual';

        const events = [past_event, future_event];

        const override_records = [];
        const override_record = {};
        override_record['source_type'] = 'manual_entry';
        override_record['source_id'] = 600;
        override_record['override_type'] = 'skip_single';
        override_record['override_date'] = '2026-01-15';
        override_record['override_amount'] = null;
        override_records.push(override_record);

        const filtered_events = projection_engine.applyOverridesToEvents(events, override_records);

        expect(filtered_events.length).toBe(1);
        expect(filtered_events[0]['date']).toBe('2026-06-15');

        writeLog(test_name, 'PASS', 'past event skipped, future event kept');
    });

    test('applyOverridesToEvents applies edit_single on a past date', function()
    {
        const test_name = 'edit_single works on past dates';

        const past_event = {};
        past_event['date'] = '2026-02-10';
        past_event['entry_id'] = 601;
        past_event['pattern_id'] = null;
        past_event['account_id'] = 1;
        past_event['description'] = 'Insurance';
        past_event['entry_type'] = 'expense';
        past_event['amount'] = 200;
        past_event['amount_type'] = 'Actual';
        past_event['source'] = 'manual';

        const events = [past_event];

        const override_records = [];
        const override_record = {};
        override_record['source_type'] = 'manual_entry';
        override_record['source_id'] = 601;
        override_record['override_type'] = 'edit_single';
        override_record['override_date'] = '2026-02-10';
        override_record['override_amount'] = 180;
        override_records.push(override_record);

        const filtered_events = projection_engine.applyOverridesToEvents(events, override_records);

        expect(filtered_events.length).toBe(1);
        expect(filtered_events[0]['amount']).toBe(180);
        expect(filtered_events[0]['amount_type']).toBe('Override');

        writeLog(test_name, 'PASS', 'past event amount overridden');
    });

    test('override engine does not distinguish past from future (UI responsibility)', function()
    {
        const test_name = 'engine treats all dates equally';

        const events = [];
        const dates = ['2025-12-15', '2026-01-15', '2026-02-15', '2026-05-15', '2026-06-15', '2026-07-15'];
        for (let i = 0; i < dates.length; i++)
        {
            const evt = {};
            evt['date'] = dates[i];
            evt['entry_id'] = 602;
            evt['pattern_id'] = null;
            evt['account_id'] = 1;
            evt['description'] = 'Recurring Bill';
            evt['entry_type'] = 'expense';
            evt['amount'] = 100;
            evt['amount_type'] = 'Actual';
            evt['source'] = 'manual';
            events.push(evt);
        }

        const override_records = [];
        const end_override = {};
        end_override['source_type'] = 'manual_entry';
        end_override['source_id'] = 602;
        end_override['override_type'] = 'end_future';
        end_override['override_date'] = '2026-03-01';
        end_override['override_amount'] = null;
        override_records.push(end_override);

        const filtered_events = projection_engine.applyOverridesToEvents(events, override_records);

        expect(filtered_events.length).toBe(3);

        for (const evt of filtered_events)
        {
            expect(evt['date'] < '2026-03-01').toBe(true);
        }

        writeLog(test_name, 'PASS', 'end_future cuts both past and future dates after cutoff: ' + filtered_events.length + ' remain');
    });

    test('detected pattern events also respond to overrides regardless of date', function()
    {
        const test_name = 'pattern events override regardless of date';

        const events = [];
        const dates = ['2026-01-10', '2026-02-10', '2026-06-10', '2026-07-10'];
        for (let i = 0; i < dates.length; i++)
        {
            const evt = {};
            evt['date'] = dates[i];
            evt['entry_id'] = null;
            evt['pattern_id'] = 80;
            evt['account_id'] = 1;
            evt['description'] = 'Netflix';
            evt['entry_type'] = 'expense';
            evt['amount'] = 15;
            evt['amount_type'] = 'Projected';
            evt['source'] = 'auto-detected';
            events.push(evt);
        }

        const override_records = [];
        const delete_override = {};
        delete_override['source_type'] = 'detected_pattern';
        delete_override['source_id'] = 80;
        delete_override['override_type'] = 'delete_all';
        delete_override['override_date'] = '9999-12-31';
        delete_override['override_amount'] = null;
        override_records.push(delete_override);

        const filtered_events = projection_engine.applyOverridesToEvents(events, override_records);

        expect(filtered_events.length).toBe(0);

        writeLog(test_name, 'PASS', 'all pattern events removed including past dates');
    });
});
