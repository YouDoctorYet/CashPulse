const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U087_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U087] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u087');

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
         VALUES (1, 'pa1', 'pi1', 'BOA', 'Checking', 'depository', 5000),
                (2, 'pa2', 'pi2', 'Chase', 'Sapphire', 'credit', 1200)`,
        []
    );

    database_access.runDatabaseExecute(
        `INSERT INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category, is_pending)
         VALUES ('t1', 1, '2026-03-05', 100, 'GROCERY', 'Grocery', 'GROCERIES', 0),
                ('t2', 1, '2026-03-10', 50, 'GAS', 'Gas', 'TRANSPORTATION', 0),
                ('t3', 2, '2026-03-05', 200, 'RESTAURANT', 'Restaurant', 'FOOD_AND_DRINK', 0),
                ('t4', 2, '2026-03-08', 75, 'SHOPPING', 'Shopping', 'SHOPPING', 0)`,
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    const db_file = path.join(temp_dir, 'data', 'cashpulse.db');
    if (fs.existsSync(db_file)) fs.unlinkSync(db_file);
});

describe('Only checking account transactions included in past mode', function()
{
    test('no credit card account in accounts list', function()
    {
        const test_name = 'no CC in accounts';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        for (const acct of result['accounts'])
        {
            expect(acct['account_id']).not.toBe(2);
        }

        writeLog(test_name, 'PASS', 'accounts: ' + result['accounts'].length);
    });

    test('no credit card transactions in ledger', function()
    {
        const test_name = 'no CC transactions in ledger';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        for (const entry of result['ledger'])
        {
            expect(entry['account_id']).not.toBe(2);
        }

        writeLog(test_name, 'PASS', 'ledger entries: ' + result['ledger'].length);
    });

    test('no credit card transactions in other details', function()
    {
        const test_name = 'no CC in other details';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        for (const entry of result['ledger'])
        {
            if (entry['type'] == 'other' && entry['other_details'])
            {
                for (const detail of entry['other_details'])
                {
                    expect(detail['description']).not.toContain('Restaurant');
                    expect(detail['description']).not.toContain('Shopping');
                }
            }
        }

        writeLog(test_name, 'PASS', '');
    });

    test('checking account transactions are present', function()
    {
        const test_name = 'checking transactions present';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');
        expect(result['ledger'].length).toBeGreaterThan(0);

        let has_checking = false;
        for (const entry of result['ledger'])
        {
            if (entry['account_id'] == 1) has_checking = true;
        }
        expect(has_checking).toBe(true);

        writeLog(test_name, 'PASS', '');
    });
});
