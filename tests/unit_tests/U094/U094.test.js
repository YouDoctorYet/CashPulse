const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U094_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U094] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u094');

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
         VALUES (1, 'pa1', 'pi1', 'BOA', 'Checking', 'depository', 2000)`,
        []
    );

    database_access.runDatabaseExecute(
        `INSERT INTO settings (setting_key, setting_value) VALUES ('projection_threshold', '600')
         ON CONFLICT(setting_key) DO UPDATE SET setting_value = '600'`,
        []
    );

    database_access.runDatabaseExecute(
        `INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active)
         VALUES ('expense', 'Rent Payment', 1800, 'monthly', 1, 1, 1)`,
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    const db_file = path.join(temp_dir, 'data', 'cashpulse.db');
    if (fs.existsSync(db_file)) fs.unlinkSync(db_file);
});

describe('Yellow flag triggered when projected balance drops below configurable threshold', function()
{
    test('warnings array contains yellow flag', function()
    {
        const test_name = 'yellow flag in warnings';
        const future_date = '2026-05-15';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');

        let has_yellow = false;
        for (const warning of result['warnings'])
        {
            if (warning['type'] == 'yellow') has_yellow = true;
        }
        expect(has_yellow).toBe(true);

        writeLog(test_name, 'PASS', 'warnings: ' + result['warnings'].length);
    });

    test('account summary has yellow flag', function()
    {
        const test_name = 'account flag is yellow';
        const future_date = '2026-05-15';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');

        let has_yellow_account = false;
        for (const acct of result['accounts'])
        {
            if (acct['flag'] == 'yellow') has_yellow_account = true;
        }
        expect(has_yellow_account).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('yellow flag balance is below threshold but above zero', function()
    {
        const test_name = 'yellow flag balance range';
        const future_date = '2026-05-15';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');

        let yellow_warning = null;
        for (const warning of result['warnings'])
        {
            if (warning['type'] == 'yellow') yellow_warning = warning;
        }

        expect(yellow_warning).not.toBeNull();
        expect(yellow_warning['balance']).toBeGreaterThanOrEqual(0);
        expect(yellow_warning['balance']).toBeLessThan(600);

        writeLog(test_name, 'PASS', 'balance: ' + yellow_warning['balance']);
    });

    test('projection_threshold in result reflects configured value', function()
    {
        const test_name = 'threshold matches setting';
        const future_date = '2026-05-15';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');
        expect(result['projection_threshold']).toBe(600);

        writeLog(test_name, 'PASS', 'threshold: ' + result['projection_threshold']);
    });
});
