const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U075_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U075] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

describe('All IPC display paths apply cleanBankDescription', function()
{
    test('ipc_accounts getTransactions cleans normalized_merchant_name', function()
    {
        const test_name = 'ipc_accounts getTransactions cleans normalized_merchant_name';
        const source = fs.readFileSync(path.resolve('electron-app/src/main/ipc/ipc_accounts.js'), 'utf8');
        expect(source).toContain('cleanBankDescription');
        expect(source).toContain("normalized_merchant_name'] = merchant_module.cleanBankDescription");
        writeLog(test_name, 'PASS', '');
    });

    test('ipc_projection getPatterns cleans description', function()
    {
        const test_name = 'ipc_projection getPatterns cleans description';
        const source = fs.readFileSync(path.resolve('electron-app/src/main/ipc/ipc_projection.js'), 'utf8');
        const get_patterns_match = source.indexOf("getPatterns");
        const clean_after_patterns = source.indexOf("cleanBankDescription", get_patterns_match);
        expect(clean_after_patterns).toBeGreaterThan(get_patterns_match);
        writeLog(test_name, 'PASS', '');
    });

    test('ipc_projection calculateProjection cleans ledger descriptions', function()
    {
        const test_name = 'ipc_projection calculateProjection cleans ledger descriptions';
        const source = fs.readFileSync(path.resolve('electron-app/src/main/ipc/ipc_projection.js'), 'utf8');
        const calc_match = source.indexOf("calculateProjection");
        const clean_after_calc = source.indexOf("cleanBankDescription", calc_match);
        expect(clean_after_calc).toBeGreaterThan(calc_match);
        writeLog(test_name, 'PASS', '');
    });

    test('ipc_projection detectAndSave cleans suggestion descriptions', function()
    {
        const test_name = 'ipc_projection detectAndSave cleans suggestion descriptions';
        const source = fs.readFileSync(path.resolve('electron-app/src/main/ipc/ipc_projection.js'), 'utf8');
        const detect_match = source.indexOf("detectAndSave");
        const clean_after_detect = source.indexOf("cleanBankDescription", detect_match);
        expect(clean_after_detect).toBeGreaterThan(detect_match);
        writeLog(test_name, 'PASS', '');
    });

    test('ipc_manual_entries getAll cleans descriptions', function()
    {
        const test_name = 'ipc_manual_entries getAll cleans descriptions';
        const source = fs.readFileSync(path.resolve('electron-app/src/main/ipc/ipc_manual_entries.js'), 'utf8');
        const get_all_match = source.indexOf("getAll");
        const clean_after_getall = source.indexOf("cleanBankDescription", get_all_match);
        expect(clean_after_getall).toBeGreaterThan(get_all_match);
        writeLog(test_name, 'PASS', '');
    });

    test('ipc_manual_entries getSuggestions cleans descriptions', function()
    {
        const test_name = 'ipc_manual_entries getSuggestions cleans descriptions';
        const source = fs.readFileSync(path.resolve('electron-app/src/main/ipc/ipc_manual_entries.js'), 'utf8');
        const suggestions_match = source.indexOf("getSuggestions");
        const clean_after_suggestions = source.indexOf("cleanBankDescription", suggestions_match);
        expect(clean_after_suggestions).toBeGreaterThan(suggestions_match);
        writeLog(test_name, 'PASS', '');
    });

    test('ipc_dashboard cleans recent transaction merchant names', function()
    {
        const test_name = 'ipc_dashboard cleans recent transaction merchant names';
        const source = fs.readFileSync(path.resolve('electron-app/src/main/ipc/ipc_dashboard.js'), 'utf8');
        expect(source).toContain("cleanBankDescription");
        expect(source).toContain("normalized_merchant_name");
        writeLog(test_name, 'PASS', '');
    });

    test('ipc_dashboard cleans next income/expense descriptions', function()
    {
        const test_name = 'ipc_dashboard cleans next income/expense descriptions';
        const source = fs.readFileSync(path.resolve('electron-app/src/main/ipc/ipc_dashboard.js'), 'utf8');
        const next_income_match = source.indexOf("next_income");
        const clean_after_income = source.indexOf("cleanBankDescription", next_income_match);
        expect(clean_after_income).toBeGreaterThan(next_income_match);
        writeLog(test_name, 'PASS', '');
    });

    test('ipc_transactions getSpendingByMerchant cleans merchant names', function()
    {
        const test_name = 'ipc_transactions getSpendingByMerchant cleans merchant names';
        const source = fs.readFileSync(path.resolve('electron-app/src/main/ipc/ipc_transactions.js'), 'utf8');
        const merchant_match = source.indexOf("getSpendingByMerchant");
        const clean_after_merchant = source.indexOf("cleanBankDescription", merchant_match);
        expect(clean_after_merchant).toBeGreaterThan(merchant_match);
        writeLog(test_name, 'PASS', '');
    });
});
