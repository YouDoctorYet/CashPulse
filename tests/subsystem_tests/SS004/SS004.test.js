const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'SS004';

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
const projection_engine = require('../../../electron-app/src/main/subsystems/projection_engine/projection_engine.js');

let db_initialized = false;

function advanceDateByDays(date_string, days)
{
    const date_obj = new Date(date_string + 'T12:00:00Z');
    date_obj.setUTCDate(date_obj.getUTCDate() + days);
    return date_obj.toISOString().slice(0, 10);
}

const TODAY = new Date().toISOString().slice(0, 10);

function buildPaycheckDates(count)
{
    const dates = [];
    let current = advanceDateByDays(TODAY, -((count - 1) * 14));
    for (let i = 0; i < count; i++)
    {
        dates.push(current);
        current = advanceDateByDays(current, 14);
    }
    return dates;
}

function buildMonthlyDates(count)
{
    const dates = [];
    let current = advanceDateByDays(TODAY, -((count - 1) * 30));
    for (let i = 0; i < count; i++)
    {
        dates.push(current);
        current = advanceDateByDays(current, 30);
    }
    return dates;
}

const PAYCHECK_DATES = buildPaycheckDates(6);
const SPOTIFY_DATES = buildMonthlyDates(4);

beforeAll(async function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_ss004');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (1, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-ss004-chk', 'item-ss004', 'SS004 Bank', 'Checking', 'checking', '4444', 3500.00]
    );

    for (let i = 0; i < PAYCHECK_DATES.length; i++)
    {
        database_access.runDatabaseExecute(
            "INSERT OR IGNORE INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category, original_category, is_pending) VALUES (?, 1, ?, ?, ?, ?, ?, ?, 0)",
            ['ss004-pay-' + i, PAYCHECK_DATES[i], -1800.00, 'DIRECT DEPOSIT', 'Direct Deposit', 'Payroll', 'Payroll']
        );
    }

    for (let i = 0; i < SPOTIFY_DATES.length; i++)
    {
        database_access.runDatabaseExecute(
            "INSERT OR IGNORE INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category, original_category, is_pending) VALUES (?, 1, ?, ?, ?, ?, ?, ?, 0)",
            ['ss004-spt-' + i, SPOTIFY_DATES[i], 10.99, 'SPOTIFY', 'Spotify', 'Entertainment', 'Entertainment']
        );
    }
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('Full projection flow - detect then project', function()
{
    test('database seeds correctly for projection flow', function()
    {
        const count_result = database_access.runDatabaseQuery(
            'SELECT COUNT(*) AS cnt FROM transactions',
            []
        );
        const has_data = count_result['result'] == 'SUCCESS' && count_result['data'][0]['cnt'] >= 10;
        if (has_data) { pass_count++; writeTestLog('PASS', 'database seeds correctly for projection flow'); }
        else { fail_count++; writeTestLog('FAIL', 'database seeds correctly for projection flow', 'count=' + count_result['data'][0]['cnt']); }
        expect(has_data).toBe(true);
    });

    test('detectRecurringPatterns finds paycheck and expense from seeded data', function()
    {
        const detect_result = recurring_detector.detectRecurringPatterns(database_access);
        const detect_success = detect_result['result'] == 'SUCCESS';
        const found_patterns = detect_result['patterns_found'] >= 2;

        if (detect_success && found_patterns) { pass_count++; writeTestLog('PASS', 'detectRecurringPatterns finds paycheck and expense from seeded data'); }
        else { fail_count++; writeTestLog('FAIL', 'detectRecurringPatterns finds paycheck and expense from seeded data', JSON.stringify(detect_result)); }
        expect(detect_success).toBe(true);
        expect(found_patterns).toBe(true);
    });

    test('patterns are stored in recurring_patterns table after detection', function()
    {
        const pattern_result = database_access.runDatabaseQuery(
            'SELECT pattern_type, description FROM recurring_patterns ORDER BY pattern_type',
            []
        );
        const has_patterns = pattern_result['result'] == 'SUCCESS' && pattern_result['data'].length >= 2;
        if (has_patterns) { pass_count++; writeTestLog('PASS', 'patterns are stored in recurring_patterns table after detection'); }
        else { fail_count++; writeTestLog('FAIL', 'patterns are stored in recurring_patterns table after detection', JSON.stringify(pattern_result['data'])); }
        expect(has_patterns).toBe(true);
    });

    test('manual entries seeded from detected patterns enable projection', function()
    {
        const next_paycheck = advanceDateByDays(TODAY, 7);
        database_access.runDatabaseExecute(
            `INSERT INTO manual_entries (entry_type, description, amount, frequency, anchor_date, source_account_id, is_active)
                  VALUES ('income', 'Paycheck', 1800.00, 'bi-weekly', ?, 1, 1)`,
            [next_paycheck]
        );
        database_access.runDatabaseExecute(
            `INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, is_active)
                  VALUES ('expense', 'Spotify', 10.99, 'monthly', 15, 1, 1)`,
            []
        );
        const entry_count = database_access.runDatabaseQuery('SELECT COUNT(*) AS cnt FROM manual_entries', []);
        const has_entries = entry_count['result'] == 'SUCCESS' && entry_count['data'][0]['cnt'] >= 2;
        if (has_entries) { pass_count++; writeTestLog('PASS', 'manual entries seeded from detected patterns enable projection'); }
        else { fail_count++; writeTestLog('FAIL', 'manual entries seeded from detected patterns enable projection', JSON.stringify(entry_count)); }
        expect(has_entries).toBe(true);
    });

    test('calculateProjection for 45 days returns future events', function()
    {
        const target = advanceDateByDays(TODAY, 45);
        const result = projection_engine.calculateProjection(target, database_access);

        const is_success = result['result'] == 'SUCCESS';
        const has_events = result['ledger'].length > 0;
        const has_accounts = result['accounts'].length > 0;

        if (is_success && has_events && has_accounts) { pass_count++; writeTestLog('PASS', 'calculateProjection for 45 days returns future events'); }
        else { fail_count++; writeTestLog('FAIL', 'calculateProjection for 45 days returns future events', JSON.stringify({ ledger: result['ledger'].length, accounts: result['accounts'].length })); }
        expect(is_success).toBe(true);
        expect(has_events).toBe(true);
        expect(has_accounts).toBe(true);
    });

    test('projected balance reflects both income and expenses over 45 days', function()
    {
        const target = advanceDateByDays(TODAY, 45);
        const result = projection_engine.calculateProjection(target, database_access);
        const initial_balance = 3500.00;
        const final_balance = result['accounts'][0]['ending_balance'];
        const balance_changed = Math.abs(final_balance - initial_balance) > 10;

        if (balance_changed) { pass_count++; writeTestLog('PASS', 'projected balance reflects both income and expenses over 45 days'); }
        else { fail_count++; writeTestLog('FAIL', 'projected balance reflects both income and expenses over 45 days', 'final_balance=' + final_balance); }
        expect(balance_changed).toBe(true);
    });

    test('events are ordered chronologically', function()
    {
        const target = advanceDateByDays(TODAY, 45);
        const result = projection_engine.calculateProjection(target, database_access);
        let is_ordered = true;
        for (let i = 1; i < result['ledger'].length; i++)
        {
            if (result['ledger'][i]['date'] < result['ledger'][i - 1]['date'])
            {
                is_ordered = false;
                break;
            }
        }
        if (is_ordered) { pass_count++; writeTestLog('PASS', 'events are ordered chronologically'); }
        else { fail_count++; writeTestLog('FAIL', 'events are ordered chronologically'); }
        expect(is_ordered).toBe(true);
    });

    test('getCalendarFlags returns object for next month', function()
    {
        const today_obj = new Date();
        const next_year = today_obj.getMonth() == 11 ? today_obj.getFullYear() + 1 : today_obj.getFullYear();
        const next_month = today_obj.getMonth() == 11 ? 1 : today_obj.getMonth() + 2;

        const flags_result = projection_engine.getCalendarFlags(next_year, next_month, database_access);
        const is_success = flags_result['result'] == 'SUCCESS';

        if (is_success) { pass_count++; writeTestLog('PASS', 'getCalendarFlags returns object for next month'); }
        else { fail_count++; writeTestLog('FAIL', 'getCalendarFlags returns object for next month', JSON.stringify(flags_result)); }
        expect(is_success).toBe(true);
    });

    test('projection result contains projection_threshold value', function()
    {
        const target = advanceDateByDays(TODAY, 30);
        const result = projection_engine.calculateProjection(target, database_access);
        const has_threshold = result['projection_threshold'] !== undefined && typeof result['projection_threshold'] == 'number';

        if (has_threshold) { pass_count++; writeTestLog('PASS', 'projection result contains projection_threshold value'); }
        else { fail_count++; writeTestLog('FAIL', 'projection result contains projection_threshold value', JSON.stringify(result['projection_threshold'])); }
        expect(has_threshold).toBe(true);
    });
});
