const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U085_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U085] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u085');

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
        `INSERT INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category, is_pending)
         VALUES ('t1', 1, '2026-03-05', 100, 'PURCHASE A', 'Purchase A', 'SHOPPING', 0),
                ('t2', 1, '2026-03-10', 200, 'PURCHASE B', 'Purchase B', 'SHOPPING', 0),
                ('t3', 1, '2026-03-20', 50, 'PURCHASE C', 'Purchase C', 'SHOPPING', 0),
                ('t4', 1, '2026-03-25', 150, 'PURCHASE D', 'Purchase D', 'SHOPPING', 0)`,
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    const db_file = path.join(temp_dir, 'data', 'cashpulse.db');
    if (fs.existsSync(db_file)) fs.unlinkSync(db_file);
});

describe('Starting balance matches account balance on anchor date', function()
{
    test('starting balance on 1st equals current + all plaid amounts from 1st onwards', function()
    {
        const test_name = 'starting balance reconstruction';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');
        expect(result['accounts'].length).toBe(1);

        const acct = result['accounts'][0];
        const expected_starting = 3000 + 100 + 200 + 50 + 150;
        expect(acct['starting_balance']).toBe(expected_starting);
        writeLog(test_name, 'PASS', 'starting: ' + acct['starting_balance'] + ', expected: ' + expected_starting);
    });

    test('ending balance on target date equals current + plaid amounts after target', function()
    {
        const test_name = 'ending balance reconstruction';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        const acct = result['accounts'][0];
        const expected_ending = 3000 + 50 + 150;
        expect(acct['ending_balance']).toBe(expected_ending);
        writeLog(test_name, 'PASS', 'ending: ' + acct['ending_balance'] + ', expected: ' + expected_ending);
    });

    test('starting balance differs from ending balance when transactions exist in period', function()
    {
        const test_name = 'starting differs from ending';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        const acct = result['accounts'][0];
        expect(acct['starting_balance']).not.toBe(acct['ending_balance']);
        writeLog(test_name, 'PASS', 'start: ' + acct['starting_balance'] + ', end: ' + acct['ending_balance']);
    });
});
