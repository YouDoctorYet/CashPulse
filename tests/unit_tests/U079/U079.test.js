const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U079_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U079] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

describe('Transfer detection between own checking accounts', function()
{
    test('matching debit and credit on same date across accounts are marked as transfer', function()
    {
        const test_name = 'matching debit/credit on same date marked as transfer';
        const ledger = [
            { date: '2026-03-05', amount: -500, account_id: 1, entry_type: 'expense', description: 'BOA Transfer' },
            { date: '2026-03-05', amount: 500, account_id: 2, entry_type: 'income', description: 'Chase Deposit' }
        ];

        projection_engine.markInterAccountTransfers(ledger);

        expect(ledger[0]['entry_type']).toBe('transfer');
        expect(ledger[1]['entry_type']).toBe('transfer');
        expect(ledger[0]['description']).toBe('Transfer between accounts');
        expect(ledger[1]['description']).toBe('Transfer between accounts');
        writeLog(test_name, 'PASS', '');
    });

    test('non-matching amounts are not marked as transfer', function()
    {
        const test_name = 'non-matching amounts not marked as transfer';
        const ledger = [
            { date: '2026-03-05', amount: -500, account_id: 1, entry_type: 'expense', description: 'Payment' },
            { date: '2026-03-05', amount: 300, account_id: 2, entry_type: 'income', description: 'Deposit' }
        ];

        projection_engine.markInterAccountTransfers(ledger);

        expect(ledger[0]['entry_type']).toBe('expense');
        expect(ledger[1]['entry_type']).toBe('income');
        writeLog(test_name, 'PASS', '');
    });

    test('same account transactions are not marked as transfer', function()
    {
        const test_name = 'same account not marked as transfer';
        const ledger = [
            { date: '2026-03-05', amount: -500, account_id: 1, entry_type: 'expense', description: 'Payment' },
            { date: '2026-03-05', amount: 500, account_id: 1, entry_type: 'income', description: 'Deposit' }
        ];

        projection_engine.markInterAccountTransfers(ledger);

        expect(ledger[0]['entry_type']).toBe('expense');
        expect(ledger[1]['entry_type']).toBe('income');
        writeLog(test_name, 'PASS', '');
    });

    test('different dates are not matched as transfer', function()
    {
        const test_name = 'different dates not matched';
        const ledger = [
            { date: '2026-03-05', amount: -500, account_id: 1, entry_type: 'expense', description: 'Payment' },
            { date: '2026-03-06', amount: 500, account_id: 2, entry_type: 'income', description: 'Deposit' }
        ];

        projection_engine.markInterAccountTransfers(ledger);

        expect(ledger[0]['entry_type']).toBe('expense');
        expect(ledger[1]['entry_type']).toBe('income');
        writeLog(test_name, 'PASS', '');
    });

    test('two expenses on same date across accounts are not transfer', function()
    {
        const test_name = 'two expenses not transfer';
        const ledger = [
            { date: '2026-03-05', amount: -500, account_id: 1, entry_type: 'expense', description: 'Payment A' },
            { date: '2026-03-05', amount: -500, account_id: 2, entry_type: 'expense', description: 'Payment B' }
        ];

        projection_engine.markInterAccountTransfers(ledger);

        expect(ledger[0]['entry_type']).toBe('expense');
        expect(ledger[1]['entry_type']).toBe('expense');
        writeLog(test_name, 'PASS', '');
    });

    test('real transactions alongside transfer are unaffected', function()
    {
        const test_name = 'real transactions alongside transfer unaffected';
        const ledger = [
            { date: '2026-03-05', amount: -500, account_id: 1, entry_type: 'expense', description: 'Transfer Out' },
            { date: '2026-03-05', amount: 500, account_id: 2, entry_type: 'income', description: 'Transfer In' },
            { date: '2026-03-05', amount: -100, account_id: 1, entry_type: 'expense', description: 'Rent' },
            { date: '2026-03-05', amount: 2000, account_id: 1, entry_type: 'income', description: 'Paycheck' }
        ];

        projection_engine.markInterAccountTransfers(ledger);

        expect(ledger[0]['entry_type']).toBe('transfer');
        expect(ledger[1]['entry_type']).toBe('transfer');
        expect(ledger[2]['entry_type']).toBe('expense');
        expect(ledger[2]['description']).toBe('Rent');
        expect(ledger[3]['entry_type']).toBe('income');
        expect(ledger[3]['description']).toBe('Paycheck');
        writeLog(test_name, 'PASS', '');
    });
});
