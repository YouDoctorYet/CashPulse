const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U107_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U107] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u107');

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

describe('Skip single override - removes one occurrence, others remain', function()
{
    test('skip_single removes the targeted date from events', function()
    {
        const test_name = 'skip_single removes one date';

        const manual_entry = {};
        manual_entry['id'] = 300;
        manual_entry['is_active'] = 1;
        manual_entry['frequency'] = 'monthly';
        manual_entry['entry_type'] = 'expense';
        manual_entry['description'] = 'Gym Membership';
        manual_entry['amount'] = 50;
        manual_entry['day_of_month'] = 15;
        manual_entry['anchor_date'] = null;
        manual_entry['start_date'] = null;
        manual_entry['end_date'] = null;
        manual_entry['source_account_id'] = 1;
        manual_entry['linked_cc_account_id'] = null;

        const events = projection_engine.generateManualEntryEvents(manual_entry, '2026-04-01', '2026-08-31');
        const original_count = events.length;

        expect(original_count).toBeGreaterThanOrEqual(3);

        const override_records = [];
        const override_record = {};
        override_record['source_type'] = 'manual_entry';
        override_record['source_id'] = 300;
        override_record['override_type'] = 'skip_single';
        override_record['override_date'] = '2026-06-15';
        override_record['override_amount'] = null;
        override_records.push(override_record);

        const filtered_events = projection_engine.applyOverridesToEvents(events, override_records);

        expect(filtered_events.length).toBe(original_count - 1);

        for (const evt of filtered_events)
        {
            expect(evt['date']).not.toBe('2026-06-15');
        }

        writeLog(test_name, 'PASS', 'original: ' + original_count + ', after skip: ' + filtered_events.length);
    });

    test('other dates remain intact after skip_single', function()
    {
        const test_name = 'other dates intact after skip';

        const manual_entry = {};
        manual_entry['id'] = 301;
        manual_entry['is_active'] = 1;
        manual_entry['frequency'] = 'monthly';
        manual_entry['entry_type'] = 'expense';
        manual_entry['description'] = 'Phone Bill';
        manual_entry['amount'] = 80;
        manual_entry['day_of_month'] = 25;
        manual_entry['anchor_date'] = null;
        manual_entry['start_date'] = null;
        manual_entry['end_date'] = null;
        manual_entry['source_account_id'] = 1;
        manual_entry['linked_cc_account_id'] = null;

        const events = projection_engine.generateManualEntryEvents(manual_entry, '2026-04-01', '2026-07-31');

        const override_records = [];
        const override_record = {};
        override_record['source_type'] = 'manual_entry';
        override_record['source_id'] = 301;
        override_record['override_type'] = 'skip_single';
        override_record['override_date'] = '2026-05-25';
        override_record['override_amount'] = null;
        override_records.push(override_record);

        const filtered_events = projection_engine.applyOverridesToEvents(events, override_records);

        for (const evt of filtered_events)
        {
            expect(evt['amount']).toBe(80);
            expect(evt['entry_id']).toBe(301);
            expect(evt['description']).toBe('Phone Bill');
        }

        writeLog(test_name, 'PASS', 'remaining events: ' + filtered_events.length);
    });

    test('skip_single on non-existent date does not change event count', function()
    {
        const test_name = 'skip non-existent date no change';

        const manual_entry = {};
        manual_entry['id'] = 302;
        manual_entry['is_active'] = 1;
        manual_entry['frequency'] = 'monthly';
        manual_entry['entry_type'] = 'expense';
        manual_entry['description'] = 'Streaming';
        manual_entry['amount'] = 15;
        manual_entry['day_of_month'] = 10;
        manual_entry['anchor_date'] = null;
        manual_entry['start_date'] = null;
        manual_entry['end_date'] = null;
        manual_entry['source_account_id'] = 1;
        manual_entry['linked_cc_account_id'] = null;

        const events = projection_engine.generateManualEntryEvents(manual_entry, '2026-04-01', '2026-06-30');
        const original_count = events.length;

        const override_records = [];
        const override_record = {};
        override_record['source_type'] = 'manual_entry';
        override_record['source_id'] = 302;
        override_record['override_type'] = 'skip_single';
        override_record['override_date'] = '2026-04-20';
        override_record['override_amount'] = null;
        override_records.push(override_record);

        const filtered_events = projection_engine.applyOverridesToEvents(events, override_records);

        expect(filtered_events.length).toBe(original_count);

        writeLog(test_name, 'PASS', 'count unchanged: ' + filtered_events.length);
    });
});
