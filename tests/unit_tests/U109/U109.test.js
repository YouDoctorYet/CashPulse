const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U109_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U109] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u109');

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

describe('Delete all override - removes pattern entirely from projections', function()
{
    test('delete_all removes all events for a manual entry', function()
    {
        const test_name = 'delete_all manual entry';

        const manual_entry = {};
        manual_entry['id'] = 500;
        manual_entry['is_active'] = 1;
        manual_entry['frequency'] = 'monthly';
        manual_entry['entry_type'] = 'expense';
        manual_entry['description'] = 'Magazine Subscription';
        manual_entry['amount'] = 25;
        manual_entry['day_of_month'] = 10;
        manual_entry['anchor_date'] = null;
        manual_entry['start_date'] = null;
        manual_entry['end_date'] = null;
        manual_entry['source_account_id'] = 1;
        manual_entry['linked_cc_account_id'] = null;

        const events = projection_engine.generateManualEntryEvents(manual_entry, '2026-04-01', '2026-09-30');
        const original_count = events.length;

        expect(original_count).toBeGreaterThanOrEqual(3);

        const override_records = [];
        const override_record = {};
        override_record['source_type'] = 'manual_entry';
        override_record['source_id'] = 500;
        override_record['override_type'] = 'delete_all';
        override_record['override_date'] = '9999-12-31';
        override_record['override_amount'] = null;
        override_records.push(override_record);

        const filtered_events = projection_engine.applyOverridesToEvents(events, override_records);

        expect(filtered_events.length).toBe(0);

        writeLog(test_name, 'PASS', 'original: ' + original_count + ', after delete: 0');
    });

    test('delete_all removes all events for a detected pattern', function()
    {
        const test_name = 'delete_all detected pattern';

        const pattern = {};
        pattern['id'] = 60;
        pattern['account_id'] = 1;
        pattern['description'] = 'Hulu';
        pattern['pattern_type'] = 'recurring_expense';
        pattern['typical_amount'] = 12.99;
        pattern['frequency_days'] = 30;
        pattern['override_amount'] = null;
        pattern['override_day_of_month'] = null;
        pattern['next_projected_date'] = '2026-04-15';
        pattern['last_occurrence_date'] = '2026-03-15';

        const events = projection_engine.generateDetectedPatternEvents(pattern, '2026-04-01', '2026-08-31');
        const original_count = events.length;

        expect(original_count).toBeGreaterThanOrEqual(3);

        const override_records = [];
        const override_record = {};
        override_record['source_type'] = 'detected_pattern';
        override_record['source_id'] = 60;
        override_record['override_type'] = 'delete_all';
        override_record['override_date'] = '9999-12-31';
        override_record['override_amount'] = null;
        override_records.push(override_record);

        const filtered_events = projection_engine.applyOverridesToEvents(events, override_records);

        expect(filtered_events.length).toBe(0);

        writeLog(test_name, 'PASS', 'original: ' + original_count + ', after delete: 0');
    });

    test('delete_all on one source does not affect events from a different source', function()
    {
        const test_name = 'delete_all leaves other sources';

        const entry_a = {};
        entry_a['id'] = 501;
        entry_a['is_active'] = 1;
        entry_a['frequency'] = 'monthly';
        entry_a['entry_type'] = 'expense';
        entry_a['description'] = 'Spotify';
        entry_a['amount'] = 10;
        entry_a['day_of_month'] = 5;
        entry_a['anchor_date'] = null;
        entry_a['start_date'] = null;
        entry_a['end_date'] = null;
        entry_a['source_account_id'] = 1;
        entry_a['linked_cc_account_id'] = null;

        const entry_b = {};
        entry_b['id'] = 502;
        entry_b['is_active'] = 1;
        entry_b['frequency'] = 'monthly';
        entry_b['entry_type'] = 'expense';
        entry_b['description'] = 'Apple Music';
        entry_b['amount'] = 11;
        entry_b['day_of_month'] = 12;
        entry_b['anchor_date'] = null;
        entry_b['start_date'] = null;
        entry_b['end_date'] = null;
        entry_b['source_account_id'] = 1;
        entry_b['linked_cc_account_id'] = null;

        const events_a = projection_engine.generateManualEntryEvents(entry_a, '2026-04-01', '2026-07-31');
        const events_b = projection_engine.generateManualEntryEvents(entry_b, '2026-04-01', '2026-07-31');

        const all_events = [];
        for (const evt of events_a) all_events.push(evt);
        for (const evt of events_b) all_events.push(evt);

        const override_records = [];
        const override_record = {};
        override_record['source_type'] = 'manual_entry';
        override_record['source_id'] = 501;
        override_record['override_type'] = 'delete_all';
        override_record['override_date'] = '9999-12-31';
        override_record['override_amount'] = null;
        override_records.push(override_record);

        const filtered_events = projection_engine.applyOverridesToEvents(all_events, override_records);

        expect(filtered_events.length).toBe(events_b.length);

        for (const evt of filtered_events)
        {
            expect(evt['entry_id']).toBe(502);
            expect(evt['description']).toBe('Apple Music');
        }

        writeLog(test_name, 'PASS', 'deleted source A: ' + events_a.length + ', kept source B: ' + filtered_events.length);
    });
});
