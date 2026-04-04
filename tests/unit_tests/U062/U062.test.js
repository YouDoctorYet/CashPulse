const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U062';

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

describe('Monthly expense expands to correct dates over 90 days', function()
{
    test('generateDetectedPatternEvents produces monthly events', function()
    {
        const test_name = 'generateDetectedPatternEvents produces monthly events';

        const today = new Date().toISOString().slice(0, 10);
        const target = getFutureDate(90);

        const test_pattern = {};
        test_pattern['pattern_type'] = 'recurring_expense';
        test_pattern['account_id'] = 1;
        test_pattern['description'] = 'Netflix';
        test_pattern['typical_amount'] = 15.99;
        test_pattern['frequency_days'] = 30;
        test_pattern['next_projected_date'] = getFutureDate(5);
        test_pattern['last_occurrence_date'] = getFutureDate(-25);

        const events = projection_engine.generateDetectedPatternEvents(test_pattern, today, target);

        const expected_min = 2;
        const has_enough = events.length >= expected_min;

        if (has_enough) { pass_count++; writeTestLog('PASS', test_name, 'events=' + events.length); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'events=' + events.length + ' expected >=' + expected_min); }
        expect(has_enough).toBe(true);
    });

    test('monthly events are expense type', function()
    {
        const test_name = 'monthly events are expense type';

        const today = new Date().toISOString().slice(0, 10);
        const target = getFutureDate(90);

        const test_pattern = {};
        test_pattern['pattern_type'] = 'recurring_expense';
        test_pattern['account_id'] = 1;
        test_pattern['description'] = 'Netflix';
        test_pattern['typical_amount'] = 15.99;
        test_pattern['frequency_days'] = 30;
        test_pattern['next_projected_date'] = getFutureDate(5);
        test_pattern['last_occurrence_date'] = getFutureDate(-25);

        const events = projection_engine.generateDetectedPatternEvents(test_pattern, today, target);

        let all_expense = true;
        for (const evt of events)
        {
            if (evt['entry_type'] != 'expense') all_expense = false;
        }

        if (all_expense) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name); }
        expect(all_expense).toBe(true);
    });

    test('monthly events are approximately 30 days apart', function()
    {
        const test_name = 'monthly events are approximately 30 days apart';

        const today = new Date().toISOString().slice(0, 10);
        const target = getFutureDate(120);

        const test_pattern = {};
        test_pattern['pattern_type'] = 'recurring_expense';
        test_pattern['account_id'] = 1;
        test_pattern['description'] = 'Rent';
        test_pattern['typical_amount'] = 1500;
        test_pattern['frequency_days'] = 30;
        test_pattern['next_projected_date'] = getFutureDate(5);
        test_pattern['last_occurrence_date'] = getFutureDate(-25);

        const events = projection_engine.generateDetectedPatternEvents(test_pattern, today, target);

        let all_monthly = true;
        for (let i = 0; i < events.length - 1; i++)
        {
            const d1 = new Date(events[i]['date'] + 'T12:00:00Z');
            const d2 = new Date(events[i + 1]['date'] + 'T12:00:00Z');
            const diff = Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
            if (diff < 27 || diff > 32) all_monthly = false;
        }

        if (all_monthly) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name); }
        expect(all_monthly).toBe(true);
    });
});
