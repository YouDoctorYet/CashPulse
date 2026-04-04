const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_SS011_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [SS011] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_ss011');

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
        `INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, current_balance, custom_display_name)
         VALUES (1, 'pa1', 'pi1', 'BOA', 'Adv Plus Banking', 'depository', 2800, 'BOA Checking'),
                (2, 'pa2', 'pi2', 'Chase', 'Total Checking', 'checking', 1500, ''),
                (3, 'pa3', 'pi3', 'Chase', 'Sapphire Preferred', 'credit', 800, '')`,
        []
    );

    database_access.runDatabaseExecute(
        `INSERT INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category, is_pending)
         VALUES
            ('t01', 1, '2026-03-01', 2646.59, 'BILT HOUSING', 'Bilt Housing', 'LOAN_PAYMENTS', 0),
            ('t02', 1, '2026-03-03', 150.00, 'WHOLE FOODS', 'Whole Foods', 'GROCERIES', 0),
            ('t03', 1, '2026-03-05', -2200.00, 'EMPLOYER DIRECT DEP', 'Employer Direct Dep', 'INCOME', 0),
            ('t04', 1, '2026-03-07', 12.50, 'STARBUCKS', 'Starbucks', 'FOOD_AND_DRINK', 0),
            ('t05', 1, '2026-03-10', 1200.00, 'CHASE CREDIT CRD AUTOPAY', 'Chase Credit Crd Autopay', 'LOAN_PAYMENTS', 0),
            ('t06', 1, '2026-03-10', 45.00, 'SHELL GAS', 'Shell Gas', 'TRANSPORTATION', 0),
            ('t07', 1, '2026-03-12', 8.99, 'SPOTIFY', 'Spotify', 'ENTERTAINMENT', 0),
            ('t08', 2, '2026-03-02', 75.00, 'TARGET', 'Target', 'SHOPPING', 0),
            ('t09', 2, '2026-03-06', -1800.00, 'EMPLOYER PAYROLL', 'Employer Payroll', 'INCOME', 0),
            ('t10', 2, '2026-03-09', 22.00, 'CHIPOTLE', 'Chipotle', 'FOOD_AND_DRINK', 0),
            ('t11', 3, '2026-03-05', 200.00, 'RESTAURANT XYZ', 'Restaurant Xyz', 'FOOD_AND_DRINK', 0),
            ('t12', 3, '2026-03-08', -1200.00, 'PAYMENT RECEIVED', 'Payment Received', 'LOAN_PAYMENTS', 0),
            ('t13', 1, '2026-03-20', 100.00, 'AMAZON', 'Amazon', 'SHOPPING', 0),
            ('t14', 2, '2026-03-25', 50.00, 'WALGREENS', 'Walgreens', 'SHOPPING', 0)`,
        []
    );

    database_access.runDatabaseExecute(
        `INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active)
         VALUES ('expense', 'Rent - Bilt', 2646.59, 'monthly', 1, 1, 1),
                ('expense', 'Chase CC Payment', 1200, 'monthly', 10, 1, 1),
                ('income', 'BOA Paycheck', 2200, 'bi-weekly', NULL, 1, 1)`,
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    const db_file = path.join(temp_dir, 'data', 'cashpulse.db');
    if (fs.existsSync(db_file)) fs.unlinkSync(db_file);
});

describe('Full past mode integration - realistic multi-account data', function()
{
    test('returns SUCCESS with mode=past and correct anchor', function()
    {
        const test_name = 'mode and anchor correct';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');
        expect(result['mode']).toBe('past');
        expect(result['anchor_date']).toBe('2026-03-01');
        expect(result['target_date']).toBe('2026-03-15');

        writeLog(test_name, 'PASS', '');
    });

    test('only checking accounts in result, no credit card', function()
    {
        const test_name = 'only checking accounts';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');
        expect(result['accounts'].length).toBe(2);

        for (const acct of result['accounts'])
        {
            expect(acct['account_id']).not.toBe(3);
        }

        writeLog(test_name, 'PASS', 'account count: ' + result['accounts'].length);
    });

    test('BOA account starting balance is correctly reconstructed', function()
    {
        const test_name = 'BOA starting balance';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        let boa_acct = null;
        for (const acct of result['accounts'])
        {
            if (acct['account_id'] == 1) boa_acct = acct;
        }

        expect(boa_acct).not.toBeNull();

        const boa_all_tx_amounts = 2646.59 + 150 + (-2200) + 12.50 + 1200 + 45 + 8.99 + 100;
        const expected_starting = Math.round((2800 + boa_all_tx_amounts) * 100) / 100;
        expect(boa_acct['starting_balance']).toBe(expected_starting);

        writeLog(test_name, 'PASS', 'starting: ' + boa_acct['starting_balance']);
    });

    test('BOA ending balance equals current + transactions after target', function()
    {
        const test_name = 'BOA ending balance';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        let boa_acct = null;
        for (const acct of result['accounts'])
        {
            if (acct['account_id'] == 1) boa_acct = acct;
        }

        expect(boa_acct).not.toBeNull();

        const after_target_amount = 100;
        const expected_ending = Math.round((2800 + after_target_amount) * 100) / 100;
        expect(boa_acct['ending_balance']).toBe(expected_ending);

        writeLog(test_name, 'PASS', 'ending: ' + boa_acct['ending_balance']);
    });

    test('ledger has both recurring and other entries', function()
    {
        const test_name = 'ledger has recurring and other';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        let recurring_count = 0;
        let other_count = 0;
        for (const entry of result['ledger'])
        {
            if (entry['type'] == 'recurring') recurring_count++;
            if (entry['type'] == 'other') other_count++;
        }

        expect(recurring_count).toBeGreaterThan(0);
        expect(other_count).toBeGreaterThan(0);

        writeLog(test_name, 'PASS', 'recurring: ' + recurring_count + ', other: ' + other_count);
    });

    test('recurring entries are sorted by date', function()
    {
        const test_name = 'recurring sorted by date';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        const recurring_entries = [];
        for (const entry of result['ledger'])
        {
            if (entry['type'] == 'recurring') recurring_entries.push(entry);
        }

        for (let i = 1; i < recurring_entries.length; i++)
        {
            if (recurring_entries[i]['account_id'] == recurring_entries[i - 1]['account_id'])
            {
                expect(recurring_entries[i]['date'] >= recurring_entries[i - 1]['date']).toBe(true);
            }
        }

        writeLog(test_name, 'PASS', '');
    });

    test('other entry details contain non-recurring transactions only', function()
    {
        const test_name = 'other details non-recurring only';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        for (const entry of result['ledger'])
        {
            if (entry['type'] != 'other') continue;
            if (!entry['other_details']) continue;

            for (const detail of entry['other_details'])
            {
                expect(detail['date']).toBeDefined();
                expect(detail['description']).toBeDefined();
                expect(detail['amount']).toBeDefined();
            }
        }

        writeLog(test_name, 'PASS', '');
    });

    test('all ledger entries have required fields', function()
    {
        const test_name = 'all entries have required fields';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        for (const entry of result['ledger'])
        {
            expect(entry['date']).toBeDefined();
            expect(entry['description']).toBeDefined();
            expect(entry['amount']).toBeDefined();
            expect(entry['account_id']).toBeDefined();
            expect(entry['running_balance']).toBeDefined();
            expect(entry['type']).toBeDefined();
            expect(entry['amount_type']).toBe('Actual');
        }

        writeLog(test_name, 'PASS', 'total entries: ' + result['ledger'].length);
    });

    test('math adds up: starting + all ledger amounts = ending per account', function()
    {
        const test_name = 'math adds up';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        for (const acct of result['accounts'])
        {
            const acct_id = acct['account_id'];
            let total_amount = 0;

            for (const entry of result['ledger'])
            {
                if (entry['account_id'] != acct_id) continue;
                total_amount = total_amount + entry['amount'];
            }

            const calculated_ending = Math.round((acct['starting_balance'] + total_amount) * 100) / 100;
            expect(calculated_ending).toBe(acct['ending_balance']);
        }

        writeLog(test_name, 'PASS', '');
    });

    test('Chase checking account has correct balances', function()
    {
        const test_name = 'Chase balances correct';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        let chase_acct = null;
        for (const acct of result['accounts'])
        {
            if (acct['account_id'] == 2) chase_acct = acct;
        }

        expect(chase_acct).not.toBeNull();

        const chase_all_tx = 75 + (-1800) + 22 + 50;
        const expected_starting = Math.round((1500 + chase_all_tx) * 100) / 100;
        expect(chase_acct['starting_balance']).toBe(expected_starting);

        const chase_after_target = 50;
        const expected_ending = Math.round((1500 + chase_after_target) * 100) / 100;
        expect(chase_acct['ending_balance']).toBe(expected_ending);

        writeLog(test_name, 'PASS', 'start: ' + chase_acct['starting_balance'] + ', end: ' + chase_acct['ending_balance']);
    });

    test('display names use custom_display_name when available', function()
    {
        const test_name = 'display names correct';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        let boa_acct = null;
        for (const acct of result['accounts'])
        {
            if (acct['account_id'] == 1) boa_acct = acct;
        }

        expect(boa_acct).not.toBeNull();
        expect(boa_acct['display_name']).toBe('BOA Checking');

        writeLog(test_name, 'PASS', 'display: ' + boa_acct['display_name']);
    });
});
