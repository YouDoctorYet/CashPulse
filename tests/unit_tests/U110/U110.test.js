const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U110_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U110] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));
const merchant_normalizer = require(path.resolve('electron-app/src/main/modules/merchant_normalizer/merchant_normalizer.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u110');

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

    database_access.runDatabaseExecute(
        `INSERT INTO recurring_patterns (id, account_id, description, pattern_type, typical_amount, frequency_days, last_occurrence_date, next_projected_date)
         VALUES (70, 1, 'COMCAST CABLE CO ID:1234', 'recurring_expense', 89.99, 30, '2026-03-10', '2026-04-10')`,
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    const db_file = path.join(temp_dir, 'data', 'cashpulse.db');
    if (fs.existsSync(db_file)) fs.unlinkSync(db_file);
});

describe('Convert detected pattern to manual entry', function()
{
    test('creates manual entry with correct type, amount, and frequency', function()
    {
        const test_name = 'manual entry created from pattern';

        const pattern_result = database_access.runDatabaseQuery(
            'SELECT * FROM recurring_patterns WHERE id = ?',
            [70]
        );
        expect(pattern_result['result']).toBe('SUCCESS');
        expect(pattern_result['data'].length).toBe(1);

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

        const cleaned_desc = merchant_normalizer.cleanBankDescription(pattern['description']);

        const insert_result = database_access.runDatabaseExecute(
            `INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active)
             VALUES (?, ?, ?, ?, ?, ?, 1)`,
            [entry_type, cleaned_desc, amount, frequency, day_of_month, pattern['account_id']]
        );
        expect(insert_result['result']).toBe('SUCCESS');

        const entry_result = database_access.runDatabaseQuery(
            'SELECT * FROM manual_entries ORDER BY id DESC LIMIT 1',
            []
        );
        expect(entry_result['result']).toBe('SUCCESS');
        expect(entry_result['data'].length).toBe(1);

        const created_entry = entry_result['data'][0];
        expect(created_entry['entry_type']).toBe('expense');
        expect(created_entry['amount']).toBe(89.99);
        expect(created_entry['frequency']).toBe('monthly');
        expect(created_entry['day_of_month']).toBe(10);
        expect(created_entry['source_account_id']).toBe(1);
        expect(created_entry['is_active']).toBe(1);

        writeLog(test_name, 'PASS', 'entry id: ' + created_entry['id']);
    });

    test('delete_all override inserted for the detected pattern', function()
    {
        const test_name = 'delete_all override for pattern';

        const insert_result = database_access.runDatabaseExecute(
            `INSERT INTO event_overrides (source_type, source_id, override_type, override_date)
             VALUES ('detected_pattern', 70, 'delete_all', '9999-12-31')`,
            []
        );
        expect(insert_result['result']).toBe('SUCCESS');

        const override_result = database_access.runDatabaseQuery(
            "SELECT * FROM event_overrides WHERE source_type = 'detected_pattern' AND source_id = 70",
            []
        );
        expect(override_result['result']).toBe('SUCCESS');
        expect(override_result['data'].length).toBeGreaterThanOrEqual(1);

        let has_delete_all = false;
        for (const ov of override_result['data'])
        {
            if (ov['override_type'] == 'delete_all') has_delete_all = true;
        }
        expect(has_delete_all).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('applyOverridesToEvents filters out events from the suppressed pattern', function()
    {
        const test_name = 'pattern events suppressed';

        const pattern = {};
        pattern['id'] = 70;
        pattern['account_id'] = 1;
        pattern['description'] = 'COMCAST CABLE CO ID:1234';
        pattern['pattern_type'] = 'recurring_expense';
        pattern['typical_amount'] = 89.99;
        pattern['frequency_days'] = 30;
        pattern['override_amount'] = null;
        pattern['override_day_of_month'] = null;
        pattern['next_projected_date'] = '2026-04-10';
        pattern['last_occurrence_date'] = '2026-03-10';

        const pattern_events = projection_engine.generateDetectedPatternEvents(pattern, '2026-04-01', '2026-08-31');
        expect(pattern_events.length).toBeGreaterThanOrEqual(3);

        const override_result = database_access.runDatabaseQuery(
            "SELECT * FROM event_overrides WHERE source_type = 'detected_pattern' AND source_id = 70",
            []
        );
        expect(override_result['result']).toBe('SUCCESS');

        const filtered_events = projection_engine.applyOverridesToEvents(pattern_events, override_result['data']);

        expect(filtered_events.length).toBe(0);

        writeLog(test_name, 'PASS', 'pattern events before: ' + pattern_events.length + ', after: 0');
    });

    test('manual entry events are still generated after conversion', function()
    {
        const test_name = 'manual entry events generated';

        const entry_result = database_access.runDatabaseQuery(
            "SELECT * FROM manual_entries WHERE description LIKE '%Comcast%' ORDER BY id DESC LIMIT 1",
            []
        );
        expect(entry_result['result']).toBe('SUCCESS');
        expect(entry_result['data'].length).toBe(1);

        const created_entry = entry_result['data'][0];
        const entry_events = projection_engine.generateManualEntryEvents(created_entry, '2026-04-01', '2026-08-31');

        expect(entry_events.length).toBeGreaterThanOrEqual(3);

        for (const evt of entry_events)
        {
            expect(evt['source']).toBe('manual');
            expect(evt['amount']).toBe(89.99);
        }

        writeLog(test_name, 'PASS', 'manual events generated: ' + entry_events.length);
    });
});
