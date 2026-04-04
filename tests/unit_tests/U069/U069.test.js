const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U069';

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

describe('Description cleaner strips ID: patterns', function()
{
    test('strips ID: followed by alphanumeric value', function()
    {
        const test_name = 'strips ID: followed by alphanumeric value';

        const input = 'CHASE CREDIT CRD DES:AUTOPAY ID:XXXXXXXXXXX13529 INDN:WANG ZUN CO ID:XXXX392';
        const result = cleanBankDescription(input);

        const has_id_pattern = result.indexOf('ID:XXXXXXXXXXX13529') != -1;
        if (!has_id_pattern) { pass_count++; writeTestLog('PASS', test_name, 'result: ' + result); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'ID: pattern still present in: ' + result); }
        expect(result.indexOf('ID:XXXXXXXXXXX13529')).toBe(-1);
    });

    test('strips multiple ID: patterns in one string', function()
    {
        const test_name = 'strips multiple ID: patterns in one string';

        const input = 'PAYMENT ID:ABC123 ANOTHER ID:DEF456 END';
        const result = cleanBankDescription(input);

        const still_has_id = /ID:[A-Z0-9]+/i.test(result);
        if (!still_has_id) { pass_count++; writeTestLog('PASS', test_name, 'result: ' + result); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'ID: still present in: ' + result); }
        expect(still_has_id).toBe(false);
    });

    test('strips CO ID: pattern separately from standalone ID:', function()
    {
        const test_name = 'strips CO ID: pattern separately from standalone ID:';

        const input = 'WF CREDIT CARD DES:AUTO PAY ID:XXXXXXXXXXX6872 CO ID:50260000 PPD';
        const result = cleanBankDescription(input);

        const has_co_id = result.indexOf('CO ID:') != -1;
        const has_id = result.indexOf('ID:XXXXXXXXXXX') != -1;
        const both_gone = !has_co_id && !has_id;

        if (both_gone) { pass_count++; writeTestLog('PASS', test_name, 'result: ' + result); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'result: ' + result); }
        expect(has_co_id).toBe(false);
        expect(has_id).toBe(false);
    });

    test('strips empty ID: value (ID: with nothing after)', function()
    {
        const test_name = 'strips empty ID: value (ID: with nothing after)';

        const input = 'BILT CARD DES:HOUSING ID: INDN:zun wang CO ID:XXXXX72402 PPD';
        const result = cleanBankDescription(input);

        const has_id_colon = /\bID:\s*[^\s]/.test(result);
        if (!has_id_colon) { pass_count++; writeTestLog('PASS', test_name, 'result: ' + result); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'ID: still found in: ' + result); }
        expect(has_id_colon).toBe(false);
    });
});
