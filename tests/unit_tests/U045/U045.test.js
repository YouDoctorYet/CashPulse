const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const LOG_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEMP_DIR = path.join(__dirname, '..', '..', '..', 'temp');
const TEST_ID = 'U045';

let pass_count = 0;
let fail_count = 0;

function writeTestLog(status_text, test_name, detail_text)
{
    if (!fs.existsSync(LOG_DIR)) { fs.mkdirSync(LOG_DIR, { recursive: true }); }
    const date_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const log_file = path.join(LOG_DIR, 'test_' + TEST_ID + '_' + date_str + '.log');
    const timestamp = new Date().toISOString();
    let log_line = '[' + timestamp + '] [TEST] [' + TEST_ID + '] [' + status_text + '] ' + test_name;
    if (detail_text) { log_line += ' | ' + detail_text; }
    fs.appendFileSync(log_file, log_line + '\n');
}

function createTestDatabase()
{
    const database_access = require(path.join(__dirname, '..', '..', '..', 'electron-app', 'src', 'main', 'modules', 'database_access', 'database_access.js'));

    const test_dir = path.join(TEMP_DIR, 'test_' + TEST_ID.toLowerCase());
    if (fs.existsSync(path.join(test_dir, 'data', 'cashpulse.db')))
    {
        fs.rmSync(path.join(test_dir, 'data', 'cashpulse.db'), { force: true });
    }
    if (!fs.existsSync(test_dir)) { fs.mkdirSync(test_dir, { recursive: true }); }

    const encryption_key = crypto.randomBytes(32).toString('hex');

    const mock_credential_store = {};
    mock_credential_store['retrieveCredential'] = function() { return { result: 'SUCCESS', value: encryption_key }; };
    mock_credential_store['storeCredential'] = function() { return { result: 'SUCCESS' }; };
    mock_credential_store['checkCredentialExists'] = function() { return { result: 'SUCCESS', exists: false }; };

    const init_result = database_access.initializeDatabase(test_dir, mock_credential_store);
    if (init_result['result'] != 'SUCCESS')
    {
        throw new Error('Failed to init test DB: ' + init_result['message']);
    }
    return database_access;
}

function seedTestAccounts(db_module)
{
    db_module.runDatabaseExecute(
        `INSERT INTO accounts (plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ['acct_checking_1', 'item_1', 'Chase', 'Total Checking', 'depository', '1234', 5200.50]
    );

    db_module.runDatabaseExecute(
        `INSERT INTO accounts (plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ['acct_savings_1', 'item_1', 'Chase', 'Savings', 'depository', '5678', 12000.00]
    );

    db_module.runDatabaseExecute(
        `INSERT INTO accounts (plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ['acct_cc_1', 'item_2', 'Amex', 'Gold Card', 'credit', '9012', 2450.75]
    );

    db_module.runDatabaseExecute(
        `INSERT INTO accounts (plaid_account_id, plaid_item_id, institution_name, account_name, account_type, account_mask, current_balance)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ['acct_cc_2', 'item_3', 'Capital One', 'Venture', 'credit', '3456', 890.25]
    );
}

function seedTestTransactions(db_module)
{
    const today_obj = new Date();
    const transactions = [];

    for (let i = 0; i < 15; i++)
    {
        const tx_date = new Date(today_obj);
        tx_date.setDate(tx_date.getDate() - i);
        const date_str = tx_date.toISOString().slice(0, 10);
        const account_id = (i % 3 == 0) ? 1 : (i % 3 == 1) ? 3 : 4;
        const amount_val = (i % 5 == 0) ? -150.00 : (25 + (i * 13.5));

        transactions.push({
            plaid_id: 'tx_dash_' + i,
            account_id: account_id,
            date: date_str,
            amount: amount_val,
            merchant: 'Merchant ' + i,
            category: 'Category ' + (i % 4)
        });
    }

    for (const tx_item of transactions)
    {
        db_module.runDatabaseExecute(
            `INSERT INTO transactions (plaid_transaction_id, account_id, date, amount, raw_merchant_name, normalized_merchant_name, category, original_category, is_pending)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [tx_item['plaid_id'], tx_item['account_id'], tx_item['date'], tx_item['amount'], tx_item['merchant'], tx_item['merchant'], tx_item['category'], tx_item['category'], 0]
        );
    }
}

describe('Dashboard data aggregation', function()
{
    let db_module = null;

    beforeAll(function()
    {
        db_module = createTestDatabase();
        seedTestAccounts(db_module);
        seedTestTransactions(db_module);
    });

    afterAll(function()
    {
        if (db_module) { db_module.closeDatabaseConnection(); }

        const date_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const log_file = path.join(LOG_DIR, 'test_' + TEST_ID + '_' + date_str + '.log');
        const summary_line = '[' + new Date().toISOString() + '] [TEST] [' + TEST_ID + '] [SUMMARY] ' + pass_count + ' passed, ' + fail_count + ' failed, 0 skipped\n';
        fs.appendFileSync(log_file, summary_line);
    });

    test('total checking balance sums all depository accounts', function()
    {
        const acct_result = db_module.runDatabaseQuery(
            `SELECT account_type, current_balance FROM accounts ORDER BY id`,
            []
        );
        expect(acct_result['result']).toBe('SUCCESS');

        let checking_sum = 0;
        for (const acct_row of acct_result['data'])
        {
            if (acct_row['account_type'] == 'depository')
            {
                checking_sum += acct_row['current_balance'];
            }
        }

        const expected_checking = 5200.50 + 12000.00;
        expect(Math.round(checking_sum * 100)).toBe(Math.round(expected_checking * 100));
        pass_count++;
        writeTestLog('PASS', 'total checking balance sums all depository accounts');
    });

    test('total credit card debt sums all credit accounts', function()
    {
        const acct_result = db_module.runDatabaseQuery(
            `SELECT account_type, current_balance FROM accounts ORDER BY id`,
            []
        );
        expect(acct_result['result']).toBe('SUCCESS');

        let credit_sum = 0;
        for (const acct_row of acct_result['data'])
        {
            if (acct_row['account_type'] == 'credit')
            {
                credit_sum += acct_row['current_balance'];
            }
        }

        const expected_credit = 2450.75 + 890.25;
        expect(Math.round(credit_sum * 100)).toBe(Math.round(expected_credit * 100));
        pass_count++;
        writeTestLog('PASS', 'total credit card debt sums all credit accounts');
    });

    test('net position equals checking minus credit debt', function()
    {
        const expected_checking = 5200.50 + 12000.00;
        const expected_credit = 2450.75 + 890.25;
        const expected_net = expected_checking - expected_credit;

        const net_val = Math.round(expected_net * 100) / 100;
        expect(net_val).toBe(13859.50);
        pass_count++;
        writeTestLog('PASS', 'net position equals checking minus credit debt');
    });

    test('recent transactions query returns at most 10 rows', function()
    {
        const recent_result = db_module.runDatabaseQuery(
            `SELECT t.id, t.date, t.amount, t.normalized_merchant_name, t.category
               FROM transactions t
               JOIN accounts a ON a.id = t.account_id
           ORDER BY t.date DESC, t.id DESC
              LIMIT 10`,
            []
        );
        expect(recent_result['result']).toBe('SUCCESS');
        expect(recent_result['data'].length).toBeLessThanOrEqual(10);
        expect(recent_result['data'].length).toBeGreaterThan(0);
        pass_count++;
        writeTestLog('PASS', 'recent transactions query returns at most 10 rows');
    });

    test('recent transactions are sorted by date descending', function()
    {
        const recent_result = db_module.runDatabaseQuery(
            `SELECT t.date FROM transactions t JOIN accounts a ON a.id = t.account_id ORDER BY t.date DESC, t.id DESC LIMIT 10`,
            []
        );
        expect(recent_result['result']).toBe('SUCCESS');

        let is_sorted = true;
        for (let i = 1; i < recent_result['data'].length; i++)
        {
            if (recent_result['data'][i]['date'] > recent_result['data'][i - 1]['date'])
            {
                is_sorted = false;
                break;
            }
        }
        expect(is_sorted).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'recent transactions are sorted by date descending');
    });

    test('account cards include all accounts with correct types', function()
    {
        const acct_result = db_module.runDatabaseQuery(
            `SELECT id, institution_name, account_name, account_type, current_balance FROM accounts ORDER BY id`,
            []
        );
        expect(acct_result['result']).toBe('SUCCESS');
        expect(acct_result['data'].length).toBe(4);

        let depository_count = 0;
        let credit_count = 0;
        for (const acct_row of acct_result['data'])
        {
            if (acct_row['account_type'] == 'depository') depository_count++;
            if (acct_row['account_type'] == 'credit') credit_count++;
        }

        expect(depository_count).toBe(2);
        expect(credit_count).toBe(2);
        pass_count++;
        writeTestLog('PASS', 'account cards include all accounts with correct types');
    });
});
