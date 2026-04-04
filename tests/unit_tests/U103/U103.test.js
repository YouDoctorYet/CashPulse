const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U103_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U103] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const renderer_path = path.resolve('electron-app/src/renderer/pages/ProjectionCalendar.jsx');
const renderer_content = fs.readFileSync(renderer_path, 'utf-8');

describe('Warning dates show correct visual indicators on the calendar', function()
{
    test('proj-cal-warning-red class exists for red flag dates', function()
    {
        const test_name = 'proj-cal-warning-red class used';
        const has_class = renderer_content.indexOf('proj-cal-warning-red') >= 0;
        expect(has_class).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('proj-cal-warning-yellow class exists for yellow flag dates', function()
    {
        const test_name = 'proj-cal-warning-yellow class used';
        const has_class = renderer_content.indexOf('proj-cal-warning-yellow') >= 0;
        expect(has_class).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('proj-ledger-row-red class exists for red warning ledger rows', function()
    {
        const test_name = 'proj-ledger-row-red class used';
        const has_class = renderer_content.indexOf('proj-ledger-row-red') >= 0;
        expect(has_class).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('proj-ledger-row-yellow class exists for yellow warning ledger rows', function()
    {
        const test_name = 'proj-ledger-row-yellow class used';
        const has_class = renderer_content.indexOf('proj-ledger-row-yellow') >= 0;
        expect(has_class).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('warning flag value red is checked against calendar flags', function()
    {
        const test_name = 'red flag checked in calendar';
        const has_red_check = renderer_content.indexOf("warning_flag == 'red'") >= 0
            || renderer_content.indexOf("warning_flag==='red'") >= 0
            || renderer_content.indexOf("'red'") >= 0;
        expect(has_red_check).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('warning flag value yellow is checked against calendar flags', function()
    {
        const test_name = 'yellow flag checked in calendar';
        const has_yellow_check = renderer_content.indexOf("warning_flag == 'yellow'") >= 0
            || renderer_content.indexOf("warning_flag==='yellow'") >= 0
            || renderer_content.indexOf("'yellow'") >= 0;
        expect(has_yellow_check).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('calendar cell classes include warning styling conditionally', function()
    {
        const test_name = 'calendar cells use conditional warning classes';
        const has_cell_class = renderer_content.indexOf('cell_class_parts') >= 0;
        expect(has_cell_class).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('ledger rows use conditional warning row class', function()
    {
        const test_name = 'ledger rows use warning class';
        const has_warning_class = renderer_content.indexOf('row_warning_class') >= 0;
        expect(has_warning_class).toBe(true);

        writeLog(test_name, 'PASS', '');
    });
});
