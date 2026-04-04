const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U099_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U099] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const renderer_path = path.resolve('electron-app/src/renderer/pages/ProjectionCalendar.jsx');
const renderer_content = fs.readFileSync(renderer_path, 'utf-8');

describe('Renderer has Other collapse/expand functionality and collapsible UI elements', function()
{
    test('otherExpandedMap state variable exists', function()
    {
        const test_name = 'otherExpandedMap state exists';
        const has_state = renderer_content.indexOf('otherExpandedMap') >= 0;
        expect(has_state).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('setOtherExpandedMap setter exists', function()
    {
        const test_name = 'setOtherExpandedMap exists';
        const has_setter = renderer_content.indexOf('setOtherExpandedMap') >= 0;
        expect(has_setter).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('proj-other-row CSS class is used', function()
    {
        const test_name = 'proj-other-row class used';
        const has_class = renderer_content.indexOf('proj-other-row') >= 0;
        expect(has_class).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('proj-other-toggle CSS class is used for expand/collapse indicator', function()
    {
        const test_name = 'proj-other-toggle class used';
        const has_class = renderer_content.indexOf('proj-other-toggle') >= 0;
        expect(has_class).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('proj-other-detail-row CSS class is used for expanded detail rows', function()
    {
        const test_name = 'proj-other-detail-row class used';
        const has_class = renderer_content.indexOf('proj-other-detail-row') >= 0;
        expect(has_class).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('handleToggleOtherExpanded function is defined', function()
    {
        const test_name = 'handleToggleOtherExpanded function defined';
        const has_function = renderer_content.indexOf('handleToggleOtherExpanded') >= 0;
        expect(has_function).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('otherExpandedMap is used for conditional rendering', function()
    {
        const test_name = 'otherExpandedMap used in conditional';
        const has_check = renderer_content.indexOf('otherExpandedMap[') >= 0;
        expect(has_check).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('expand/collapse toggle shows triangle indicators', function()
    {
        const test_name = 'triangle indicators for expand/collapse';
        const has_down_triangle = renderer_content.indexOf('25BC') >= 0;
        const has_right_triangle = renderer_content.indexOf('25B6') >= 0;
        expect(has_down_triangle).toBe(true);
        expect(has_right_triangle).toBe(true);

        writeLog(test_name, 'PASS', '');
    });
});
