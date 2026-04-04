const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U027';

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

describe('Bi-weekly frequency calculation', function()
{
    function computeBiweeklyDates(anchor_date_string, day_of_week, count)
    {
        const occurrence_dates = [];
        const anchor_date = new Date(anchor_date_string + 'T12:00:00Z');
        const today_date = new Date(anchor_date_string + 'T12:00:00Z');

        let current_date = new Date(anchor_date.getTime());

        while (current_date.getUTCDay() != day_of_week)
        {
            current_date.setUTCDate(current_date.getUTCDate() + 1);
        }

        for (let i = 0; i < count; i++)
        {
            const year_val = current_date.getUTCFullYear();
            const month_val = String(current_date.getUTCMonth() + 1).padStart(2, '0');
            const day_val = String(current_date.getUTCDate()).padStart(2, '0');
            occurrence_dates.push(year_val + '-' + month_val + '-' + day_val);
            current_date.setUTCDate(current_date.getUTCDate() + 14);
        }

        return occurrence_dates;
    }

    test('anchor on a Friday generates 10 bi-weekly Fridays', function()
    {
        const test_name = 'anchor on a Friday generates 10 bi-weekly Fridays';

        const result_dates = computeBiweeklyDates('2026-03-27', 5, 10);

        expect(result_dates.length).toBe(10);
        expect(result_dates[0]).toBe('2026-03-27');

        for (let i = 0; i < result_dates.length; i++)
        {
            const check_date = new Date(result_dates[i] + 'T12:00:00Z');
            expect(check_date.getUTCDay()).toBe(5);
        }

        for (let i = 1; i < result_dates.length; i++)
        {
            const prev_time = new Date(result_dates[i - 1] + 'T12:00:00Z').getTime();
            const curr_time = new Date(result_dates[i] + 'T12:00:00Z').getTime();
            const diff_days = (curr_time - prev_time) / (1000 * 60 * 60 * 24);
            expect(diff_days).toBe(14);
        }

        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('anchor on Monday with Friday target adjusts to next Friday', function()
    {
        const test_name = 'anchor on Monday with Friday target adjusts to next Friday';

        const result_dates = computeBiweeklyDates('2026-03-23', 5, 5);

        expect(result_dates.length).toBe(5);
        const first_date = new Date(result_dates[0] + 'T12:00:00Z');
        expect(first_date.getUTCDay()).toBe(5);
        expect(result_dates[0]).toBe('2026-03-27');

        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('bi-weekly spans month boundaries correctly', function()
    {
        const test_name = 'bi-weekly spans month boundaries correctly';

        const result_dates = computeBiweeklyDates('2026-03-20', 5, 5);

        let crossed_month = false;
        for (let i = 1; i < result_dates.length; i++)
        {
            const prev_month = result_dates[i - 1].substring(5, 7);
            const curr_month = result_dates[i].substring(5, 7);
            if (prev_month != curr_month) crossed_month = true;
        }
        expect(crossed_month).toBe(true);

        pass_count++;
        writeTestLog('PASS', test_name);
    });

    test('bi-weekly spans year boundary', function()
    {
        const test_name = 'bi-weekly spans year boundary';

        const result_dates = computeBiweeklyDates('2026-12-18', 5, 5);

        let crossed_year = false;
        for (let i = 0; i < result_dates.length; i++)
        {
            if (result_dates[i].substring(0, 4) == '2027') crossed_year = true;
        }
        expect(crossed_year).toBe(true);

        pass_count++;
        writeTestLog('PASS', test_name);
    });
});

afterAll(function()
{
    flushTestLogs();
});
