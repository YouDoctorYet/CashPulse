const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U104_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U104] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u104');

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
         VALUES (1, 'pa1', 'pi1', 'BOA', 'Checking', 'depository', 6000)`,
        []
    );

    database_access.runDatabaseExecute(
        `INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active)
         VALUES ('income', 'Employer Paycheck', 2200, 'bi-weekly', null, 1, 1),
                ('expense', 'Rent Payment', 1800, 'monthly', 1, 1, 1),
                ('expense', 'Car Insurance', 150, 'monthly', 15, 1, 1)`,
        []
    );

    database_access.runDatabaseExecute(
        `UPDATE manual_entries SET anchor_date = '2026-04-04' WHERE description = 'Employer Paycheck'`,
        []
    );

    database_access.runDatabaseExecute(
        `INSERT INTO recurring_patterns (account_id, description, pattern_type, typical_amount, frequency_days, last_occurrence_date, next_projected_date)
         VALUES (1, 'Electric Bill', 'recurring_expense', 120, 30, '2026-03-20', '2026-04-20')`,
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    const db_file = path.join(temp_dir, 'data', 'cashpulse.db');
    if (fs.existsSync(db_file)) fs.unlinkSync(db_file);
});

describe('No Other category appears for future dates', function()
{
    test('no ledger entry has type other in future mode', function()
    {
        const test_name = 'no type=other in future';
        const result = projection_engine.calculateProjection('2026-05-15', database_access);

        expect(result['result']).toBe('SUCCESS');
        expect(result['mode']).toBe('future');
        expect(result['ledger'].length).toBeGreaterThan(0);

        for (const entry of result['ledger'])
        {
            expect(entry['type']).not.toBe('other');
        }

        writeLog(test_name, 'PASS', 'ledger length: ' + result['ledger'].length);
    });

    test('all future ledger entries have type recurring', function()
    {
        const test_name = 'all entries type=recurring';
        const result = projection_engine.calculateProjection('2026-05-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        for (const entry of result['ledger'])
        {
            expect(entry['type']).toBe('recurring');
        }

        writeLog(test_name, 'PASS', '');
    });

    test('future mode has no other_details arrays in ledger', function()
    {
        const test_name = 'no other_details in future';
        const result = projection_engine.calculateProjection('2026-05-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        for (const entry of result['ledger'])
        {
            expect(entry['other_details']).toBeUndefined();
        }

        writeLog(test_name, 'PASS', '');
    });

    test('manual entry events appear with correct source', function()
    {
        const test_name = 'manual events have source=manual';
        const result = projection_engine.calculateProjection('2026-05-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        let has_manual_rent = false;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Rent Payment' && entry['source'] == 'manual')
            {
                has_manual_rent = true;
            }
        }
        expect(has_manual_rent).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('auto-detected pattern events appear with correct source', function()
    {
        const test_name = 'auto-detected events have correct source';
        const result = projection_engine.calculateProjection('2026-05-25', database_access);

        expect(result['result']).toBe('SUCCESS');

        let has_auto_electric = false;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Electric Bill' && entry['source'] == 'auto-detected')
            {
                has_auto_electric = true;
            }
        }
        expect(has_auto_electric).toBe(true);

        writeLog(test_name, 'PASS', '');
    });
});
