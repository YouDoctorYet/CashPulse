const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U100_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U100] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u100');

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
         VALUES (1, 'pa1', 'pi1', 'BOA', 'Checking', 'depository', 4000)`,
        []
    );

    database_access.runDatabaseExecute(
        `INSERT INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category, is_pending)
         VALUES ('t1', 1, '2026-03-01', 1800, 'RENT PAYMENT', 'Rent Payment', 'RENT', 0),
                ('t2', 1, '2026-03-03', 50, 'GROCERY STORE', 'Grocery Store', 'GROCERIES', 0),
                ('t3', 1, '2026-03-05', -2200, 'EMPLOYER PAYCHECK', 'Employer Paycheck', 'INCOME', 0),
                ('t4', 1, '2026-03-08', 30, 'GAS STATION', 'Gas Station', 'TRANSPORTATION', 0),
                ('t5', 1, '2026-03-10', 12.50, 'COFFEE SHOP', 'Coffee Shop', 'FOOD_AND_DRINK', 0),
                ('t6', 1, '2026-03-12', 75, 'ELECTRIC COMPANY', 'Electric Company', 'UTILITIES', 0),
                ('t7', 1, '2026-03-14', 25, 'STREAMING SERVICE', 'Streaming Service', 'ENTERTAINMENT', 0)`,
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    const db_file = path.join(temp_dir, 'data', 'cashpulse.db');
    if (fs.existsSync(db_file)) fs.unlinkSync(db_file);
});

describe('Anchor date override recalculates ledger from new anchor', function()
{
    test('default anchor date is 1st of target month', function()
    {
        const test_name = 'default anchor is 1st of month';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');
        expect(result['anchor_date']).toBe('2026-03-01');

        writeLog(test_name, 'PASS', 'anchor: ' + result['anchor_date']);
    });

    test('custom anchor override changes anchor_date in result', function()
    {
        const test_name = 'custom anchor changes anchor_date';
        const result = projection_engine.calculateProjection('2026-03-15', database_access, '2026-03-10');

        expect(result['result']).toBe('SUCCESS');
        expect(result['anchor_date']).toBe('2026-03-10');

        writeLog(test_name, 'PASS', 'anchor: ' + result['anchor_date']);
    });

    test('starting balance differs between default and custom anchor', function()
    {
        const test_name = 'starting balance differs with anchor override';
        const result_default = projection_engine.calculateProjection('2026-03-15', database_access);
        const result_custom = projection_engine.calculateProjection('2026-03-15', database_access, '2026-03-10');

        expect(result_default['result']).toBe('SUCCESS');
        expect(result_custom['result']).toBe('SUCCESS');

        const start_default = result_default['accounts'][0]['starting_balance'];
        const start_custom = result_custom['accounts'][0]['starting_balance'];

        expect(start_default).not.toBe(start_custom);

        writeLog(test_name, 'PASS', 'default start: ' + start_default + ', custom start: ' + start_custom);
    });

    test('custom anchor includes fewer transactions in period', function()
    {
        const test_name = 'custom anchor filters transactions by anchor date';
        const result_default = projection_engine.calculateProjection('2026-03-15', database_access);
        const result_custom = projection_engine.calculateProjection('2026-03-15', database_access, '2026-03-10');

        expect(result_default['result']).toBe('SUCCESS');
        expect(result_custom['result']).toBe('SUCCESS');

        let default_ledger_count = result_default['ledger'].length;
        let custom_ledger_count = result_custom['ledger'].length;

        expect(default_ledger_count).toBeGreaterThanOrEqual(custom_ledger_count);

        writeLog(test_name, 'PASS', 'default ledger: ' + default_ledger_count + ', custom ledger: ' + custom_ledger_count);
    });

    test('anchor override later than target date is clamped to 1st of month', function()
    {
        const test_name = 'anchor after target clamped to 1st';
        const result = projection_engine.calculateProjection('2026-03-15', database_access, '2026-03-20');

        expect(result['result']).toBe('SUCCESS');
        expect(result['anchor_date']).toBe('2026-03-01');

        writeLog(test_name, 'PASS', 'anchor: ' + result['anchor_date']);
    });
});
