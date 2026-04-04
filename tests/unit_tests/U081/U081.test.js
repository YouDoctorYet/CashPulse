const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U081_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U081] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u081');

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
        `INSERT INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category, is_pending)
         VALUES ('t1', 1, '2026-03-01', 2646.59, 'BILT HOUSING', 'Bilt Housing', 'LOAN_PAYMENTS', 0),
                ('t2', 1, '2026-03-07', -2200, 'EMPLOYER DIRECT DEP', 'Employer Direct Dep', 'INCOME', 0),
                ('t3', 1, '2026-03-10', 15.99, 'NETFLIX', 'Netflix', 'ENTERTAINMENT', 0),
                ('t4', 1, '2026-03-12', 45.00, 'WHOLE FOODS', 'Whole Foods', 'GROCERIES', 0)`,
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    const db_file = path.join(temp_dir, 'data', 'cashpulse.db');
    if (fs.existsSync(db_file)) fs.unlinkSync(db_file);
});

describe('Past mode returns actual transactions, not projections', function()
{
    test('result mode is past', function()
    {
        const test_name = 'result mode is past';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');
        expect(result['mode']).toBe('past');
        expect(result['is_past_date']).toBe(true);
        writeLog(test_name, 'PASS', '');
    });

    test('ledger contains actual transactions not projected events', function()
    {
        const test_name = 'ledger contains actual transactions';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        for (const entry of result['ledger'])
        {
            expect(entry['amount_type']).toBe('Actual');
        }

        writeLog(test_name, 'PASS', 'entries: ' + result['ledger'].length);
    });

    test('ledger source is historical or aggregated, not manual or auto-detected', function()
    {
        const test_name = 'ledger source is historical or aggregated';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        for (const entry of result['ledger'])
        {
            const valid_source = entry['source'] == 'historical' || entry['source'] == 'aggregated';
            expect(valid_source).toBe(true);
        }

        writeLog(test_name, 'PASS', '');
    });
});
