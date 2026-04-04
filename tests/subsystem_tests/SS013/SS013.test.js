const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_SS013_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [SS013] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));
const merchant_normalizer = require(path.resolve('electron-app/src/main/modules/merchant_normalizer/merchant_normalizer.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_ss013');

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

const future_date = '2026-07-15';

let rent_entry_id = null;
let utils_entry_id = null;
let pattern_id_netflix = null;

beforeAll(function()
{
    const old_db = path.join(temp_dir, 'data', 'cashpulse.db');
    if (fs.existsSync(old_db)) fs.unlinkSync(old_db);
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });
    const init_result = database_access.initializeDatabase(temp_dir, mock_credential);
    if (init_result['result'] != 'SUCCESS') throw new Error('DB init failed: ' + init_result['message']);

    database_access.runDatabaseExecute(
        `INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, current_balance, custom_display_name)
         VALUES (1, 'pa1', 'pi1', 'BOA', 'Adv Plus Banking', 'depository', 6000, 'BOA Checking'),
                (2, 'pa2', 'pi2', 'Chase', 'Total Checking', 'depository', 3000, 'Chase Checking')`,
        []
    );

    database_access.runDatabaseExecute(
        `INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active)
         VALUES ('expense', 'Rent', 2500, 'monthly', 1, 1, 1),
                ('expense', 'Utilities', 150, 'monthly', 15, 1, 1),
                ('income', 'Paycheck BOA', 2200, 'bi-weekly', NULL, 1, 1)`,
        []
    );

    const rent_query = database_access.runDatabaseQuery(
        "SELECT id FROM manual_entries WHERE description = 'Rent'",
        []
    );
    rent_entry_id = rent_query['data'][0]['id'];

    const utils_query = database_access.runDatabaseQuery(
        "SELECT id FROM manual_entries WHERE description = 'Utilities'",
        []
    );
    utils_entry_id = utils_query['data'][0]['id'];

    database_access.runDatabaseExecute(
        `INSERT INTO recurring_patterns (id, account_id, description, pattern_type, typical_amount, frequency_days, last_occurrence_date, next_projected_date)
         VALUES (90, 2, 'NETFLIX.COM', 'recurring_expense', 15.49, 30, '2026-03-08', '2026-04-08'),
                (91, 1, 'Some Expense Dup', 'recurring_expense', 2500, 30, '2026-03-01', '2026-04-01')`,
        []
    );
    pattern_id_netflix = 90;
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    const db_file = path.join(temp_dir, 'data', 'cashpulse.db');
    if (fs.existsSync(db_file)) fs.unlinkSync(db_file);
});

describe('Full calendar event management integration', function()
{
    test('baseline projection returns events from manual entries and detected patterns', function()
    {
        const test_name = 'baseline projection';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');
        expect(result['ledger'].length).toBeGreaterThanOrEqual(3);

        let has_rent = false;
        let has_utilities = false;
        let has_netflix = false;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Rent') has_rent = true;
            if (entry['description'] == 'Utilities') has_utilities = true;
            if (entry['description'] == 'NETFLIX.COM') has_netflix = true;
        }
        expect(has_rent).toBe(true);
        expect(has_utilities).toBe(true);
        expect(has_netflix).toBe(true);

        writeLog(test_name, 'PASS', 'ledger entries: ' + result['ledger'].length);
    });

    test('edit_single override changes only one rent occurrence in projection', function()
    {
        const test_name = 'edit_single rent in projection';

        database_access.runDatabaseExecute(
            `INSERT INTO event_overrides (source_type, source_id, override_type, override_date, override_amount)
             VALUES ('manual_entry', ?, 'edit_single', '2026-07-01', 2600)`,
            [rent_entry_id]
        );

        const result = projection_engine.calculateProjection(future_date, database_access);
        expect(result['result']).toBe('SUCCESS');

        let rent_july = null;
        for (const entry of result['ledger'])
        {
            if (entry['description'] != 'Rent') continue;
            if (entry['date'] == '2026-07-01')
            {
                rent_july = entry;
            }
        }

        expect(rent_july).not.toBeNull();
        expect(Math.abs(rent_july['amount'])).toBe(2600);
        expect(rent_july['amount_type']).toBe('Override');

        writeLog(test_name, 'PASS', 'july rent: ' + (rent_july ? rent_july['amount'] : 'null'));
    });

    test('skip_single override removes one utilities occurrence from projection', function()
    {
        const test_name = 'skip_single utilities in projection';

        database_access.runDatabaseExecute(
            `INSERT INTO event_overrides (source_type, source_id, override_type, override_date)
             VALUES ('manual_entry', ?, 'skip_single', '2026-05-15')`,
            [utils_entry_id]
        );

        const result = projection_engine.calculateProjection(future_date, database_access);
        expect(result['result']).toBe('SUCCESS');

        let utils_may_found = false;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Utilities' && entry['date'] == '2026-05-15')
            {
                utils_may_found = true;
            }
        }
        expect(utils_may_found).toBe(false);

        let has_other_utils = false;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Utilities' && entry['date'] != '2026-05-15')
            {
                has_other_utils = true;
            }
        }
        expect(has_other_utils).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('end_future override on detected pattern stops it from appearing', function()
    {
        const test_name = 'end_future on Netflix pattern';

        const pre_result = projection_engine.calculateProjection(future_date, database_access);
        let netflix_exists_before_override = false;
        for (const entry of pre_result['ledger'])
        {
            if (entry['description'] == 'NETFLIX.COM') netflix_exists_before_override = true;
        }
        expect(netflix_exists_before_override).toBe(true);

        database_access.runDatabaseExecute(
            `INSERT INTO event_overrides (source_type, source_id, override_type, override_date)
             VALUES ('detected_pattern', ?, 'end_future', '2026-07-05')`,
            [pattern_id_netflix]
        );

        const result = projection_engine.calculateProjection(future_date, database_access);
        expect(result['result']).toBe('SUCCESS');

        let netflix_after_cutoff = false;
        for (const entry of result['ledger'])
        {
            if (entry['description'] != 'NETFLIX.COM') continue;
            if (entry['date'] >= '2026-07-05') netflix_after_cutoff = true;
        }

        expect(netflix_after_cutoff).toBe(false);

        writeLog(test_name, 'PASS', '');
    });

    test('delete_all on manual entry removes it from database and projection', function()
    {
        const test_name = 'delete_all on utilities manual entry';

        database_access.runDatabaseExecute(
            'DELETE FROM manual_entries WHERE id = ?',
            [utils_entry_id]
        );
        database_access.runDatabaseExecute(
            'DELETE FROM event_overrides WHERE source_type = ? AND source_id = ?',
            ['manual_entry', utils_entry_id]
        );

        const entry_check = database_access.runDatabaseQuery(
            'SELECT * FROM manual_entries WHERE id = ?',
            [utils_entry_id]
        );
        expect(entry_check['data'].length).toBe(0);

        const result = projection_engine.calculateProjection(future_date, database_access);
        expect(result['result']).toBe('SUCCESS');

        let has_utilities = false;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Utilities') has_utilities = true;
        }
        expect(has_utilities).toBe(false);

        writeLog(test_name, 'PASS', '');
    });

    test('convert pattern to manual entry — events still present but from manual source', function()
    {
        const test_name = 'convert Netflix pattern to manual entry';

        database_access.runDatabaseExecute(
            "DELETE FROM event_overrides WHERE source_type = 'detected_pattern' AND source_id = ?",
            [pattern_id_netflix]
        );

        const pattern_result = database_access.runDatabaseQuery(
            'SELECT * FROM recurring_patterns WHERE id = ?',
            [pattern_id_netflix]
        );
        expect(pattern_result['result']).toBe('SUCCESS');
        const pattern = pattern_result['data'][0];

        const entry_type = 'expense';
        const amount = pattern['typical_amount'];
        const cleaned_desc = merchant_normalizer.cleanBankDescription(pattern['description']);

        let day_of_month = null;
        if (pattern['last_occurrence_date'])
        {
            day_of_month = parseInt(pattern['last_occurrence_date'].substring(8, 10));
        }

        database_access.runDatabaseExecute(
            `INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active)
             VALUES (?, ?, ?, 'monthly', ?, ?, 1)`,
            [entry_type, cleaned_desc, amount, day_of_month, pattern['account_id']]
        );

        database_access.runDatabaseExecute(
            `INSERT INTO event_overrides (source_type, source_id, override_type, override_date)
             VALUES ('detected_pattern', ?, 'delete_all', '9999-12-31')`,
            [pattern_id_netflix]
        );

        const result = projection_engine.calculateProjection(future_date, database_access);
        expect(result['result']).toBe('SUCCESS');

        let manual_netflix_count = 0;
        let pattern_netflix_count = 0;
        for (const entry of result['ledger'])
        {
            const desc_lower = entry['description'].toLowerCase();
            if (desc_lower.indexOf('netflix') == -1) continue;

            if (entry['source'] == 'manual')
            {
                manual_netflix_count++;
            }
            if (entry['source'] == 'auto-detected')
            {
                pattern_netflix_count++;
            }
        }

        expect(manual_netflix_count).toBeGreaterThanOrEqual(1);
        expect(pattern_netflix_count).toBe(0);

        writeLog(test_name, 'PASS', 'manual netflix: ' + manual_netflix_count + ', pattern netflix: ' + pattern_netflix_count);
    });

    test('multiple overrides applied correctly in single projection run', function()
    {
        const test_name = 'multiple overrides in one projection';

        const result = projection_engine.calculateProjection(future_date, database_access);
        expect(result['result']).toBe('SUCCESS');

        let has_utilities = false;
        let pattern_netflix = false;
        let has_rent = false;
        let has_manual_netflix = false;

        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Utilities') has_utilities = true;
            if (entry['description'] == 'Rent') has_rent = true;

            const desc_lower = entry['description'].toLowerCase();
            if (desc_lower.indexOf('netflix') >= 0 && entry['source'] == 'auto-detected')
            {
                pattern_netflix = true;
            }
            if (desc_lower.indexOf('netflix') >= 0 && entry['source'] == 'manual')
            {
                has_manual_netflix = true;
            }
        }

        expect(has_utilities).toBe(false);
        expect(pattern_netflix).toBe(false);
        expect(has_rent).toBe(true);
        expect(has_manual_netflix).toBe(true);

        writeLog(test_name, 'PASS', 'all overrides verified in combined projection');
    });

    test('projection still produces valid accounts and running balances after all overrides', function()
    {
        const test_name = 'valid structure after overrides';

        const result = projection_engine.calculateProjection(future_date, database_access);
        expect(result['result']).toBe('SUCCESS');
        expect(result['mode']).toBe('future');
        expect(result['accounts'].length).toBeGreaterThanOrEqual(1);

        for (const acct of result['accounts'])
        {
            expect(acct['account_id']).toBeDefined();
            expect(acct['display_name']).toBeDefined();
            expect(typeof acct['starting_balance']).toBe('number');
            expect(typeof acct['ending_balance']).toBe('number');
        }

        for (const entry of result['ledger'])
        {
            expect(entry['date']).toBeDefined();
            expect(entry['description']).toBeDefined();
            expect(typeof entry['amount']).toBe('number');
            expect(typeof entry['running_balance']).toBe('number');
        }

        writeLog(test_name, 'PASS', 'accounts: ' + result['accounts'].length + ', ledger: ' + result['ledger'].length);
    });
});
