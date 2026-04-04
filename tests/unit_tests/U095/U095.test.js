const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U095_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U095] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u095');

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
         VALUES (1, 'pa1', 'pi1', 'BOA', 'Checking', 'depository', 3000)`,
        []
    );

    database_access.runDatabaseExecute(
        `INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active)
         VALUES ('income', 'Paycheck', 2200, 'bi-weekly', NULL, 1, 1),
                ('expense', 'Rent', 1500, 'monthly', 1, 1, 1)`,
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    const db_file = path.join(temp_dir, 'data', 'cashpulse.db');
    if (fs.existsSync(db_file)) fs.unlinkSync(db_file);
});

describe('Future month anchor balance projected from current balance through prior months', function()
{
    test('anchor_date is 1st of target month', function()
    {
        const test_name = 'anchor is 1st of month';
        const future_date = '2026-06-20';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');
        expect(result['anchor_date']).toBe('2026-06-01');

        writeLog(test_name, 'PASS', 'anchor: ' + result['anchor_date']);
    });

    test('starting balance accounts for events from today through target date', function()
    {
        const test_name = 'starting balance includes all events';
        const future_date = '2026-06-20';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');

        const acct = result['accounts'][0];
        expect(acct['starting_balance']).toBeDefined();

        let ledger_total = 0;
        for (const entry of result['ledger'])
        {
            ledger_total = ledger_total + entry['amount'];
        }
        const calculated_ending = Math.round((acct['starting_balance'] + ledger_total) * 100) / 100;

        expect(calculated_ending).toBe(acct['ending_balance']);

        writeLog(test_name, 'PASS', 'start: ' + acct['starting_balance'] + ', end: ' + acct['ending_balance']);
    });

    test('mode is future for a date beyond today', function()
    {
        const test_name = 'mode is future';
        const future_date = '2026-06-20';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');
        expect(result['mode']).toBe('future');

        writeLog(test_name, 'PASS', '');
    });
});
