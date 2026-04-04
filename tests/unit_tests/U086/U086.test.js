const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U086_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U086] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u086');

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
         VALUES ('t1', 1, '2026-03-01', 1000, 'BILT HOUSING', 'Bilt Housing', 'LOAN_PAYMENTS', 0),
                ('t2', 1, '2026-03-05', -2200, 'EMPLOYER DEP', 'Employer Dep', 'INCOME', 0),
                ('t3', 1, '2026-03-08', 50, 'COFFEE SHOP', 'Coffee Shop', 'FOOD_AND_DRINK', 0),
                ('t4', 1, '2026-03-10', 30, 'GAS STATION', 'Gas Station', 'TRANSPORTATION', 0)`,
        []
    );

    database_access.runDatabaseExecute(
        `INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active)
         VALUES ('expense', 'Bilt Housing', 1000, 'monthly', 1, 1, 1)`,
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    const db_file = path.join(temp_dir, 'data', 'cashpulse.db');
    if (fs.existsSync(db_file)) fs.unlinkSync(db_file);
});

describe('Running balance is mathematically correct through every ledger entry', function()
{
    test('first recurring entry running balance equals starting minus expense', function()
    {
        const test_name = 'first entry running balance';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        const starting_balance = result['accounts'][0]['starting_balance'];
        const recurring_entries = [];
        for (const entry of result['ledger'])
        {
            if (entry['type'] == 'recurring') recurring_entries.push(entry);
        }

        expect(recurring_entries.length).toBeGreaterThan(0);

        const first_entry = recurring_entries[0];
        const expected_balance = Math.round((starting_balance + first_entry['amount']) * 100) / 100;
        expect(first_entry['running_balance']).toBe(expected_balance);

        writeLog(test_name, 'PASS', 'start: ' + starting_balance + ', entry: ' + first_entry['amount'] + ', running: ' + first_entry['running_balance']);
    });

    test('each subsequent recurring entry running balance chains correctly', function()
    {
        const test_name = 'chained running balance';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        const recurring_entries = [];
        for (const entry of result['ledger'])
        {
            if (entry['type'] == 'recurring') recurring_entries.push(entry);
        }

        let prev_balance = result['accounts'][0]['starting_balance'];
        for (const entry of recurring_entries)
        {
            const expected = Math.round((prev_balance + entry['amount']) * 100) / 100;
            expect(entry['running_balance']).toBe(expected);
            prev_balance = entry['running_balance'];
        }

        writeLog(test_name, 'PASS', 'recurring entries: ' + recurring_entries.length);
    });

    test('other entry running balance reconciles to ending balance', function()
    {
        const test_name = 'other reconciles to ending balance';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        const ending_balance = result['accounts'][0]['ending_balance'];

        let other_entry = null;
        for (const entry of result['ledger'])
        {
            if (entry['type'] == 'other') other_entry = entry;
        }

        expect(other_entry).not.toBeNull();
        expect(other_entry['running_balance']).toBe(ending_balance);

        writeLog(test_name, 'PASS', 'other running: ' + other_entry['running_balance'] + ', ending: ' + ending_balance);
    });
});
