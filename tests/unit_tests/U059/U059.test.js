const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U059';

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
const projection_engine = require('../../../electron-app/src/main/subsystems/projection_engine/projection_engine.js');

let db_initialized = false;

function getFutureDate(days_ahead)
{
    const d = new Date();
    d.setDate(d.getDate() + days_ahead);
    return d.toISOString().slice(0, 10);
}

beforeAll(function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u059');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    database_access.runDatabaseExecute(
        "INSERT INTO accounts (plaid_account_id, institution_name, account_name, account_type, account_mask, current_balance) VALUES (?, ?, ?, ?, ?, ?)",
        ['acct-u059-001', 'Test Bank', 'Checking', 'checking', '3333', 5000]
    );

    const tomorrow = getFutureDate(1);
    database_access.runDatabaseExecute(
        "INSERT INTO recurring_patterns (pattern_type, account_id, description, typical_amount, frequency_days, last_occurrence_date, next_projected_date) VALUES (?, ?, ?, ?, ?, ?, ?)",
        ['paycheck', 1, 'Auto Paycheck', 2200, 14, getFutureDate(-14), tomorrow]
    );

    database_access.runDatabaseExecute(
        "INSERT INTO recurring_patterns (pattern_type, account_id, description, typical_amount, frequency_days, last_occurrence_date, next_projected_date) VALUES (?, ?, ?, ?, ?, ?, ?)",
        ['recurring_expense', 1, 'Netflix', 15.99, 30, getFutureDate(-30), getFutureDate(1)]
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('Projection includes auto-detected patterns when no manual entry', function()
{
    test('detected paycheck pattern generates events in ledger', function()
    {
        const test_name = 'detected paycheck pattern generates events in ledger';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const target = getFutureDate(60);
        const result = projection_engine.calculateProjection(target, database_access);

        expect(result['result']).toBe('SUCCESS');

        let auto_income_count = 0;
        for (const entry of result['ledger'])
        {
            if (entry['source'] == 'auto-detected' && entry['entry_type'] == 'income')
            {
                auto_income_count++;
            }
        }

        const found = auto_income_count > 0;
        if (found) { pass_count++; writeTestLog('PASS', test_name, 'auto income events=' + auto_income_count); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'no auto-detected income events'); }
        expect(found).toBe(true);
    });

    test('detected expense pattern generates events in ledger', function()
    {
        const test_name = 'detected expense pattern generates events in ledger';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const target = getFutureDate(60);
        const result = projection_engine.calculateProjection(target, database_access);

        let auto_expense_count = 0;
        for (const entry of result['ledger'])
        {
            if (entry['source'] == 'auto-detected' && entry['entry_type'] == 'expense')
            {
                auto_expense_count++;
            }
        }

        const found = auto_expense_count > 0;
        if (found) { pass_count++; writeTestLog('PASS', test_name, 'auto expense events=' + auto_expense_count); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'no auto-detected expense events'); }
        expect(found).toBe(true);
    });

    test('auto-detected events have source auto-detected', function()
    {
        const test_name = 'auto-detected events have source auto-detected';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const target = getFutureDate(60);
        const result = projection_engine.calculateProjection(target, database_access);

        let all_labeled = true;
        for (const entry of result['ledger'])
        {
            if (entry['source'] != 'auto-detected' && entry['source'] != 'manual' && entry['source'] != 'manual_linked_cc')
            {
                all_labeled = false;
            }
        }

        if (all_labeled) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name); }
        expect(all_labeled).toBe(true);
    });

    test('auto-detected events have amount_type Projected', function()
    {
        const test_name = 'auto-detected events have amount_type Projected';
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', test_name, 'DB not initialized'); return; }

        const target = getFutureDate(60);
        const result = projection_engine.calculateProjection(target, database_access);

        let all_projected = true;
        for (const entry of result['ledger'])
        {
            if (entry['source'] == 'auto-detected' && entry['amount_type'] != 'Projected')
            {
                all_projected = false;
            }
        }

        if (all_projected) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name); }
        expect(all_projected).toBe(true);
    });
});
