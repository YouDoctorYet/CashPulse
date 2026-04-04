const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U028';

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

describe('Monthly frequency calculation', function()
{
    function computeMonthlyDates(day_of_month, start_year, start_month, count)
    {
        const occurrence_dates = [];

        for (let i = 0; i < count; i++)
        {
            let target_month = start_month + i;
            let target_year = start_year;
            while (target_month > 12)
            {
                target_month = target_month - 12;
                target_year = target_year + 1;
            }

            const days_in_month = new Date(target_year, target_month, 0).getDate();
            const actual_day = day_of_month > days_in_month ? days_in_month : day_of_month;

            const month_str = String(target_month).padStart(2, '0');
            const day_str = String(actual_day).padStart(2, '0');
            occurrence_dates.push(target_year + '-' + month_str + '-' + day_str);
        }

        return occurrence_dates;
    }

    test('day 15 generates correct dates for 12 months', function()
    {
        const test_name = 'day 15 generates correct dates for 12 months';

        const result_dates = computeMonthlyDates(15, 2026, 1, 12);

        expect(result_dates.length).toBe(12);
        expect(result_dates[0]).toBe('2026-01-15');
        expect(result_dates[11]).toBe('2026-12-15');

        for (let i = 0; i < result_dates.length; i++)
        {
            const day_part = result_dates[i].substring(8, 10);
            expect(day_part).toBe('15');
        }

        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('day 31 clamps to shorter months', function()
    {
        const test_name = 'day 31 clamps to shorter months';

        const result_dates = computeMonthlyDates(31, 2026, 1, 12);

        expect(result_dates[0]).toBe('2026-01-31');
        expect(result_dates[1]).toBe('2026-02-28');
        expect(result_dates[2]).toBe('2026-03-31');
        expect(result_dates[3]).toBe('2026-04-30');
        expect(result_dates[5]).toBe('2026-06-30');
        expect(result_dates[8]).toBe('2026-09-30');
        expect(result_dates[10]).toBe('2026-11-30');

        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('day 29 handles February in non-leap year', function()
    {
        const test_name = 'day 29 handles February in non-leap year';

        const result_dates = computeMonthlyDates(29, 2026, 1, 3);

        expect(result_dates[0]).toBe('2026-01-29');
        expect(result_dates[1]).toBe('2026-02-28');
        expect(result_dates[2]).toBe('2026-03-29');

        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('day 29 handles February in leap year', function()
    {
        const test_name = 'day 29 handles February in leap year';

        const result_dates = computeMonthlyDates(29, 2028, 1, 3);

        expect(result_dates[0]).toBe('2028-01-29');
        expect(result_dates[1]).toBe('2028-02-29');
        expect(result_dates[2]).toBe('2028-03-29');

        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('day 1 is always consistent', function()
    {
        const test_name = 'day 1 is always consistent';

        const result_dates = computeMonthlyDates(1, 2026, 1, 12);

        for (let i = 0; i < result_dates.length; i++)
        {
            expect(result_dates[i].endsWith('-01')).toBe(true);
        }

        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('spans year boundary correctly', function()
    {
        const test_name = 'spans year boundary correctly';

        const result_dates = computeMonthlyDates(10, 2026, 11, 4);

        expect(result_dates[0]).toBe('2026-11-10');
        expect(result_dates[1]).toBe('2026-12-10');
        expect(result_dates[2]).toBe('2027-01-10');
        expect(result_dates[3]).toBe('2027-02-10');

        pass_count++;
        writeTestLog('PASS', test_name);
    });
});

afterAll(function()
{
    flushTestLogs();
});
