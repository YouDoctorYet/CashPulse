const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U054';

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

const recurring_detector = require('../../../electron-app/src/main/modules/recurring_detector/recurring_detector.js');

afterAll(function()
{
    flushTestLogs();
});

describe('Median paycheck amount calculation', function()
{
    test('computeMedianAmount returns median of odd-length list', function()
    {
        const test_name = 'computeMedianAmount returns median of odd-length list';
        const result = recurring_detector.computeMedianAmount([-2200, -2210, -2195], 5);
        const is_correct = result == 2200;

        if (is_correct) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'got=' + result); }
        expect(result).toBe(2200);
    });

    test('computeMedianAmount returns median of even-length list', function()
    {
        const test_name = 'computeMedianAmount returns median of even-length list';
        const result = recurring_detector.computeMedianAmount([-2200, -2210, -2195, -2205], 5);
        const expected_val = (2200 + 2205) / 2;
        const is_correct = result == expected_val;

        if (is_correct) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'got=' + result + ' expected=' + expected_val); }
        expect(result).toBe(expected_val);
    });

    test('computeMedianAmount limits to max_count entries', function()
    {
        const test_name = 'computeMedianAmount limits to max_count entries';
        const result = recurring_detector.computeMedianAmount([-2200, -2210, -2195, -2205, -2200, -9999, -9999], 5);
        const is_reasonable = result > 2190 && result < 2220;

        if (is_reasonable) { pass_count++; writeTestLog('PASS', test_name, 'got=' + result); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'got=' + result + ' expected 2190-2220'); }
        expect(is_reasonable).toBe(true);
    });

    test('computeMedianAmount uses absolute values', function()
    {
        const test_name = 'computeMedianAmount uses absolute values';
        const result = recurring_detector.computeMedianAmount([-2200, -2210, -2195], 5);
        const is_positive = result > 0;

        if (is_positive) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'got=' + result); }
        expect(is_positive).toBe(true);
    });

    test('computeMedianAmount returns 0 for empty list', function()
    {
        const test_name = 'computeMedianAmount returns 0 for empty list';
        const result = recurring_detector.computeMedianAmount([], 5);

        if (result == 0) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'got=' + result); }
        expect(result).toBe(0);
    });

    test('median is more robust than average against bonus outlier', function()
    {
        const test_name = 'median is more robust than average against bonus outlier';
        const amounts = [-2200, -2200, -5000, -2200, -2200];
        const median_result = recurring_detector.computeMedianAmount(amounts, 5);
        const is_robust = median_result == 2200;

        if (is_robust) { pass_count++; writeTestLog('PASS', test_name, 'median=' + median_result); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'median=' + median_result + ' expected 2200'); }
        expect(is_robust).toBe(true);
    });
});
