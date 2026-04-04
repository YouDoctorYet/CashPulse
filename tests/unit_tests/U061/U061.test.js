const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U061';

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

afterAll(function()
{
    flushTestLogs();
});

function getFutureDate(days_ahead)
{
    const d = new Date();
    d.setDate(d.getDate() + days_ahead);
    return d.toISOString().slice(0, 10);
}

describe('Bi-weekly income expands to correct dates over 60 days', function()
{
    test('generateDetectedPatternEvents produces bi-weekly events', function()
    {
        const test_name = 'generateDetectedPatternEvents produces bi-weekly events';

        const today = new Date().toISOString().slice(0, 10);
        const target = getFutureDate(60);

        const test_pattern = {};
        test_pattern['pattern_type'] = 'paycheck';
        test_pattern['account_id'] = 1;
        test_pattern['description'] = 'Test Paycheck';
        test_pattern['typical_amount'] = 2200;
        test_pattern['frequency_days'] = 14;
        test_pattern['next_projected_date'] = getFutureDate(3);
        test_pattern['last_occurrence_date'] = getFutureDate(-11);

        const events = projection_engine.generateDetectedPatternEvents(test_pattern, today, target);

        const expected_min = 3;
        const has_enough = events.length >= expected_min;

        if (has_enough) { pass_count++; writeTestLog('PASS', test_name, 'events=' + events.length); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'events=' + events.length + ' expected >=' + expected_min); }
        expect(has_enough).toBe(true);
    });

    test('bi-weekly events are 14 days apart', function()
    {
        const test_name = 'bi-weekly events are 14 days apart';

        const today = new Date().toISOString().slice(0, 10);
        const target = getFutureDate(60);

        const test_pattern = {};
        test_pattern['pattern_type'] = 'paycheck';
        test_pattern['account_id'] = 1;
        test_pattern['description'] = 'Test Paycheck';
        test_pattern['typical_amount'] = 2200;
        test_pattern['frequency_days'] = 14;
        test_pattern['next_projected_date'] = getFutureDate(3);
        test_pattern['last_occurrence_date'] = getFutureDate(-11);

        const events = projection_engine.generateDetectedPatternEvents(test_pattern, today, target);

        let all_14_apart = true;
        for (let i = 0; i < events.length - 1; i++)
        {
            const d1 = new Date(events[i]['date'] + 'T12:00:00Z');
            const d2 = new Date(events[i + 1]['date'] + 'T12:00:00Z');
            const diff = Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
            if (diff != 14) all_14_apart = false;
        }

        if (all_14_apart) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name); }
        expect(all_14_apart).toBe(true);
    });

    test('all events are income type', function()
    {
        const test_name = 'all events are income type';

        const today = new Date().toISOString().slice(0, 10);
        const target = getFutureDate(60);

        const test_pattern = {};
        test_pattern['pattern_type'] = 'paycheck';
        test_pattern['account_id'] = 1;
        test_pattern['description'] = 'Test Paycheck';
        test_pattern['typical_amount'] = 2200;
        test_pattern['frequency_days'] = 14;
        test_pattern['next_projected_date'] = getFutureDate(3);
        test_pattern['last_occurrence_date'] = getFutureDate(-11);

        const events = projection_engine.generateDetectedPatternEvents(test_pattern, today, target);

        let all_income = true;
        for (const evt of events)
        {
            if (evt['entry_type'] != 'income') all_income = false;
        }

        if (all_income) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name); }
        expect(all_income).toBe(true);
    });
});
