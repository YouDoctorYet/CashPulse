const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U089_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U089] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u089');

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
        `INSERT INTO recurring_patterns (account_id, description, pattern_type, typical_amount, frequency_days, last_occurrence_date, next_projected_date)
         VALUES (1, 'Employer Paycheck', 'paycheck', 2200, 14, '2026-03-28', '2026-04-11'),
                (1, 'Rent Payment', 'recurring_expense', 1500, 30, '2026-03-01', '2026-04-01')`,
        []
    );

    database_access.runDatabaseExecute(
        `INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active)
         VALUES ('expense', 'Rent Payment', 1500, 'monthly', 1, 1, 1)`,
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    const db_file = path.join(temp_dir, 'data', 'cashpulse.db');
    if (fs.existsSync(db_file)) fs.unlinkSync(db_file);
});

describe('Manual entries override matching detected patterns (no double counting)', function()
{
    test('rent appears only once from manual entry, not also from detected pattern', function()
    {
        const test_name = 'no double count on rent';
        const future_date = '2026-05-15';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');

        let rent_count = 0;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Rent Payment' && entry['date'] == '2026-05-01') rent_count++;
        }
        expect(rent_count).toBe(1);

        writeLog(test_name, 'PASS', 'rent events on May 1: ' + rent_count);
    });

    test('manual entry source is manual, not auto-detected', function()
    {
        const test_name = 'manual entry has source=manual';
        const future_date = '2026-05-15';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');

        let manual_rent = null;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Rent Payment') manual_rent = entry;
        }

        expect(manual_rent).not.toBeNull();
        expect(manual_rent['source']).toBe('manual');

        writeLog(test_name, 'PASS', 'source: ' + manual_rent['source']);
    });

    test('non-matching detected pattern still appears', function()
    {
        const test_name = 'paycheck pattern still present';
        const future_date = '2026-05-15';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');

        let has_paycheck = false;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Employer Paycheck') has_paycheck = true;
        }
        expect(has_paycheck).toBe(true);

        writeLog(test_name, 'PASS', '');
    });
});
