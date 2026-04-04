const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U080_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U080] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

describe('Spending dashboard still shows all accounts including credit cards', function()
{
    test('ipc_transactions queries do not filter by account type', function()
    {
        const test_name = 'spending queries do not filter by account type';
        const source = fs.readFileSync(path.resolve('electron-app/src/main/ipc/ipc_transactions.js'), 'utf8');

        const spending_section = source.substring(
            source.indexOf('function buildSpendingFilterConditions'),
            source.indexOf('module.exports')
        );

        expect(spending_section).not.toContain("account_type IN ('checking'");
        expect(spending_section).not.toContain("account_type IN ('depository'");
        expect(spending_section).not.toContain("account_type =");
        writeLog(test_name, 'PASS', '');
    });

    test('ipc_accounts getTransactions does not filter by account type', function()
    {
        const test_name = 'accounts getTransactions does not filter by account type';
        const source = fs.readFileSync(path.resolve('electron-app/src/main/ipc/ipc_accounts.js'), 'utf8');

        const get_tx_start = source.indexOf("accounts:getTransactions");
        const get_tx_end = source.indexOf("accounts:backfillData");
        const get_tx_section = source.substring(get_tx_start, get_tx_end);

        expect(get_tx_section).not.toContain("account_type IN");
        expect(get_tx_section).not.toContain("account_type =");
        writeLog(test_name, 'PASS', '');
    });

    test('projection engine detection queries exclude credit accounts', function()
    {
        const test_name = 'detection excludes credit accounts';
        const source = fs.readFileSync(path.resolve('electron-app/src/main/modules/recurring_detector/recurring_detector.js'), 'utf8');

        const credit_matches = source.match(/account_type.*credit/gi) || [];
        expect(credit_matches.length).toBe(0);
        writeLog(test_name, 'PASS', 'No credit account references in detection queries');
    });
});
