const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U088_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U088] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u088');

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
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    const db_file = path.join(temp_dir, 'data', 'cashpulse.db');
    if (fs.existsSync(db_file)) fs.unlinkSync(db_file);
});

describe('Future mode uses detected patterns, not actual transactions', function()
{
    test('future mode result has mode=future', function()
    {
        const test_name = 'mode is future';
        const future_date = '2026-05-15';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');
        expect(result['mode']).toBe('future');

        writeLog(test_name, 'PASS', '');
    });

    test('ledger contains events from detected patterns', function()
    {
        const test_name = 'detected patterns in ledger';
        const future_date = '2026-05-15';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');
        expect(result['ledger'].length).toBeGreaterThan(0);

        let has_pattern_event = false;
        for (const entry of result['ledger'])
        {
            if (entry['source'] == 'auto-detected') has_pattern_event = true;
        }
        expect(has_pattern_event).toBe(true);

        writeLog(test_name, 'PASS', 'ledger entries: ' + result['ledger'].length);
    });

    test('all future ledger entries have type=recurring', function()
    {
        const test_name = 'all entries type=recurring';
        const future_date = '2026-05-15';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');

        for (const entry of result['ledger'])
        {
            expect(entry['type']).toBe('recurring');
        }

        writeLog(test_name, 'PASS', '');
    });

    test('detected pattern events have amount_type=Projected', function()
    {
        const test_name = 'auto-detected events are Projected';
        const future_date = '2026-05-15';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');

        let found_auto = false;
        for (const entry of result['ledger'])
        {
            if (entry['source'] == 'auto-detected')
            {
                expect(entry['amount_type']).toBe('Projected');
                found_auto = true;
            }
        }
        expect(found_auto).toBe(true);

        writeLog(test_name, 'PASS', '');
    });
});
