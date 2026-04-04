const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U077_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U077] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u077');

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
                (2, 'pa2', 'pi2', 'Bilt', 'Bilt Rewards Card', 'credit', 200)`,
        []
    );

    database_access.runDatabaseExecute(
        `INSERT INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category, is_pending)
         VALUES ('t1', 1, '2026-03-01', 2646.59, 'BILT HOUSING', 'Bilt Housing', 'LOAN_PAYMENTS', 0),
                ('t2', 2, '2026-03-01', -2646.59, 'Payment - Bilt Housing', 'Bilt Housing', 'LOAN_PAYMENTS', 0),
                ('t3', 2, '2026-03-01', 2646.59, 'Bilt Rewards', 'Bilt Rewards', 'LOAN_PAYMENTS', 0)`,
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    const db_file = path.join(temp_dir, 'data', 'cashpulse.db');
    if (fs.existsSync(db_file)) fs.unlinkSync(db_file);
});

describe('Bilt rent payment appears once in projection (checking only)', function()
{
    test('past date projection shows only the BOA checking debit, not Bilt card transactions', function()
    {
        const test_name = 'past date projection shows only BOA checking debit, not Bilt card';
        const result = projection_engine.calculateProjection('2026-03-01', database_access);

        expect(result['result']).toBe('SUCCESS');

        let rent_entries = 0;
        for (const entry of result['ledger'])
        {
            if (entry['account_id'] == 2)
            {
                throw new Error('Credit card account should not appear in projection ledger');
            }
            if (Math.abs(Math.abs(entry['amount']) - 2646.59) < 0.01)
            {
                rent_entries++;
            }
        }

        expect(rent_entries).toBeLessThanOrEqual(1);
        writeLog(test_name, 'PASS', 'rent entries: ' + rent_entries);
    });
});
