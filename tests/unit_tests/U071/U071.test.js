const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U071';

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

const merchant_normalizer = require('../../../electron-app/src/main/modules/merchant_normalizer/merchant_normalizer.js');
const cleanBankDescription = merchant_normalizer.cleanBankDescription;

afterAll(function()
{
    flushTestLogs();
});

describe('Description cleaner preserves already-clean descriptions', function()
{
    test('returns null unchanged', function()
    {
        const test_name = 'returns null unchanged';
        const result = cleanBankDescription(null);
        if (result == null) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'got: ' + result); }
        expect(result).toBeNull();
    });

    test('returns empty string unchanged', function()
    {
        const test_name = 'returns empty string unchanged';
        const result = cleanBankDescription('');
        if (result == '') { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'got: ' + result); }
        expect(result).toBe('');
    });

    test('human-readable description with no noise is returned trimmed', function()
    {
        const test_name = 'human-readable description with no noise is returned trimmed';
        const input = 'Paycheck';
        const result = cleanBankDescription(input);
        if (result == 'Paycheck') { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'got: ' + result); }
        expect(result).toBe('Paycheck');
    });

    test('title-cased description stays title cased', function()
    {
        const test_name = 'title-cased description stays title cased';
        const input = 'Monthly Rent Payment';
        const result = cleanBankDescription(input);
        if (result == 'Monthly Rent Payment') { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'got: ' + result); }
        expect(result).toBe('Monthly Rent Payment');
    });

    test('merchant name without noise patterns is preserved', function()
    {
        const test_name = 'merchant name without noise patterns is preserved';
        const input = 'Netflix';
        const result = cleanBankDescription(input);
        if (result == 'Netflix') { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'got: ' + result); }
        expect(result).toBe('Netflix');
    });

    test('DoorDash-style name without noise is preserved', function()
    {
        const test_name = 'DoorDash-style name without noise is preserved';
        const input = 'DoorDash';
        const result = cleanBankDescription(input);
        if (result == 'DoorDash') { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'got: ' + result); }
        expect(result).toBe('DoorDash');
    });

    test('cleanBankDescription does not alter strings without noise patterns', function()
    {
        const test_name = 'cleanBankDescription does not alter strings without noise patterns';
        const inputs = ['Chase Auto Pay', 'Bilt Rent', 'Salary Deposit', 'Gym Membership'];
        let all_preserved = true;
        let failed_input = '';
        for (const input of inputs)
        {
            const result = cleanBankDescription(input);
            if (result != input) { all_preserved = false; failed_input = input + ' -> ' + result; break; }
        }
        if (all_preserved) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, failed_input); }
        expect(all_preserved).toBe(true);
    });
});
