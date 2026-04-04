const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U092_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U092] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));
const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u092');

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
        `INSERT INTO recurring_patterns (account_id, description, pattern_type, typical_amount, frequency_days, last_occurrence_date, next_projected_date)
         VALUES (1, 'Old Gym Membership', 'recurring_expense', 80, 30, '2025-10-15', '2025-11-15')`,
        []
    );
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    const db_file = path.join(temp_dir, 'data', 'cashpulse.db');
    if (fs.existsSync(db_file)) fs.unlinkSync(db_file);
});

describe('Pattern with 3+ occurrences projects even if last occurrence was months ago (no auto-expiry)', function()
{
    test('old pattern with 8 occurrences still generates future events', function()
    {
        const test_name = 'stale pattern not expired';
        const future_date = '2026-06-15';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');

        let has_gym = false;
        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Old Gym Membership') has_gym = true;
        }
        expect(has_gym).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('stale pattern events still have source=auto-detected', function()
    {
        const test_name = 'stale pattern source correct';
        const future_date = '2026-06-15';
        const result = projection_engine.calculateProjection(future_date, database_access);

        expect(result['result']).toBe('SUCCESS');

        for (const entry of result['ledger'])
        {
            if (entry['description'] == 'Old Gym Membership')
            {
                expect(entry['source']).toBe('auto-detected');
                expect(entry['amount_type']).toBe('Projected');
            }
        }

        writeLog(test_name, 'PASS', '');
    });
});
