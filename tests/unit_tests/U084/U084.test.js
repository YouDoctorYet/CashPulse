const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U084_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U084] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u084');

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
         VALUES ('t1', 1, '2026-03-05', 12.50, 'STARBUCKS', 'Starbucks', 'FOOD_AND_DRINK', 0),
                ('t2', 1, '2026-03-08', 45.00, 'WHOLE FOODS', 'Whole Foods', 'GROCERIES', 0),
                ('t3', 1, '2026-03-10', 8.99, 'SPOTIFY', 'Spotify', 'ENTERTAINMENT', 0),
                ('t4', 1, '2026-03-12', -25.00, 'VENMO REFUND', 'Venmo Refund', 'TRANSFER_IN', 0)`,
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    const db_file = path.join(temp_dir, 'data', 'cashpulse.db');
    if (fs.existsSync(db_file)) fs.unlinkSync(db_file);
});

describe('Other lump sum equals total of all non-recurring transactions', function()
{
    test('other amount matches sum of individual non-recurring transactions', function()
    {
        const test_name = 'other amount matches sum of details';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        let other_entry = null;
        for (const entry of result['ledger'])
        {
            if (entry['type'] == 'other')
            {
                other_entry = entry;
                break;
            }
        }

        expect(other_entry).not.toBeNull();
        expect(other_entry['other_details']).toBeDefined();

        let detail_sum = 0;
        for (const detail of other_entry['other_details'])
        {
            detail_sum = detail_sum + detail['amount'];
        }
        detail_sum = Math.round(detail_sum * 100) / 100;
        const other_amount = Math.round(other_entry['amount'] * 100) / 100;

        expect(other_amount).toBe(detail_sum);
        writeLog(test_name, 'PASS', 'other: ' + other_amount + ', details sum: ' + detail_sum);
    });

    test('other details contain all non-recurring transactions', function()
    {
        const test_name = 'other details complete';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        let other_entry = null;
        for (const entry of result['ledger'])
        {
            if (entry['type'] == 'other')
            {
                other_entry = entry;
                break;
            }
        }

        expect(other_entry).not.toBeNull();
        expect(other_entry['other_details'].length).toBe(4);
        writeLog(test_name, 'PASS', 'detail count: ' + other_entry['other_details'].length);
    });

    test('net negative other labeled as Other spending', function()
    {
        const test_name = 'net negative labeled as spending';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        let other_entry = null;
        for (const entry of result['ledger'])
        {
            if (entry['type'] == 'other')
            {
                other_entry = entry;
                break;
            }
        }

        expect(other_entry).not.toBeNull();
        expect(other_entry['amount']).toBeLessThan(0);
        expect(other_entry['description']).toBe('Other spending');
        writeLog(test_name, 'PASS', '');
    });
});
