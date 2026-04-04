const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U097_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U097] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u097');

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
        `INSERT INTO recurring_patterns (account_id, description, pattern_type, typical_amount, frequency_days, last_occurrence_date, next_projected_date)
         VALUES (1, 'Checking Pattern', 'recurring_expense', 500, 30, '2026-03-10', '2026-04-10'),
                (2, 'CC Pattern', 'recurring_expense', 200, 30, '2026-03-10', '2026-04-10')`,
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    const db_file = path.join(temp_dir, 'data', 'cashpulse.db');
    if (fs.existsSync(db_file)) fs.unlinkSync(db_file);
});

describe('Only checking account patterns used in future projection (no CC patterns)', function()
{
    test('no credit card account in accounts list', function()
    {
        const test_name = 'no CC in accounts';
        const future_date = '2026-05-15';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');

        for (const acct of result['accounts'])
        {
            expect(acct['account_id']).not.toBe(2);
        }

        writeLog(test_name, 'PASS', 'accounts: ' + result['accounts'].length);
    });

    test('no credit card pattern events in ledger', function()
    {
        const test_name = 'no CC pattern in ledger';
        const future_date = '2026-05-15';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');

        for (const entry of result['ledger'])
        {
            expect(entry['account_id']).not.toBe(2);
            expect(entry['description']).not.toBe('CC Pattern');
        }

        writeLog(test_name, 'PASS', 'ledger entries: ' + result['ledger'].length);
    });

    test('checking pattern events are present', function()
    {
        const test_name = 'checking pattern present';
        const future_date = '2026-05-15';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');

        let has_checking_pattern = false;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Checking Pattern') has_checking_pattern = true;
        }
        expect(has_checking_pattern).toBe(true);

        writeLog(test_name, 'PASS', '');
    });
});
