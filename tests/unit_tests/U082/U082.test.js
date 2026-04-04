const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U082_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U082] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));
const database_access = require(path.resolve('electron-app/src/main/modules/database_access/database_access.js'));

const temp_dir = path.join(__dirname, '..', '..', '..', 'temp', 'test_u082');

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
});

afterAll(function()
{
    database_access.closeDatabaseConnection();
    const db_file = path.join(temp_dir, 'data', 'cashpulse.db');
    if (fs.existsSync(db_file)) fs.unlinkSync(db_file);
});

describe('Past mode anchor is the 1st of the clicked date month', function()
{
    test('anchor_date is the 1st for mid-month click', function()
    {
        const test_name = 'anchor is 1st for mid-month click';
        const result = projection_engine.calculateProjection('2026-03-15', database_access);

        expect(result['result']).toBe('SUCCESS');
        expect(result['anchor_date']).toBe('2026-03-01');
        writeLog(test_name, 'PASS', 'anchor: ' + result['anchor_date']);
    });

    test('anchor_date is the 1st for end-of-month click', function()
    {
        const test_name = 'anchor is 1st for end-of-month click';
        const result = projection_engine.calculateProjection('2026-02-28', database_access);

        expect(result['result']).toBe('SUCCESS');
        expect(result['anchor_date']).toBe('2026-02-01');
        writeLog(test_name, 'PASS', 'anchor: ' + result['anchor_date']);
    });

    test('anchor_date is the 1st for 1st-of-month click', function()
    {
        const test_name = 'anchor is 1st for 1st-of-month click';
        const result = projection_engine.calculateProjection('2026-01-01', database_access);

        expect(result['result']).toBe('SUCCESS');
        expect(result['anchor_date']).toBe('2026-01-01');
        writeLog(test_name, 'PASS', 'anchor: ' + result['anchor_date']);
    });

    test('target_date matches the clicked date', function()
    {
        const test_name = 'target_date matches clicked date';
        const result = projection_engine.calculateProjection('2026-03-20', database_access);

        expect(result['result']).toBe('SUCCESS');
        expect(result['target_date']).toBe('2026-03-20');
        writeLog(test_name, 'PASS', '');
    });
});
