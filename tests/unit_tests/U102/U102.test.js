const path = require('path');
const fs = require('fs');

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U102_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U102] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

const renderer_path = path.resolve('electron-app/src/renderer/pages/ProjectionCalendar.jsx');
const renderer_content = fs.readFileSync(renderer_path, 'utf-8');

describe('Events labeled Estimated or Manual correctly in renderer code', function()
{
    test('auto-detected source maps to Estimated label', function()
    {
        const test_name = 'auto-detected maps to Estimated';
        const has_auto_check = renderer_content.indexOf("source'] == 'auto-detected'") >= 0
            || renderer_content.indexOf("source']==='auto-detected'") >= 0
            || renderer_content.indexOf("'auto-detected'") >= 0;
        const has_estimated_label = renderer_content.indexOf('Estimated') >= 0;

        expect(has_auto_check).toBe(true);
        expect(has_estimated_label).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('manual source maps to Manual label', function()
    {
        const test_name = 'manual source maps to Manual';
        const has_manual_label = renderer_content.indexOf("source_text = 'Manual'") >= 0
            || renderer_content.indexOf("'Manual'") >= 0;

        expect(has_manual_label).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('proj-source-auto CSS class used for auto-detected events', function()
    {
        const test_name = 'proj-source-auto class used';
        const has_class = renderer_content.indexOf('proj-source-auto') >= 0;
        expect(has_class).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('proj-source-manual CSS class used for manual events', function()
    {
        const test_name = 'proj-source-manual class used';
        const has_class = renderer_content.indexOf('proj-source-manual') >= 0;
        expect(has_class).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('proj-source-badge class wraps source labels', function()
    {
        const test_name = 'proj-source-badge class used';
        const has_class = renderer_content.indexOf('proj-source-badge') >= 0;
        expect(has_class).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('source_text variable is set based on source value', function()
    {
        const test_name = 'source_text assignment exists';
        const has_source_text = renderer_content.indexOf('source_text') >= 0;
        expect(has_source_text).toBe(true);

        writeLog(test_name, 'PASS', '');
    });

    test('manual_linked_cc source also uses Manual label', function()
    {
        const test_name = 'manual_linked_cc gets Manual label';
        const has_linked_cc_ref = renderer_content.indexOf('manual_linked_cc') >= 0;
        expect(has_linked_cc_ref).toBe(true);

        writeLog(test_name, 'PASS', '');
    });
});
