const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U108_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U108] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u108');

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

describe('End future override - stops pattern from specified date forward', function()
{
    test('end_future removes events on and after the specified date', function()
    {
        const test_name = 'end_future removes forward events';

        const manual_entry = {};
        manual_entry['id'] = 400;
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

        const events = projection_engine.generateManualEntryEvents(manual_entry, '2026-04-01', '2026-09-30');
        const original_count = events.length;

        expect(original_count).toBeGreaterThanOrEqual(4);

        const override_records = [];
        const override_record = {};
        override_record['source_type'] = 'manual_entry';
        override_record['source_id'] = 400;
        override_record['override_type'] = 'end_future';
        override_record['override_date'] = '2026-07-01';
        override_record['override_amount'] = null;
        override_records.push(override_record);

        const filtered_events = projection_engine.applyOverridesToEvents(events, override_records);

        for (const evt of filtered_events)
        {
            expect(evt['date'] < '2026-07-01').toBe(true);
        }

        expect(filtered_events.length).toBeLessThan(original_count);

        writeLog(test_name, 'PASS', 'original: ' + original_count + ', after end: ' + filtered_events.length);
    });

    test('events before the end date remain intact', function()
    {
        const test_name = 'events before end date intact';

        const manual_entry = {};
        manual_entry['id'] = 401;
        manual_entry['is_active'] = 1;
        manual_entry['frequency'] = 'monthly';
        manual_entry['entry_type'] = 'expense';
        manual_entry['description'] = 'Utilities';
        manual_entry['amount'] = 120;
        manual_entry['day_of_month'] = 5;
        manual_entry['anchor_date'] = null;
        manual_entry['start_date'] = null;
        manual_entry['end_date'] = null;
        manual_entry['source_account_id'] = 1;
        manual_entry['linked_cc_account_id'] = null;

        const events = projection_engine.generateManualEntryEvents(manual_entry, '2026-04-01', '2026-10-31');

        const override_records = [];
        const override_record = {};
        override_record['source_type'] = 'manual_entry';
        override_record['source_id'] = 401;
        override_record['override_type'] = 'end_future';
        override_record['override_date'] = '2026-08-01';
        override_record['override_amount'] = null;
        override_records.push(override_record);

        const filtered_events = projection_engine.applyOverridesToEvents(events, override_records);

        expect(filtered_events.length).toBeGreaterThanOrEqual(1);

        for (const evt of filtered_events)
        {
            expect(evt['amount']).toBe(120);
            expect(evt['entry_id']).toBe(401);
            expect(evt['description']).toBe('Utilities');
        }

        writeLog(test_name, 'PASS', 'remaining events: ' + filtered_events.length);
    });

    test('end_future on detected pattern events also works', function()
    {
        const test_name = 'end_future on detected pattern';

        const pattern = {};
        pattern['id'] = 50;
        pattern['account_id'] = 1;
        pattern['description'] = 'Netflix';
        pattern['pattern_type'] = 'recurring_expense';
        pattern['typical_amount'] = 15.99;
        pattern['frequency_days'] = 30;
        pattern['override_amount'] = null;
        pattern['override_day_of_month'] = null;
        pattern['next_projected_date'] = '2026-04-10';
        pattern['last_occurrence_date'] = '2026-03-10';

        const events = projection_engine.generateDetectedPatternEvents(pattern, '2026-04-01', '2026-09-30');
        const original_count = events.length;

        expect(original_count).toBeGreaterThanOrEqual(3);

        const override_records = [];
        const override_record = {};
        override_record['source_type'] = 'detected_pattern';
        override_record['source_id'] = 50;
        override_record['override_type'] = 'end_future';
        override_record['override_date'] = '2026-07-01';
        override_record['override_amount'] = null;
        override_records.push(override_record);

        const filtered_events = projection_engine.applyOverridesToEvents(events, override_records);

        for (const evt of filtered_events)
        {
            expect(evt['date'] < '2026-07-01').toBe(true);
        }

        expect(filtered_events.length).toBeLessThan(original_count);

        writeLog(test_name, 'PASS', 'original: ' + original_count + ', after end: ' + filtered_events.length);
    });
});
