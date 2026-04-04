const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U076_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U076] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

describe('Pattern detection only queries checking accounts, not credit cards', function()
{
    test('detectRecurringExpenses SQL filters to checking/depository only', function()
    {
        const test_name = 'detectRecurringExpenses SQL filters to checking/depository only';
        const source = fs.readFileSync(path.resolve('electron-app/src/main/modules/recurring_detector/recurring_detector.js'), 'utf8');

        const expense_fn_start = source.indexOf('function detectRecurringExpenses');
        const expense_fn_end = source.indexOf('function detect', expense_fn_start + 10);
        const expense_fn_body = source.substring(expense_fn_start, expense_fn_end);

        expect(expense_fn_body).toContain("account_type IN ('checking', 'depository')");
        expect(expense_fn_body).not.toContain("'credit'");
        writeLog(test_name, 'PASS', '');
    });

    test('detectLargeRecurringOutflows SQL filters to checking/depository only', function()
    {
        const test_name = 'detectLargeRecurringOutflows SQL filters to checking/depository only';
        const source = fs.readFileSync(path.resolve('electron-app/src/main/modules/recurring_detector/recurring_detector.js'), 'utf8');

        const outflow_fn_start = source.indexOf('function detectLargeRecurringOutflows');
        const outflow_fn_end = source.indexOf('function ', outflow_fn_start + 10);
        const outflow_fn_body = source.substring(outflow_fn_start, outflow_fn_end);

        expect(outflow_fn_body).toContain("account_type IN ('checking', 'depository')");
        expect(outflow_fn_body).not.toContain("'credit'");
        writeLog(test_name, 'PASS', '');
    });

    test('detectCreditCardPayments SQL filters to checking/depository only', function()
    {
        const test_name = 'detectCreditCardPayments SQL filters to checking/depository only';
        const source = fs.readFileSync(path.resolve('electron-app/src/main/modules/recurring_detector/recurring_detector.js'), 'utf8');

        const cc_fn_start = source.indexOf('function detectCreditCardPayments');
        const cc_fn_end = source.indexOf('function ', cc_fn_start + 10);
        const cc_fn_body = source.substring(cc_fn_start, cc_fn_end);

        expect(cc_fn_body).toContain("account_type IN ('checking', 'depository')");
        expect(cc_fn_body).not.toContain("'credit'");
        writeLog(test_name, 'PASS', '');
    });

    test('detectCategoryBasedRecurring SQL filters to checking/depository only', function()
    {
        const test_name = 'detectCategoryBasedRecurring SQL filters to checking/depository only';
        const source = fs.readFileSync(path.resolve('electron-app/src/main/modules/recurring_detector/recurring_detector.js'), 'utf8');

        const cat_fn_start = source.indexOf('function detectCategoryBasedRecurring');
        const cat_fn_end = source.indexOf('function ', cat_fn_start + 10);
        const cat_fn_body = source.substring(cat_fn_start, cat_fn_end);

        expect(cat_fn_body).toContain("account_type IN ('checking', 'depository')");
        expect(cat_fn_body).not.toContain("'credit'");
        writeLog(test_name, 'PASS', '');
    });

    test('projection engine past-date query filters to checking/depository only', function()
    {
        const test_name = 'projection engine past-date query filters to checking/depository only';
        const source = fs.readFileSync(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'), 'utf8');

        const past_section_start = source.indexOf("target_date_string <= today_string");
        const past_section_end = source.indexOf("account_balance_map", past_section_start);
        const past_section = source.substring(past_section_start, past_section_end);

        expect(past_section).not.toContain("'credit'");
        writeLog(test_name, 'PASS', '');
    });
});
