const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U098_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U098] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u098');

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
         VALUES ('t1', 1, '2026-03-01', 2500, 'BILT HOUSING', 'Bilt Housing', 'LOAN_PAYMENTS', 0),
                ('t2', 1, '2026-03-07', -2200, 'EMPLOYER DIRECT DEP', 'Employer Direct Dep', 'INCOME', 0),
                ('t3', 1, '2026-03-10', 15.99, 'NETFLIX', 'Netflix', 'ENTERTAINMENT', 0),
                ('t4', 1, '2026-03-12', 45.00, 'WHOLE FOODS', 'Whole Foods', 'GROCERIES', 0),
                ('t5', 1, '2026-03-14', 8.50, 'STARBUCKS', 'Starbucks', 'FOOD_AND_DRINK', 0)`,
        []
    );

    database_access.runDatabaseExecute(
        `INSERT INTO recurring_patterns (account_id, description, pattern_type, typical_amount, frequency_days, last_occurrence_date, next_projected_date)
         VALUES (1, 'Bilt Housing', 'recurring_expense', 2500, 30, '2026-03-01', '2026-04-01'),
                (1, 'Employer Direct Dep', 'paycheck', 2200, 14, '2026-03-07', '2026-03-21')`,
        []
    );

    database_access.runDatabaseExecute(
        `INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active)
         VALUES ('expense', 'Bilt Housing', 2500, 'monthly', 1, 1, 1),
                ('income', 'Employer Direct Dep', 2200, 'bi-weekly', null, 1, 1)`,
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    const db_file = path.join(temp_dir, 'data', 'cashpulse.db');
    if (fs.existsSync(db_file)) fs.unlinkSync(db_file);
});

describe('Past date click shows correct account balances and ledger', function()
{
    test('result mode is past for a past date', function()
    {
        const test_name = 'result mode is past';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');
        expect(result['mode']).toBe('past');

        writeLog(test_name, 'PASS', 'mode: ' + result['mode']);
    });

    test('accounts array has starting_balance and ending_balance', function()
    {
        const test_name = 'accounts have starting and ending balance';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');
        expect(result['accounts'].length).toBe(1);

        const acct = result['accounts'][0];
        expect(acct).toHaveProperty('starting_balance');
        expect(acct).toHaveProperty('ending_balance');
        expect(typeof acct['starting_balance']).toBe('number');
        expect(typeof acct['ending_balance']).toBe('number');

        writeLog(test_name, 'PASS', 'start: ' + acct['starting_balance'] + ', end: ' + acct['ending_balance']);
    });

    test('starting balance reconstructed from current balance plus all plaid amounts from anchor', function()
    {
        const test_name = 'starting balance reconstruction';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        const acct = result['accounts'][0];
        const expected_starting = 5000 + 2500 + (-2200) + 15.99 + 45.00 + 8.50;
        expect(acct['starting_balance']).toBeCloseTo(expected_starting, 2);

        writeLog(test_name, 'PASS', 'starting: ' + acct['starting_balance'] + ', expected: ' + expected_starting);
    });

    test('ledger contains entries with type recurring', function()
    {
        const test_name = 'ledger has recurring entries';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        let has_recurring = false;
        for (const entry of result['ledger'])
        {
            if (entry['type'] == 'recurring') has_recurring = true;
        }
        expect(has_recurring).toBe(true);

        writeLog(test_name, 'PASS', 'ledger length: ' + result['ledger'].length);
    });

    test('ledger contains entries with type other', function()
    {
        const test_name = 'ledger has other entries';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        let has_other = false;
        for (const entry of result['ledger'])
        {
            if (entry['type'] == 'other') has_other = true;
        }
        expect(has_other).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('recurring entries match known patterns or manual entries', function()
    {
        const test_name = 'recurring entries match patterns';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        const recurring_descriptions = [];
        for (const entry of result['ledger'])
        {
            if (entry['type'] == 'recurring') recurring_descriptions.push(entry['description']);
        }

        const has_bilt = recurring_descriptions.indexOf('Bilt Housing') >= 0;
        const has_employer = recurring_descriptions.indexOf('Employer Direct Dep') >= 0;
        expect(has_bilt || has_employer).toBe(true);

        writeLog(test_name, 'PASS', 'recurring descriptions: ' + recurring_descriptions.join(', '));
    });

    test('other entries have other_details array', function()
    {
        const test_name = 'other entries have details';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        let found_other_with_details = false;
        for (const entry of result['ledger'])
        {
            if (entry['type'] == 'other' && entry['other_details'] && entry['other_details'].length > 0)
            {
                found_other_with_details = true;
            }
        }
        expect(found_other_with_details).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('all past ledger entries have amount_type Actual', function()
    {
        const test_name = 'all entries are Actual';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');

        for (const entry of result['ledger'])
        {
            expect(entry['amount_type']).toBe('Actual');
        }

        writeLog(test_name, 'PASS', 'entries checked: ' + result['ledger'].length);
    });
});
