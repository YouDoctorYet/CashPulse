const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U050';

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

const projection_engine = require('../../../electron-app/src/main/subsystems/projection_engine/projection_engine.js');

const TODAY = new Date().toISOString().slice(0, 10);

afterAll(function()
{
    flushTestLogs();
});

describe('CC payment entry with fixed amount and no linked CC', function()
{
    test('determineCcPaymentAmount returns entry amount when linked_cc_account_id is null', function()
    {
        const test_name = 'determineCcPaymentAmount returns entry amount when linked_cc_account_id is null';

        const mock_entry = {};
        mock_entry['id'] = 1;
        mock_entry['amount'] = 500.00;
        mock_entry['linked_cc_account_id'] = null;

        const cc_result = projection_engine.determineCcPaymentAmount(mock_entry, null, TODAY);

        const correct_amount = cc_result['amount'] == 500.00;

        if (correct_amount) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'amount=' + cc_result['amount'] + ' expected=500'); }

        expect(cc_result['amount']).toBe(500.00);
    });

    test('amount_type is Actual when no linked CC', function()
    {
        const test_name = 'amount_type is Actual when no linked CC';

        const mock_entry = {};
        mock_entry['id'] = 1;
        mock_entry['amount'] = 500.00;
        mock_entry['linked_cc_account_id'] = null;

        const cc_result = projection_engine.determineCcPaymentAmount(mock_entry, null, TODAY);

        const is_actual = cc_result['amount_type'] == 'Actual';

        if (is_actual) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'amount_type=' + cc_result['amount_type']); }

        expect(cc_result['amount_type']).toBe('Actual');
    });

    test('determineCcPaymentAmount returns entry amount when linked_cc_account_id is undefined', function()
    {
        const test_name = 'determineCcPaymentAmount returns entry amount when linked_cc_account_id is undefined';

        const mock_entry = {};
        mock_entry['id'] = 2;
        mock_entry['amount'] = 750.00;

        const cc_result = projection_engine.determineCcPaymentAmount(mock_entry, null, TODAY);

        const correct_amount = cc_result['amount'] == 750.00;

        if (correct_amount) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'amount=' + cc_result['amount'] + ' expected=750'); }

        expect(cc_result['amount']).toBe(750.00);
    });

    test('determineCcPaymentAmount returns entry amount when linked_cc_account_id is 0', function()
    {
        const test_name = 'determineCcPaymentAmount returns entry amount when linked_cc_account_id is 0';

        const mock_entry = {};
        mock_entry['id'] = 3;
        mock_entry['amount'] = 250.00;
        mock_entry['linked_cc_account_id'] = 0;

        const cc_result = projection_engine.determineCcPaymentAmount(mock_entry, null, TODAY);

        const correct_amount = cc_result['amount'] == 250.00;

        if (correct_amount) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'amount=' + cc_result['amount'] + ' expected=250'); }

        expect(cc_result['amount']).toBe(250.00);
    });
});
