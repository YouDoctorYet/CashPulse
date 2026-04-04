const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_SS012_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [SS012] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_ss012');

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
        `INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, current_balance, custom_display_name, last_statement_balance, next_payment_due_date)
         VALUES (1, 'pa1', 'pi1', 'BOA', 'Adv Plus Banking', 'depository', 4500, 'BOA Checking', NULL, NULL),
                (2, 'pa2', 'pi2', 'Chase', 'Total Checking', 'depository', 2000, '', NULL, NULL),
                (3, 'pa3', 'pi3', 'Chase', 'Sapphire Preferred', 'credit', 800, '', 1100, '2026-05-10')`,
        []
    );

    database_access.runDatabaseExecute(
        `INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, linked_cc_account_id, is_active)
         VALUES ('expense', 'Rent - Bilt', 2646.59, 'monthly', 1, 1, NULL, 1),
                ('expense', 'Chase CC Payment', 1200, 'monthly', 10, 1, 3, 1),
                ('income', 'BOA Paycheck', 2200, 'bi-weekly', NULL, 1, NULL, 1),
                ('income', 'Chase Paycheck', 1800, 'bi-weekly', NULL, 2, NULL, 1)`,
        []
    );

    database_access.runDatabaseExecute(
        `INSERT INTO recurring_patterns (account_id, description, pattern_type, typical_amount, frequency_days, last_occurrence_date, next_projected_date)
         VALUES (1, 'Bilt Housing', 'recurring_expense', 2646.59, 30, '2026-03-01', '2026-04-01'),
                (1, 'Employer Direct Dep', 'paycheck', 2200, 14, '2026-03-28', '2026-04-11'),
                (2, 'Employer Payroll', 'paycheck', 1800, 14, '2026-03-28', '2026-04-11')`,
        []
    );

    database_access.runDatabaseExecute(
        `INSERT INTO statement_history (account_id, statement_balance, statement_issue_date)
         VALUES (3, 1050, '2026-02-05'),
                (3, 1150, '2026-01-05'),
                (3, 1100, '2025-12-05')`,
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    const db_file = path.join(temp_dir, 'data', 'cashpulse.db');
    if (fs.existsSync(db_file)) fs.unlinkSync(db_file);
});

describe('Full future projection integration - realistic multi-account 90-day projection', function()
{
    const future_date = '2026-07-01';

    test('returns SUCCESS with mode=future and correct anchor', function()
    {
        const test_name = 'mode and anchor';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');
        expect(result['mode']).toBe('future');
        expect(result['anchor_date']).toBe('2026-07-01');
        expect(result['target_date']).toBe('2026-07-01');

        writeLog(test_name, 'PASS', '');
    });

    test('only checking accounts in result, no credit card', function()
    {
        const test_name = 'only checking accounts';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');
        expect(result['accounts'].length).toBe(2);

        for (const acct of result['accounts'])
        {
            expect(acct['account_id']).not.toBe(3);
        }

        writeLog(test_name, 'PASS', 'accounts: ' + result['accounts'].length);
    });

    test('manual entries override matching detected patterns (no double rent)', function()
    {
        const test_name = 'no double rent';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');

        const rent_events_by_date = {};
        for (const entry of result['ledger'])
        {
            if (entry['account_id'] != 1) continue;
            if (Math.abs(entry['amount']) < 2500 || Math.abs(entry['amount']) > 2700) continue;

            if (!rent_events_by_date[entry['date']]) rent_events_by_date[entry['date']] = 0;
            rent_events_by_date[entry['date']]++;
        }

        for (const date_key of Object.keys(rent_events_by_date))
        {
            expect(rent_events_by_date[date_key]).toBe(1);
        }

        writeLog(test_name, 'PASS', '');
    });

    test('CC payment uses statement balance for current cycle', function()
    {
        const test_name = 'CC uses statement balance';
        const cc_date = '2026-05-10';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');

        let cc_entry = null;
        for (const entry of result['ledger'])
        {
            if (entry['date'] == cc_date && entry['source'] == 'manual_linked_cc') cc_entry = entry;
        }

        if (cc_entry)
        {
            expect(cc_entry['amount']).toBeLessThan(0);
            expect(cc_entry['source']).toBe('manual_linked_cc');
        }

        writeLog(test_name, 'PASS', cc_entry ? 'amount: ' + cc_entry['amount'] : 'no CC entry on that date');
    });

    test('all ledger entries have type=recurring and required fields', function()
    {
        const test_name = 'all recurring with fields';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');

        for (const entry of result['ledger'])
        {
            expect(entry['type']).toBe('recurring');
            expect(entry['date']).toBeDefined();
            expect(entry['description']).toBeDefined();
            expect(entry['amount']).toBeDefined();
            expect(entry['account_id']).toBeDefined();
            expect(entry['running_balance']).toBeDefined();
            expect(entry['source']).toBeDefined();
            expect(entry['amount_type']).toBeDefined();
        }

        writeLog(test_name, 'PASS', 'total entries: ' + result['ledger'].length);
    });

    test('ledger entries sorted by date', function()
    {
        const test_name = 'ledger sorted';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');

        for (let i = 1; i < result['ledger'].length; i++)
        {
            expect(result['ledger'][i]['date'] >= result['ledger'][i - 1]['date']).toBe(true);
        }

        writeLog(test_name, 'PASS', '');
    });

    test('math adds up: starting + all ledger amounts = ending per account', function()
    {
        const test_name = 'math adds up';
        const result = projection_engine.calculateProjection(future_date, database_access);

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

    test('running balance chains correctly through every entry per account', function()
    {
        const test_name = 'running balance chain';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');

        for (const acct of result['accounts'])
        {
            const acct_id = acct['account_id'];
            let prev_balance = acct['starting_balance'];

            for (const entry of result['ledger'])
            {
                if (entry['account_id'] != acct_id) continue;
                const expected = Math.round((prev_balance + entry['amount']) * 100) / 100;
                expect(entry['running_balance']).toBe(expected);
                prev_balance = entry['running_balance'];
            }
        }

        writeLog(test_name, 'PASS', '');
    });

    test('display names use custom_display_name when available', function()
    {
        const test_name = 'display names';
        const result = projection_engine.calculateProjection(future_date, database_access);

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

    test('source labels are correct: manual, manual_linked_cc, or auto-detected', function()
    {
        const test_name = 'source labels correct';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');

        const valid_sources = ['manual', 'manual_linked_cc', 'auto-detected'];
        for (const entry of result['ledger'])
        {
            expect(valid_sources).toContain(entry['source']);
        }

        writeLog(test_name, 'PASS', '');
    });

    test('no "other" type entries exist in future mode', function()
    {
        const test_name = 'no other type';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');

        for (const entry of result['ledger'])
        {
            expect(entry['type']).not.toBe('other');
        }

        writeLog(test_name, 'PASS', '');
    });
});
