const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U033';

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
mock_credential_store['storeCredential'] = function(key_name, key_value) { mock_stored_values[key_name] = key_value; return { result: 'SUCCESS' }; };
mock_credential_store['retrieveCredential'] = function(key_name)
{
    if (!mock_stored_values[key_name]) return { result: 'ERROR', message: 'not found' };
    return { result: 'SUCCESS', value: mock_stored_values[key_name] };
};
mock_credential_store['checkCredentialExists'] = function(key_name)
{
    return { result: 'SUCCESS', exists: mock_stored_values[key_name] !== undefined };
};
mock_credential_store['deleteCredential'] = function(key_name) { delete mock_stored_values[key_name]; return { result: 'SUCCESS' }; };

const database_access = require('../../../electron-app/src/main/modules/database_access/database_access.js');
const projection_engine = require('../../../electron-app/src/main/subsystems/projection_engine/projection_engine.js');

let db_initialized = false;

function advanceDateByDays(date_string, days)
{
    const date_obj = new Date(date_string + 'T12:00:00Z');
    date_obj.setUTCDate(date_obj.getUTCDate() + days);
    return date_obj.toISOString().slice(0, 10);
}

const TODAY = new Date().toISOString().slice(0, 10);
const PAYCHECK_ANCHOR = advanceDateByDays(TODAY, 7);
const TARGET_DATE = advanceDateByDays(TODAY, 60);
const CC_PAYMENT_DAY = parseInt(advanceDateByDays(TODAY, 20).slice(8), 10);

beforeAll(function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u033');
    if (fs.existsSync(temp_dir))
    {
        const data_dir = path.join(temp_dir, 'data');
        if (fs.existsSync(data_dir))
        {
            const db_file = path.join(data_dir, 'cashpulse.db');
            if (fs.existsSync(db_file)) fs.unlinkSync(db_file);
        }
    }
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (1, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-u033-chk', 'item-u033-001', 'Test Bank', 'Checking', 'checking', '3333', 5000.00]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (id, plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (2, ?, ?, ?, ?, ?, ?, ?)",
        ['acct-u033-cc', 'item-u033-002', 'Amex', 'Gold Card', 'credit', '4444', 0]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, anchor_date, source_account_id, is_active) VALUES ('income', 'Paycheck', 2000.00, 'bi-weekly', ?, 1, 1)",
        [PAYCHECK_ANCHOR]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO manual_entries (entry_type, description, amount, frequency, day_of_month, source_account_id, linked_cc_account_id, is_active) VALUES ('expense', 'Amex CC Payment', 0, 'monthly', ?, 1, 2, 1)",
        [CC_PAYMENT_DAY]
    );

    const thirty_days_ago = advanceDateByDays(TODAY, -30);
    const sixty_days_ago = advanceDateByDays(TODAY, -60);
    const ninety_days_ago = advanceDateByDays(TODAY, -90);

    database_access.runDatabaseExecute(
        "INSERT INTO statement_history (account_id, statement_balance, statement_issue_date, due_date) VALUES (2, 500.00, ?, ?)",
        [thirty_days_ago, advanceDateByDays(thirty_days_ago, 25)]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO statement_history (account_id, statement_balance, statement_issue_date, due_date) VALUES (2, 600.00, ?, ?)",
        [sixty_days_ago, advanceDateByDays(sixty_days_ago, 25)]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO statement_history (account_id, statement_balance, statement_issue_date, due_date) VALUES (2, 700.00, ?, ?)",
        [ninety_days_ago, advanceDateByDays(ninety_days_ago, 25)]
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('U033 - CC payment with projected average (no current balance)', function()
{
    test('calculateProjection returns SUCCESS', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const is_success = result['result'] == 'SUCCESS';
        if (is_success) { pass_count++; writeTestLog('PASS', 'calculateProjection returns SUCCESS'); }
        else { fail_count++; writeTestLog('FAIL', 'calculateProjection returns SUCCESS', JSON.stringify(result)); }
        expect(is_success).toBe(true);
    });

    test('ledger contains CC payment events', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        const cc_events = [];
        for (const entry of result['ledger'])
        {
            if (entry['source'] == 'manual_linked_cc') cc_events.push(entry);
        }
        const has_cc = cc_events.length >= 1;
        if (has_cc) { pass_count++; writeTestLog('PASS', 'ledger has CC payment events', 'count=' + cc_events.length); }
        else { fail_count++; writeTestLog('FAIL', 'ledger has CC payment events', 'count=' + cc_events.length); }
        expect(has_cc).toBe(true);
    });

    test('CC payment uses projected average of ~$600', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let first_cc_event = null;
        for (const entry of result['ledger'])
        {
            if (entry['source'] == 'manual_linked_cc')
            {
                first_cc_event = entry;
                break;
            }
        }
        const cc_amount = first_cc_event ? Math.abs(first_cc_event['amount']) : 0;
        const expected_avg = 600.00;
        const amount_close = Math.abs(cc_amount - expected_avg) < 1.00;
        if (amount_close) { pass_count++; writeTestLog('PASS', 'CC payment uses projected average ~$600', 'amount=' + cc_amount); }
        else { fail_count++; writeTestLog('FAIL', 'CC payment uses projected average ~$600', 'amount=' + cc_amount + ' expected=' + expected_avg); }
        expect(amount_close).toBe(true);
    });

    test('CC payment is labeled as Projected amount_type', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let first_cc_event = null;
        for (const entry of result['ledger'])
        {
            if (entry['source'] == 'manual_linked_cc')
            {
                first_cc_event = entry;
                break;
            }
        }
        const is_projected = first_cc_event != null && first_cc_event['amount_type'] == 'Projected';
        if (is_projected) { pass_count++; writeTestLog('PASS', 'CC payment labeled as Projected'); }
        else
        {
            const label_value = first_cc_event ? first_cc_event['amount_type'] : 'no event';
            fail_count++;
            writeTestLog('FAIL', 'CC payment labeled as Projected', 'amount_type=' + label_value);
        }
        expect(is_projected).toBe(true);
    });

    test('all CC payment events in the ledger use projected average consistently', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let all_consistent = true;
        for (const entry of result['ledger'])
        {
            if (entry['source'] != 'manual_linked_cc') continue;
            const cc_amount = Math.abs(entry['amount']);
            if (Math.abs(cc_amount - 600.00) > 1.00)
            {
                all_consistent = false;
                break;
            }
        }
        if (all_consistent) { pass_count++; writeTestLog('PASS', 'all CC payments use consistent projected average'); }
        else { fail_count++; writeTestLog('FAIL', 'all CC payments use consistent projected average'); }
        expect(all_consistent).toBe(true);
    });

    test('all CC payment events are labeled Projected', function()
    {
        const result = projection_engine.calculateProjection(TARGET_DATE, database_access);
        let all_projected = true;
        for (const entry of result['ledger'])
        {
            if (entry['source'] != 'manual_linked_cc') continue;
            if (entry['amount_type'] != 'Projected')
            {
                all_projected = false;
                break;
            }
        }
        if (all_projected) { pass_count++; writeTestLog('PASS', 'all CC payments labeled Projected'); }
        else { fail_count++; writeTestLog('FAIL', 'all CC payments labeled Projected'); }
        expect(all_projected).toBe(true);
    });
});
