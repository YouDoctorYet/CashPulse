const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U070';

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

describe('Description cleaner strips INDN, CO ID, DES, PPD/CCD/WEB patterns', function()
{
    test('strips INDN: and the following name', function()
    {
        const test_name = 'strips INDN: and the following name';

        const input = 'PAYMENT INDN:JOHN DOE';
        const result = cleanBankDescription(input);

        const has_indn = result.toUpperCase().indexOf('INDN:') != -1;
        if (!has_indn) { pass_count++; writeTestLog('PASS', test_name, 'result: ' + result); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'INDN: still present in: ' + result); }
        expect(has_indn).toBe(false);
    });

    test('strips CO ID: and its value', function()
    {
        const test_name = 'strips CO ID: and its value';

        const input = 'SOME PAYMENT CO ID:12345678 END';
        const result = cleanBankDescription(input);

        const has_co_id = result.toUpperCase().indexOf('CO ID:') != -1;
        if (!has_co_id) { pass_count++; writeTestLog('PASS', test_name, 'result: ' + result); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'CO ID: still present in: ' + result); }
        expect(has_co_id).toBe(false);
    });

    test('strips DES: prefix but keeps the purpose value', function()
    {
        const test_name = 'strips DES: prefix but keeps the purpose value';

        const input = 'CHASE CREDIT CRD DES:AUTOPAY';
        const result = cleanBankDescription(input);

        const has_des_prefix = result.toUpperCase().indexOf('DES:') != -1;
        const has_autopay = result.toUpperCase().indexOf('AUTOPAY') != -1;

        if (!has_des_prefix && has_autopay) { pass_count++; writeTestLog('PASS', test_name, 'result: ' + result); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'result: ' + result); }
        expect(has_des_prefix).toBe(false);
        expect(has_autopay).toBe(true);
    });

    test('strips PPD suffix at end of string', function()
    {
        const test_name = 'strips PPD suffix at end of string';

        const input = 'BILT CARD HOUSING PPD';
        const result = cleanBankDescription(input);

        const ends_with_ppd = /\bPPD\s*$/i.test(result);
        if (!ends_with_ppd) { pass_count++; writeTestLog('PASS', test_name, 'result: ' + result); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'PPD still at end of: ' + result); }
        expect(ends_with_ppd).toBe(false);
    });

    test('strips CCD suffix at end of string', function()
    {
        const test_name = 'strips CCD suffix at end of string';

        const input = 'WIRE TRANSFER CCD';
        const result = cleanBankDescription(input);

        const ends_with_ccd = /\bCCD\s*$/i.test(result);
        if (!ends_with_ccd) { pass_count++; writeTestLog('PASS', test_name, 'result: ' + result); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'CCD still at end of: ' + result); }
        expect(ends_with_ccd).toBe(false);
    });

    test('strips WEB suffix at end of string', function()
    {
        const test_name = 'strips WEB suffix at end of string';

        const input = 'ONLINE PAYMENT WEB';
        const result = cleanBankDescription(input);

        const ends_with_web = /\bWEB\s*$/i.test(result);
        if (!ends_with_web) { pass_count++; writeTestLog('PASS', test_name, 'result: ' + result); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'WEB still at end of: ' + result); }
        expect(ends_with_web).toBe(false);
    });

    test('full complex bank string is cleaned correctly', function()
    {
        const test_name = 'full complex bank string is cleaned correctly';

        const input = 'WF CREDIT CARD DES:AUTO PAY ID:XXXXXXXXXXX6872 INDN:WANG,ZUN CO ID:50260000 PPD';
        const result = cleanBankDescription(input);

        const no_id = result.indexOf('ID:XXXXXXXXXXX') == -1;
        const no_indn = result.toUpperCase().indexOf('INDN:') == -1;
        const no_co_id = result.toUpperCase().indexOf('CO ID:') == -1;
        const no_ppd = !/\bPPD\b/i.test(result);
        const no_des = result.toUpperCase().indexOf('DES:') == -1;

        const all_clean = no_id && no_indn && no_co_id && no_ppd && no_des;
        if (all_clean) { pass_count++; writeTestLog('PASS', test_name, 'result: ' + result); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'result: ' + result); }
        expect(all_clean).toBe(true);
    });
});
