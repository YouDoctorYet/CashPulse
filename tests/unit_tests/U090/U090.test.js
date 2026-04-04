const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U090_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U090] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const projection_engine = require(path.resolve('electron-app/src/main/subsystems/projection_engine/projection_engine.js'));

describe('Pattern amount uses typical_amount (average of last 3 occurrences)', function()
{
    test('generateDetectedPatternEvents uses typical_amount', function()
    {
        const test_name = 'uses typical_amount';

        const mock_pattern = {};
        mock_pattern['account_id'] = 1;
        mock_pattern['description'] = 'Test Expense';
        mock_pattern['pattern_type'] = 'recurring_expense';
        mock_pattern['typical_amount'] = 1450;
        mock_pattern['frequency_days'] = 30;
        mock_pattern['last_occurrence_date'] = '2026-03-01';
        mock_pattern['next_projected_date'] = '2026-04-01';
        mock_pattern['occurrence_count'] = 5;

        const events = projection_engine.generateDetectedPatternEvents(mock_pattern, '2026-04-01', '2026-06-01');

        expect(events.length).toBeGreaterThan(0);

        for (const evt of events)
        {
            expect(evt['amount']).toBe(1450);
        }

        writeLog(test_name, 'PASS', 'events: ' + events.length + ', amount: ' + events[0]['amount']);
    });

    test('override_amount takes precedence over typical_amount', function()
    {
        const test_name = 'override_amount precedence';

        const mock_pattern = {};
        mock_pattern['account_id'] = 1;
        mock_pattern['description'] = 'Overridden Expense';
        mock_pattern['pattern_type'] = 'recurring_expense';
        mock_pattern['typical_amount'] = 1450;
        mock_pattern['override_amount'] = 1600;
        mock_pattern['frequency_days'] = 30;
        mock_pattern['last_occurrence_date'] = '2026-03-01';
        mock_pattern['next_projected_date'] = '2026-04-01';
        mock_pattern['occurrence_count'] = 5;

        const events = projection_engine.generateDetectedPatternEvents(mock_pattern, '2026-04-01', '2026-06-01');

        expect(events.length).toBeGreaterThan(0);

        for (const evt of events)
        {
            expect(evt['amount']).toBe(1600);
        }

        writeLog(test_name, 'PASS', 'override used: ' + events[0]['amount']);
    });
});
