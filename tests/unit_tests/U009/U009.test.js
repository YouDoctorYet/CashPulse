const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U009';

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
const merchant_normalizer = require('../../../electron-app/src/main/modules/merchant_normalizer/merchant_normalizer.js');

let db_initialized = false;
let test_account_id = null;

beforeAll(async function()
{
    const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u009');
    if (!fs.existsSync(temp_dir)) fs.mkdirSync(temp_dir, { recursive: true });

    const init_result = database_access.initializeDatabase(temp_dir, mock_credential_store);
    db_initialized = init_result['result'] == 'SUCCESS';
    if (!db_initialized) return;

    const acct_result = database_access.runDatabaseExecute(
        "INSERT INTO accounts (plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask) VALUES (?, ?, ?, ?, ?, ?)",
        ['acct-override-001', 'item-override-001', 'Override Bank', 'Checking', 'checking', '5678']
    );
    test_account_id = acct_result['changes'] > 0
        ? database_access.runDatabaseQuery("SELECT id FROM accounts WHERE plaid_account_id = ?", ['acct-override-001'])['data'][0]['id']
        : null;

    database_access.runDatabaseExecute(
        "INSERT OR IGNORE INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category, original_category, is_pending) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)",
        ['tx-override-001', test_account_id, '2026-02-10', 25.50, 'DOORDASH*STORE999', 'DoorDash', 'Food & Drink', 'Food & Drink']
    );

    database_access.runDatabaseExecute(
        "INSERT OR IGNORE INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category, original_category, is_pending) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)",
        ['tx-override-002', test_account_id, '2026-02-15', 120.00, 'AMAZON.COM*XY12', 'Amazon', 'Shops', 'Shops']
    );

    merchant_normalizer.clearOverrideCache();
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    flushTestLogs();
});

describe('Category and merchant override system', function()
{
    test('database initializes with migration v3 for override test', function()
    {
        const is_ready = db_initialized && test_account_id != null;
        if (is_ready) { pass_count++; writeTestLog('PASS', 'database initializes with migration v3 for override test'); }
        else { fail_count++; writeTestLog('FAIL', 'database initializes with migration v3 for override test'); }
        expect(is_ready).toBe(true);
    });

    test('updating transaction category changes the stored value', function()
    {
        const update_result = database_access.runDatabaseExecute(
            "UPDATE transactions SET category = ?, updated_at = datetime('now') WHERE plaid_transaction_id = ?",
            ['Restaurants', 'tx-override-001']
        );
        const verify_result = database_access.runDatabaseQuery(
            "SELECT category FROM transactions WHERE plaid_transaction_id = ?",
            ['tx-override-001']
        );
        const category_updated = verify_result['result'] == 'SUCCESS'
            && verify_result['data'][0]['category'] == 'Restaurants';

        if (category_updated) { pass_count++; writeTestLog('PASS', 'updating transaction category changes the stored value'); }
        else { fail_count++; writeTestLog('FAIL', 'updating transaction category changes the stored value', JSON.stringify(verify_result['data'])); }
        expect(category_updated).toBe(true);
    });

    test('category override rule stored via upsert SQL', function()
    {
        const upsert_result = database_access.runDatabaseExecute(
            `INSERT INTO category_overrides (original_category, new_category)
                  VALUES (?, ?)
             ON CONFLICT(original_category) DO UPDATE SET new_category = excluded.new_category,
                                                           updated_at = datetime('now')`,
            ['Food & Drink', 'Restaurants']
        );
        const verify_result = database_access.runDatabaseQuery(
            "SELECT new_category FROM category_overrides WHERE original_category = ?",
            ['Food & Drink']
        );
        const rule_stored = verify_result['result'] == 'SUCCESS'
            && verify_result['data'].length == 1
            && verify_result['data'][0]['new_category'] == 'Restaurants';

        if (rule_stored) { pass_count++; writeTestLog('PASS', 'category override rule stored via upsert SQL'); }
        else { fail_count++; writeTestLog('FAIL', 'category override rule stored via upsert SQL', JSON.stringify(verify_result['data'])); }
        expect(rule_stored).toBe(true);
    });

    test('category override upsert updates existing rule without duplicate', function()
    {
        database_access.runDatabaseExecute(
            `INSERT INTO category_overrides (original_category, new_category)
                  VALUES (?, ?)
             ON CONFLICT(original_category) DO UPDATE SET new_category = excluded.new_category,
                                                           updated_at = datetime('now')`,
            ['Food & Drink', 'Dining Out']
        );
        const count_result = database_access.runDatabaseQuery(
            "SELECT COUNT(*) AS rule_count FROM category_overrides WHERE original_category = ?",
            ['Food & Drink']
        );
        const verify_result = database_access.runDatabaseQuery(
            "SELECT new_category FROM category_overrides WHERE original_category = ?",
            ['Food & Drink']
        );
        const only_one_rule = count_result['data'][0]['rule_count'] == 1;
        const rule_updated = verify_result['data'][0]['new_category'] == 'Dining Out';

        if (only_one_rule && rule_updated) { pass_count++; writeTestLog('PASS', 'category override upsert updates existing rule without duplicate'); }
        else { fail_count++; writeTestLog('FAIL', 'category override upsert updates existing rule without duplicate', JSON.stringify(verify_result['data'])); }
        expect(only_one_rule).toBe(true);
        expect(rule_updated).toBe(true);
    });

    test('merchant override stored via storeNormalizationOverride', function()
    {
        const store_result = merchant_normalizer.storeNormalizationOverride(
            'DOORDASH*STORE999',
            'DoorDash Food',
            database_access
        );
        const verify_result = database_access.runDatabaseQuery(
            "SELECT display_name FROM merchant_overrides WHERE raw_pattern = ?",
            ['DOORDASH*STORE999']
        );
        const override_stored = store_result['result'] == 'SUCCESS'
            && verify_result['result'] == 'SUCCESS'
            && verify_result['data'].length == 1
            && verify_result['data'][0]['display_name'] == 'DoorDash Food';

        if (override_stored) { pass_count++; writeTestLog('PASS', 'merchant override stored via storeNormalizationOverride'); }
        else { fail_count++; writeTestLog('FAIL', 'merchant override stored via storeNormalizationOverride', JSON.stringify(verify_result['data'])); }
        expect(override_stored).toBe(true);
    });

    test('merchant override is applied to normalization after storing', function()
    {
        const normalized_name = merchant_normalizer.normalizeMerchantName(
            'DOORDASH*STORE999',
            null,
            database_access
        );
        const override_applied = normalized_name == 'DoorDash Food';

        if (override_applied) { pass_count++; writeTestLog('PASS', 'merchant override is applied to normalization after storing'); }
        else { fail_count++; writeTestLog('FAIL', 'merchant override is applied to normalization after storing', 'got: ' + normalized_name); }
        expect(override_applied).toBe(true);
    });

    test('updating transaction merchant name persists correctly', function()
    {
        const update_result = database_access.runDatabaseExecute(
            "UPDATE transactions SET normalized_merchant_name = ?, updated_at = datetime('now') WHERE plaid_transaction_id = ?",
            ['DoorDash Food', 'tx-override-001']
        );
        const verify_result = database_access.runDatabaseQuery(
            "SELECT normalized_merchant_name FROM transactions WHERE plaid_transaction_id = ?",
            ['tx-override-001']
        );
        const merchant_updated = verify_result['result'] == 'SUCCESS'
            && verify_result['data'][0]['normalized_merchant_name'] == 'DoorDash Food';

        if (merchant_updated) { pass_count++; writeTestLog('PASS', 'updating transaction merchant name persists correctly'); }
        else { fail_count++; writeTestLog('FAIL', 'updating transaction merchant name persists correctly', JSON.stringify(verify_result['data'])); }
        expect(merchant_updated).toBe(true);
    });

    test('deleting merchant override removes the rule', function()
    {
        const id_result = database_access.runDatabaseQuery(
            "SELECT id FROM merchant_overrides WHERE raw_pattern = ?",
            ['DOORDASH*STORE999']
        );
        const override_id = id_result['data'][0]['id'];

        const delete_result = database_access.runDatabaseExecute(
            "DELETE FROM merchant_overrides WHERE id = ?",
            [override_id]
        );
        const verify_result = database_access.runDatabaseQuery(
            "SELECT id FROM merchant_overrides WHERE raw_pattern = ?",
            ['DOORDASH*STORE999']
        );
        const rule_deleted = delete_result['result'] == 'SUCCESS'
            && verify_result['data'].length == 0;

        if (rule_deleted) { pass_count++; writeTestLog('PASS', 'deleting merchant override removes the rule'); }
        else { fail_count++; writeTestLog('FAIL', 'deleting merchant override removes the rule', JSON.stringify(verify_result['data'])); }
        expect(rule_deleted).toBe(true);
    });

    test('deleting category override removes the rule', function()
    {
        const id_result = database_access.runDatabaseQuery(
            "SELECT id FROM category_overrides WHERE original_category = ?",
            ['Food & Drink']
        );
        const override_id = id_result['data'][0]['id'];

        const delete_result = database_access.runDatabaseExecute(
            "DELETE FROM category_overrides WHERE id = ?",
            [override_id]
        );
        const verify_result = database_access.runDatabaseQuery(
            "SELECT id FROM category_overrides WHERE original_category = ?",
            ['Food & Drink']
        );
        const rule_deleted = delete_result['result'] == 'SUCCESS'
            && verify_result['data'].length == 0;

        if (rule_deleted) { pass_count++; writeTestLog('PASS', 'deleting category override removes the rule'); }
        else { fail_count++; writeTestLog('FAIL', 'deleting category override removes the rule', JSON.stringify(verify_result['data'])); }
        expect(rule_deleted).toBe(true);
    });
});
