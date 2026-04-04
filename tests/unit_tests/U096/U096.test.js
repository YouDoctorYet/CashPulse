const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U096_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U096] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

describe('Transfer between own checking accounts does not affect projection (net zero)', function()
{
    test('markInterAccountTransfers detects matching debit/credit pairs', function()
    {
        const test_name = 'transfer detection';

        const ledger_entries = [];

        const entry_a = {};
        entry_a['date'] = '2026-04-15';
        entry_a['description'] = 'Transfer to Chase';
        entry_a['amount'] = -500;
        entry_a['account_id'] = 1;
        entry_a['running_balance'] = 2500;
        entry_a['entry_type'] = 'expense';
        ledger_entries.push(entry_a);

        const entry_b = {};
        entry_b['date'] = '2026-04-15';
        entry_b['description'] = 'Transfer from BOA';
        entry_b['amount'] = 500;
        entry_b['account_id'] = 2;
        entry_b['running_balance'] = 2000;
        entry_b['entry_type'] = 'income';
        ledger_entries.push(entry_b);

        const result = projection_engine.markInterAccountTransfers(ledger_entries);

        let transfer_count = 0;
        for (const entry of result)
        {
            if (entry['entry_type'] == 'transfer') transfer_count++;
        }
        expect(transfer_count).toBe(2);

        writeLog(test_name, 'PASS', 'transfers found: ' + transfer_count);
    });

    test('non-matching amounts are not marked as transfers', function()
    {
        const test_name = 'non-matching not transfer';

        const ledger_entries = [];

        const entry_a = {};
        entry_a['date'] = '2026-04-15';
        entry_a['description'] = 'Payment';
        entry_a['amount'] = -500;
        entry_a['account_id'] = 1;
        entry_a['running_balance'] = 2500;
        entry_a['entry_type'] = 'expense';
        ledger_entries.push(entry_a);

        const entry_b = {};
        entry_b['date'] = '2026-04-15';
        entry_b['description'] = 'Deposit';
        entry_b['amount'] = 300;
        entry_b['account_id'] = 2;
        entry_b['running_balance'] = 1800;
        entry_b['entry_type'] = 'income';
        ledger_entries.push(entry_b);

        const result = projection_engine.markInterAccountTransfers(ledger_entries);

        for (const entry of result)
        {
            expect(entry['entry_type']).not.toBe('transfer');
        }

        writeLog(test_name, 'PASS', '');
    });
});
