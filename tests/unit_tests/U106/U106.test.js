const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U106_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U106] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u106');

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

describe('Edit future override - updates amount from override date forward', function()
{
    test('edit_future changes amount on and after the override date', function()
    {
        const test_name = 'edit_future changes forward dates';

        const manual_entry = {};
        manual_entry['id'] = 200;
        manual_entry['is_active'] = 1;
        manual_entry['frequency'] = 'monthly';
        manual_entry['entry_type'] = 'expense';
        manual_entry['description'] = 'Rent Payment';
        manual_entry['amount'] = 2000;
        manual_entry['day_of_month'] = 1;
        manual_entry['anchor_date'] = null;
        manual_entry['start_date'] = null;
        manual_entry['end_date'] = null;
        manual_entry['source_account_id'] = 1;
        manual_entry['linked_cc_account_id'] = null;

        const events = projection_engine.generateManualEntryEvents(manual_entry, '2026-04-01', '2026-09-30');

        expect(events.length).toBeGreaterThanOrEqual(4);

        const override_records = [];
        const override_record = {};
        override_record['source_type'] = 'manual_entry';
        override_record['source_id'] = 200;
        override_record['override_type'] = 'edit_future';
        override_record['override_date'] = '2026-07-01';
        override_record['override_amount'] = 2200;
        override_records.push(override_record);

        const filtered_events = projection_engine.applyOverridesToEvents(events, override_records);

        expect(filtered_events.length).toBe(events.length);

        let before_count = 0;
        let after_count = 0;
        for (const evt of filtered_events)
        {
            if (evt['date'] < '2026-07-01')
            {
                expect(evt['amount']).toBe(2000);
                before_count++;
            }
            if (evt['date'] >= '2026-07-01')
            {
                expect(evt['amount']).toBe(2200);
                expect(evt['amount_type']).toBe('Override');
                after_count++;
            }
        }

        expect(before_count).toBeGreaterThanOrEqual(1);
        expect(after_count).toBeGreaterThanOrEqual(1);

        writeLog(test_name, 'PASS', 'before: ' + before_count + ', after: ' + after_count);
    });

    test('events exactly on the override date receive the new amount', function()
    {
        const test_name = 'exact date gets new amount';

        const manual_entry = {};
        manual_entry['id'] = 201;
        manual_entry['is_active'] = 1;
        manual_entry['frequency'] = 'monthly';
        manual_entry['entry_type'] = 'expense';
        manual_entry['description'] = 'Car Insurance';
        manual_entry['amount'] = 150;
        manual_entry['day_of_month'] = 20;
        manual_entry['anchor_date'] = null;
        manual_entry['start_date'] = null;
        manual_entry['end_date'] = null;
        manual_entry['source_account_id'] = 1;
        manual_entry['linked_cc_account_id'] = null;

        const events = projection_engine.generateManualEntryEvents(manual_entry, '2026-04-01', '2026-08-31');

        const override_records = [];
        const override_record = {};
        override_record['source_type'] = 'manual_entry';
        override_record['source_id'] = 201;
        override_record['override_type'] = 'edit_future';
        override_record['override_date'] = '2026-06-20';
        override_record['override_amount'] = 175;
        override_records.push(override_record);

        const filtered_events = projection_engine.applyOverridesToEvents(events, override_records);

        let found_exact = false;
        for (const evt of filtered_events)
        {
            if (evt['date'] == '2026-06-20')
            {
                expect(evt['amount']).toBe(175);
                expect(evt['amount_type']).toBe('Override');
                found_exact = true;
            }
        }

        expect(found_exact).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('edit_future does not affect events before the override date', function()
    {
        const test_name = 'before dates untouched';

        const manual_entry = {};
        manual_entry['id'] = 202;
        manual_entry['is_active'] = 1;
        manual_entry['frequency'] = 'monthly';
        manual_entry['entry_type'] = 'income';
        manual_entry['description'] = 'Side Gig';
        manual_entry['amount'] = 500;
        manual_entry['day_of_month'] = 5;
        manual_entry['anchor_date'] = null;
        manual_entry['start_date'] = null;
        manual_entry['end_date'] = null;
        manual_entry['source_account_id'] = 1;
        manual_entry['linked_cc_account_id'] = null;

        const events = projection_engine.generateManualEntryEvents(manual_entry, '2026-04-01', '2026-09-30');

        const override_records = [];
        const override_record = {};
        override_record['source_type'] = 'manual_entry';
        override_record['source_id'] = 202;
        override_record['override_type'] = 'edit_future';
        override_record['override_date'] = '2026-08-01';
        override_record['override_amount'] = 600;
        override_records.push(override_record);

        const filtered_events = projection_engine.applyOverridesToEvents(events, override_records);

        for (const evt of filtered_events)
        {
            if (evt['date'] < '2026-08-01')
            {
                expect(evt['amount']).toBe(500);
                expect(evt['amount_type']).toBe('Actual');
            }
        }

        writeLog(test_name, 'PASS', 'total: ' + filtered_events.length);
    });
});
