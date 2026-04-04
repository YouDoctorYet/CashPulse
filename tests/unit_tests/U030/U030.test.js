const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U030';

let pass_count = 0;
let fail_count = 0;
let test_log_lines = [];

function writeTestLog(status_text, test_name, extra_info)
{
    const timestamp_string = new Date().toISOString();
    let log_line = '[' + timestamp_string + '] [TEST] [' + TEST_ID + '] [' + status_text + '] ' + test_name;
    if (extra_info) log_line = log_line + ' | ' + extra_info;
    test_log_lines.push(log_line);
}

function flushTestLogs()
{
    if (!fs.existsSync(LOGS_DIR)) fs.mkdirSync(LOGS_DIR, { recursive: true });
    const date_string = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const log_file_path = path.join(LOGS_DIR, 'test_' + TEST_ID + '_' + date_string + '.log');
    const summary_line = '[' + new Date().toISOString() + '] [TEST] [' + TEST_ID + '] [SUMMARY] ' + pass_count + ' passed, ' + fail_count + ' failed, 0 skipped';
    test_log_lines.push(summary_line);
    fs.writeFileSync(log_file_path, test_log_lines.join('\n') + '\n');
}

const mock_credential_store = {};
const mock_stored_values = {};
mock_credential_store['initializeCredentialStore'] = function() { return { result: 'SUCCESS' }; };
mock_credential_store['storeCredential'] = function(key, value) { mock_stored_values[key] = value; return { result: 'SUCCESS' }; };
mock_credential_store['retrieveCredential'] = function(key)
{
    if (!mock_stored_values[key]) return { result: 'ERROR', message: 'not found' };
    return { result: 'SUCCESS', value: mock_stored_values[key] };
};
mock_credential_store['checkCredentialExists'] = function(key)
{
    return { result: 'SUCCESS', exists: mock_stored_values[key] !== undefined };
};
mock_credential_store['deleteCredential'] = function(key) { delete mock_stored_values[key]; return { result: 'SUCCESS' }; };

const database_access = require('../../../electron-app/src/main/modules/database_access/database_access.js');
const recurring_detector = require('../../../electron-app/src/main/modules/recurring_detector/recurring_detector.js');

let db_initialized = false;

beforeAll(async function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u030');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (plaid_account_id, institution_name, account_name, account_type, account_mask) VALUES (?, ?, ?, ?, ?)",
        ['acct-u030-001', 'Suggestion Bank', 'Main Checking', 'checking', '7777']
    );

    const paycheck_dates = [
        '2025-12-05', '2025-12-19', '2026-01-02', '2026-01-16',
        '2026-01-30', '2026-02-13', '2026-02-27', '2026-03-13'
    ];
    const paycheck_amounts = [-2000, -2010, -2000, -2005, -2000, -2010, -2000, -2005];

    for (let i = 0; i < paycheck_dates.length; i++)
    {
        database_access.runDatabaseExecute(
            "INSERT OR IGNORE INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category, original_category, is_pending) VALUES (?, 1, ?, ?, ?, ?, ?, ?, 0)",
            ['tx-sug-pay-' + i, paycheck_dates[i], paycheck_amounts[i], 'EMPLOYER INC', 'Employer Inc', 'Payroll', 'Payroll']
        );
    }

    const netflix_dates = ['2025-12-15', '2026-01-15', '2026-02-15', '2026-03-15'];
    for (let i = 0; i < netflix_dates.length; i++)
    {
        database_access.runDatabaseExecute(
            "INSERT OR IGNORE INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category, original_category, is_pending) VALUES (?, 1, ?, ?, ?, ?, ?, ?, 0)",
            ['tx-sug-nf-' + i, netflix_dates[i], 15.99, 'NETFLIX.COM', 'Netflix', 'Entertainment', 'Entertainment']
        );
    }
});

afterAll(function()
{
    flushTestLogs();
    database_access.closeDatabaseConnection();
});

describe('Recurring detector suggestion generation', function()
{
    test('detectPaycheckDeposits finds bi-weekly paycheck pattern', function()
    {
        const test_name = 'detectPaycheckDeposits finds bi-weekly paycheck pattern';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const paycheck_patterns = recurring_detector.detectPaycheckDeposits(database_access);

        expect(paycheck_patterns.length).toBeGreaterThanOrEqual(1);

        let found_paycheck = false;
        for (const pattern_item of paycheck_patterns)
        {
            if (pattern_item['frequency_days'] == 14)
            {
                found_paycheck = true;
                expect(pattern_item['typical_amount']).toBeGreaterThan(1990);
                expect(pattern_item['typical_amount']).toBeLessThan(2020);
                expect(pattern_item['account_id']).toBe(1);
            }
        }
        expect(found_paycheck).toBe(true);

        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('detectRecurringExpenses finds monthly Netflix pattern', function()
    {
        const test_name = 'detectRecurringExpenses finds monthly Netflix pattern';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const expense_patterns = recurring_detector.detectRecurringExpenses(database_access);

        expect(expense_patterns.length).toBeGreaterThanOrEqual(1);

        let found_netflix = false;
        for (const pattern_item of expense_patterns)
        {
            if (pattern_item['description'] && pattern_item['description'].toLowerCase().indexOf('netflix') >= 0)
            {
                found_netflix = true;
                expect(pattern_item['typical_amount']).toBeCloseTo(15.99, 1);
            }
        }
        expect(found_netflix).toBe(true);

        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('suggestions contain expected fields for income', function()
    {
        const test_name = 'suggestions contain expected fields for income';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const paycheck_patterns = recurring_detector.detectPaycheckDeposits(database_access);

        for (const pattern_item of paycheck_patterns)
        {
            expect(pattern_item).toHaveProperty('description');
            expect(pattern_item).toHaveProperty('typical_amount');
            expect(pattern_item).toHaveProperty('frequency_days');
            expect(pattern_item).toHaveProperty('account_id');
        }

        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('suggestions contain expected fields for expenses', function()
    {
        const test_name = 'suggestions contain expected fields for expenses';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const expense_patterns = recurring_detector.detectRecurringExpenses(database_access);

        for (const pattern_item of expense_patterns)
        {
            expect(pattern_item).toHaveProperty('description');
            expect(pattern_item).toHaveProperty('typical_amount');
            expect(pattern_item).toHaveProperty('frequency_days');
            expect(pattern_item).toHaveProperty('account_id');
        }

        pass_count++;
        writeTestLog('PASS', test_name);
    });
});
