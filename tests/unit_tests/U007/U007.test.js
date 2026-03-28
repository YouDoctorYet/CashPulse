const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U007';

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
    if (!fs.existsSync(LOGS_DIR))
    {
        fs.mkdirSync(LOGS_DIR, { recursive: true });
    }

    const date_string = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const log_file_path = path.join(LOGS_DIR, 'test_' + TEST_ID + '_' + date_string + '.log');

    const summary_line = '[' + new Date().toISOString() + '] [TEST] [' + TEST_ID + '] [SUMMARY] ' + pass_count + ' passed, ' + fail_count + ' failed, 0 skipped';
    test_log_lines.push(summary_line);

    fs.writeFileSync(log_file_path, test_log_lines.join('\n') + '\n');
}

const mock_credential_store = {};
const mock_stored_values = {};

mock_credential_store['initializeCredentialStore'] = function(app_data_path)
{
    return { result: 'SUCCESS' };
};

mock_credential_store['storeCredential'] = function(credential_key, credential_value)
{
    mock_stored_values[credential_key] = credential_value;
    return { result: 'SUCCESS' };
};

mock_credential_store['retrieveCredential'] = function(credential_key)
{
    if (!mock_stored_values[credential_key])
    {
        return { result: 'ERROR', message: 'credential not found' };
    }
    return { result: 'SUCCESS', value: mock_stored_values[credential_key] };
};

mock_credential_store['checkCredentialExists'] = function(credential_key)
{
    const exists_flag = mock_stored_values[credential_key] !== undefined;
    return { result: 'SUCCESS', exists: exists_flag };
};

mock_credential_store['deleteCredential'] = function(credential_key)
{
    delete mock_stored_values[credential_key];
    return { result: 'SUCCESS' };
};

const database_access = require('../../../electron-app/src/main/modules/database_access/database_access.js');

let db_initialized = false;

beforeAll(async function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u007');
    if (!fs.existsSync(temp_dir))
    {
        fs.mkdirSync(temp_dir, { recursive: true });
    }

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';

    if (db_initialized)
    {
        database_access.runDatabaseExecute(
            "INSERT INTO accounts (plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask) VALUES (?, ?, ?, ?, ?, ?)",
            ['acct-dedup-001', 'item-dedup-001', 'Test Bank', 'Checking', 'checking', '9999']
        );
    }
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('Transaction deduplication', function()
{
    test('database initializes successfully for dedup test', function()
    {
        if (db_initialized) { pass_count++; writeTestLog('PASS', 'database initializes successfully for dedup test'); }
        if (!db_initialized) { fail_count++; writeTestLog('FAIL', 'database initializes successfully for dedup test'); }

        expect(db_initialized).toBe(true);
    });

    test('first insert of transaction succeeds', function()
    {
        const insert_result = database_access.runDatabaseExecute(
            "INSERT OR IGNORE INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category) VALUES (?, ?, ?, ?, ?, ?, ?)",
            ['tx-dedup-001', 1, '2026-03-20', -25.50, 'DOORDASH*STORE123', 'DoorDash', 'Food']
        );

        const is_correct = insert_result['result'] == 'SUCCESS' && insert_result['changes'] == 1;

        if (is_correct) { pass_count++; writeTestLog('PASS', 'first insert of transaction succeeds'); }
        if (!is_correct) { fail_count++; writeTestLog('FAIL', 'first insert of transaction succeeds', JSON.stringify(insert_result)); }

        expect(insert_result['result']).toBe('SUCCESS');
        expect(insert_result['changes']).toBe(1);
    });

    test('duplicate insert with same plaid_transaction_id is ignored', function()
    {
        const insert_result = database_access.runDatabaseExecute(
            "INSERT OR IGNORE INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category) VALUES (?, ?, ?, ?, ?, ?, ?)",
            ['tx-dedup-001', 1, '2026-03-20', -25.50, 'DOORDASH*STORE123', 'DoorDash', 'Food']
        );

        const is_correct = insert_result['result'] == 'SUCCESS' && insert_result['changes'] == 0;

        if (is_correct) { pass_count++; writeTestLog('PASS', 'duplicate insert with same plaid_transaction_id is ignored'); }
        if (!is_correct) { fail_count++; writeTestLog('FAIL', 'duplicate insert with same plaid_transaction_id is ignored', 'changes=' + insert_result['changes']); }

        expect(insert_result['result']).toBe('SUCCESS');
        expect(insert_result['changes']).toBe(0);
    });

    test('only one row exists after duplicate insert attempt', function()
    {
        const count_result = database_access.runDatabaseQuery(
            "SELECT COUNT(*) as tx_count FROM transactions WHERE plaid_transaction_id = ?",
            ['tx-dedup-001']
        );

        const row_count = count_result['data'][0]['tx_count'];
        const is_correct = count_result['result'] == 'SUCCESS' && row_count == 1;

        if (is_correct) { pass_count++; writeTestLog('PASS', 'only one row exists after duplicate insert attempt'); }
        if (!is_correct) { fail_count++; writeTestLog('FAIL', 'only one row exists after duplicate insert attempt', 'count=' + row_count); }

        expect(row_count).toBe(1);
    });

    test('different plaid_transaction_id inserts successfully', function()
    {
        const insert_result = database_access.runDatabaseExecute(
            "INSERT OR IGNORE INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category) VALUES (?, ?, ?, ?, ?, ?, ?)",
            ['tx-dedup-002', 1, '2026-03-21', -15.00, 'STARBUCKS #123', 'Starbucks', 'Food']
        );

        const is_correct = insert_result['result'] == 'SUCCESS' && insert_result['changes'] == 1;

        if (is_correct) { pass_count++; writeTestLog('PASS', 'different plaid_transaction_id inserts successfully'); }
        if (!is_correct) { fail_count++; writeTestLog('FAIL', 'different plaid_transaction_id inserts successfully', JSON.stringify(insert_result)); }

        expect(insert_result['result']).toBe('SUCCESS');
        expect(insert_result['changes']).toBe(1);
    });

    test('total transaction count is correct after all inserts', function()
    {
        const count_result = database_access.runDatabaseQuery(
            "SELECT COUNT(*) as tx_count FROM transactions WHERE account_id = 1",
            []
        );

        const row_count = count_result['data'][0]['tx_count'];
        const is_correct = count_result['result'] == 'SUCCESS' && row_count == 2;

        if (is_correct) { pass_count++; writeTestLog('PASS', 'total transaction count is correct after all inserts'); }
        if (!is_correct) { fail_count++; writeTestLog('FAIL', 'total transaction count is correct after all inserts', 'count=' + row_count); }

        expect(row_count).toBe(2);
    });

    test('migration v2 plaid_sync_state table exists', function()
    {
        const query_result = database_access.runDatabaseQuery(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='plaid_sync_state'",
            []
        );

        const table_exists = query_result['result'] == 'SUCCESS' && query_result['data'].length == 1;

        if (table_exists) { pass_count++; writeTestLog('PASS', 'migration v2 plaid_sync_state table exists'); }
        if (!table_exists) { fail_count++; writeTestLog('FAIL', 'migration v2 plaid_sync_state table exists', JSON.stringify(query_result)); }

        expect(table_exists).toBe(true);
    });

    test('migration v2 is recorded in migrations table', function()
    {
        const query_result = database_access.runDatabaseQuery(
            "SELECT version, description FROM migrations WHERE version = 2",
            []
        );

        const is_recorded = query_result['result'] == 'SUCCESS' && query_result['data'].length == 1 && query_result['data'][0]['description'] == 'plaid sync state table';

        if (is_recorded) { pass_count++; writeTestLog('PASS', 'migration v2 is recorded in migrations table'); }
        if (!is_recorded) { fail_count++; writeTestLog('FAIL', 'migration v2 is recorded in migrations table', JSON.stringify(query_result)); }

        expect(is_recorded).toBe(true);
    });
});
