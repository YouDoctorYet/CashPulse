const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U101_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U101] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u101');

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
         VALUES (1, 'pa1', 'pi1', 'BOA', 'Checking', 'depository', 8000)`,
        []
    );

    database_access.runDatabaseExecute(
        `INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active)
         VALUES ('income', 'Employer Paycheck', 2200, 'bi-weekly', null, 1, 1),
                ('expense', 'Monthly Rent', 1800, 'monthly', 1, 1, 1)`,
        []
    );

    database_access.runDatabaseExecute(
        `UPDATE manual_entries SET anchor_date = '2026-04-04' WHERE description = 'Employer Paycheck'`,
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    const db_file = path.join(temp_dir, 'data', 'cashpulse.db');
    if (fs.existsSync(db_file)) fs.unlinkSync(db_file);
});

describe('Future date click shows projected balances and event ledger', function()
{
    test('result mode is future for a future date', function()
    {
        const test_name = 'result mode is future';
        const result = projection_engine.calculateProjection('2026-05-15', database_access);

        expect(result['result']).toBe('SUCCESS');
        expect(result['mode']).toBe('future');

        writeLog(test_name, 'PASS', 'mode: ' + result['mode']);
    });

    test('accounts array has starting_balance and ending_balance', function()
    {
        const test_name = 'accounts have starting and ending balance';
        const result = projection_engine.calculateProjection('2026-05-15', database_access);

        expect(result['result']).toBe('SUCCESS');
        expect(result['accounts'].length).toBe(1);

        const acct = result['accounts'][0];
        expect(acct).toHaveProperty('starting_balance');
        expect(acct).toHaveProperty('ending_balance');
        expect(typeof acct['starting_balance']).toBe('number');
        expect(typeof acct['ending_balance']).toBe('number');

        writeLog(test_name, 'PASS', 'start: ' + acct['starting_balance'] + ', end: ' + acct['ending_balance']);
    });

    test('accounts array has flag field', function()
    {
        const test_name = 'accounts have flag field';
        const result = projection_engine.calculateProjection('2026-05-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        const acct = result['accounts'][0];
        expect(acct).toHaveProperty('flag');

        writeLog(test_name, 'PASS', 'flag: ' + acct['flag']);
    });

    test('ledger has entries with type recurring', function()
    {
        const test_name = 'ledger entries are recurring';
        const result = projection_engine.calculateProjection('2026-05-15', database_access);

        expect(result['result']).toBe('SUCCESS');
        expect(result['ledger'].length).toBeGreaterThan(0);

        for (const entry of result['ledger'])
        {
            expect(entry['type']).toBe('recurring');
        }

        writeLog(test_name, 'PASS', 'ledger length: ' + result['ledger'].length);
    });

    test('ledger entries have source values', function()
    {
        const test_name = 'ledger entries have source';
        const result = projection_engine.calculateProjection('2026-05-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        for (const entry of result['ledger'])
        {
            expect(entry['source']).toBeDefined();
            const valid_source = entry['source'] == 'manual'
                || entry['source'] == 'manual_linked_cc'
                || entry['source'] == 'auto-detected';
            expect(valid_source).toBe(true);
        }

        writeLog(test_name, 'PASS', '');
    });

    test('manual entry events have source=manual', function()
    {
        const test_name = 'manual entry source is manual';
        const result = projection_engine.calculateProjection('2026-05-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        let has_manual = false;
        for (const entry of result['ledger'])
        {
            if (entry['source'] == 'manual') has_manual = true;
        }
        expect(has_manual).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('ending balance reflects income minus expenses', function()
    {
        const test_name = 'ending balance reflects events';
        const result = projection_engine.calculateProjection('2026-05-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        const acct = result['accounts'][0];
        expect(acct['ending_balance']).not.toBe(acct['starting_balance']);

        writeLog(test_name, 'PASS', 'start: ' + acct['starting_balance'] + ', end: ' + acct['ending_balance']);
    });

    test('ledger entries have running_balance field', function()
    {
        const test_name = 'ledger entries have running_balance';
        const result = projection_engine.calculateProjection('2026-05-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        for (const entry of result['ledger'])
        {
            expect(entry).toHaveProperty('running_balance');
            expect(typeof entry['running_balance']).toBe('number');
        }

        writeLog(test_name, 'PASS', '');
    });

    test('anchor_date is 1st of target month for future mode', function()
    {
        const test_name = 'anchor_date is 1st of target month';
        const result = projection_engine.calculateProjection('2026-05-15', database_access);

        expect(result['result']).toBe('SUCCESS');
        expect(result['anchor_date']).toBe('2026-05-01');

        writeLog(test_name, 'PASS', 'anchor: ' + result['anchor_date']);
    });
});
