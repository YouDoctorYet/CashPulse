const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U083_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U083] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u083');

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
                ('t2', 1, '2026-03-07', -2200, 'EMPLOYER PAYROLL', 'Employer Payroll', 'INCOME', 0),
                ('t3', 1, '2026-03-10', 15.99, 'NETFLIX', 'Netflix', 'ENTERTAINMENT', 0),
                ('t4', 1, '2026-03-12', 8.50, 'STARBUCKS', 'Starbucks', 'FOOD_AND_DRINK', 0),
                ('t5', 1, '2026-03-14', 42.00, 'SHELL GAS', 'Shell Gas', 'TRANSPORTATION', 0)`,
        []
    );

    database_access.runDatabaseExecute(
        `INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active)
         VALUES ('expense', 'Bilt Housing', 2646.59, 'monthly', 1, 1, 1)`,
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    const db_file = path.join(temp_dir, 'data', 'cashpulse.db');
    if (fs.existsSync(db_file)) fs.unlinkSync(db_file);
});

describe('Transactions correctly categorized as recurring or other', function()
{
    test('ledger has both recurring and other type entries', function()
    {
        const test_name = 'ledger has recurring and other types';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        let has_recurring = false;
        let has_other = false;
        for (const entry of result['ledger'])
        {
            if (entry['type'] == 'recurring') has_recurring = true;
            if (entry['type'] == 'other') has_other = true;
        }

        expect(has_recurring).toBe(true);
        expect(has_other).toBe(true);
        writeLog(test_name, 'PASS', '');
    });

    test('loan payment transaction categorized as recurring', function()
    {
        const test_name = 'loan payment is recurring';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        let found_rent = false;
        for (const entry of result['ledger'])
        {
            if (entry['type'] == 'recurring' && Math.abs(entry['amount']) > 2600)
            {
                found_rent = true;
            }
        }

        expect(found_rent).toBe(true);
        writeLog(test_name, 'PASS', '');
    });

    test('small one-off purchases categorized as other', function()
    {
        const test_name = 'small purchases are other';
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
        expect(other_entry['other_details'].length).toBeGreaterThan(0);

        let found_starbucks = false;
        for (const detail of other_entry['other_details'])
        {
            if (detail['description'].indexOf('Starbucks') >= 0) found_starbucks = true;
        }
        expect(found_starbucks).toBe(true);
        writeLog(test_name, 'PASS', 'other details: ' + other_entry['other_details'].length);
    });

    test('manual entry matching transaction categorized as recurring', function()
    {
        const test_name = 'manual entry match is recurring';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        let recurring_count = 0;
        for (const entry of result['ledger'])
        {
            if (entry['type'] == 'recurring') recurring_count++;
        }

        expect(recurring_count).toBeGreaterThanOrEqual(1);
        writeLog(test_name, 'PASS', 'recurring entries: ' + recurring_count);
    });
});
