const path = require('path');
const fs = require('fs');

const LOG_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U073';
const RENDERER_DIR = path.join(__dirname, '..', '..', '..', 'electron-app', 'src', 'renderer');

let pass_count = 0;
let fail_count = 0;

function writeTestLog(status_text, test_name, detail_text)
{
    if (!fs.existsSync(LOG_DIR)) { fs.mkdirSync(LOG_DIR, { recursive: true }); }
    const date_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const log_file = path.join(LOG_DIR, 'test_' + TEST_ID + '_' + date_str + '.log');
    const timestamp = new Date().toISOString();
    let log_line = '[' + timestamp + '] [TEST] [' + TEST_ID + '] [' + status_text + '] ' + test_name;
    if (detail_text) { log_line += ' | ' + detail_text; }
    fs.appendFileSync(log_file, log_line + '\n');
}

function readRendererFile(file_path)
{
    return fs.readFileSync(path.join(RENDERER_DIR, file_path), 'utf8');
}

describe('Phase 15 design system CSS verification', function()
{
    afterAll(function()
    {
        const date_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const log_file = path.join(LOG_DIR, 'test_' + TEST_ID + '_' + date_str + '.log');
        const summary_line = '[' + new Date().toISOString() + '] [TEST] [' + TEST_ID + '] [SUMMARY] ' + pass_count + ' passed, ' + fail_count + ' failed, 0 skipped\n';
        fs.appendFileSync(log_file, summary_line);
    });

    test('global.css has neutral dark background variables (no blue tint)', function()
    {
        const css_content = readRendererFile('styles/global.css');

        const has_bg_base = css_content.includes('--color-bg-base');
        const has_bg_surface = css_content.includes('--color-bg-surface');
        const has_bg_card = css_content.includes('--color-bg-card');
        const has_neutral_base = css_content.includes('#0d0e12') || css_content.includes('0d0e12');

        expect(has_bg_base).toBe(true);
        expect(has_bg_surface).toBe(true);
        expect(has_bg_card).toBe(true);
        expect(has_neutral_base).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'global.css has neutral dark background variables (no blue tint)');
    });

    test('global.css has shadow elevation system', function()
    {
        const css_content = readRendererFile('styles/global.css');

        const has_shadow_1 = css_content.includes('--shadow-1');
        const has_shadow_2 = css_content.includes('--shadow-2');
        const has_shadow_3 = css_content.includes('--shadow-3');

        expect(has_shadow_1).toBe(true);
        expect(has_shadow_2).toBe(true);
        expect(has_shadow_3).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'global.css has shadow elevation system');
    });

    test('global.css has transition speed tokens', function()
    {
        const css_content = readRendererFile('styles/global.css');

        const has_fast = css_content.includes('--transition-fast');
        const has_default = css_content.includes('--transition-default');
        const has_medium = css_content.includes('--transition-medium');

        expect(has_fast).toBe(true);
        expect(has_default).toBe(true);
        expect(has_medium).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'global.css has transition speed tokens');
    });

    test('global.css has toast notification classes', function()
    {
        const css_content = readRendererFile('styles/global.css');

        const has_container = css_content.includes('.toast-container');
        const has_toast = css_content.includes('.toast-success');
        const has_error = css_content.includes('.toast-error');
        const has_info = css_content.includes('.toast-info');

        expect(has_container).toBe(true);
        expect(has_toast).toBe(true);
        expect(has_error).toBe(true);
        expect(has_info).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'global.css has toast notification classes');
    });

    test('global.css has projection source badge classes', function()
    {
        const css_content = readRendererFile('styles/global.css');

        const has_badge = css_content.includes('.proj-source-badge');
        const has_auto = css_content.includes('.proj-source-auto') || css_content.includes('proj-source-auto');
        const has_manual = css_content.includes('.proj-source-manual') || css_content.includes('proj-source-manual');

        expect(has_badge).toBe(true);
        expect(has_auto).toBe(true);
        expect(has_manual).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'global.css has projection source badge classes');
    });

    test('global.css has skeleton shimmer animation', function()
    {
        const css_content = readRendererFile('styles/global.css');

        const has_skeleton = css_content.includes('skeleton') || css_content.includes('dash-skeleton');
        const has_animation = css_content.includes('@keyframes');

        expect(has_skeleton).toBe(true);
        expect(has_animation).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'global.css has skeleton shimmer animation');
    });

    test('global.css has legacy alias variables for backward compatibility', function()
    {
        const css_content = readRendererFile('styles/global.css');

        const has_alias = css_content.includes('--color-bg-primary') && css_content.includes('var(--color-bg-base)');

        expect(has_alias).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'global.css has legacy alias variables for backward compatibility');
    });

    test('global.css has dashboard card accent bar system', function()
    {
        const css_content = readRendererFile('styles/global.css');

        const has_dash_card = css_content.includes('dash-summary-card');
        const has_data_accent = css_content.includes('data-accent');

        expect(has_dash_card).toBe(true);
        expect(has_data_accent).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'global.css has dashboard card accent bar system');
    });

    test('global.css has sync-active and sync-error classes', function()
    {
        const css_content = readRendererFile('styles/global.css');

        const has_active = css_content.includes('.sync-status-bar.sync-active') || css_content.includes('sync-active');
        const has_error = css_content.includes('sync-error');

        expect(has_active).toBe(true);
        expect(has_error).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'global.css has sync-active and sync-error classes');
    });

    test('global.css has calendar warning cell classes', function()
    {
        const css_content = readRendererFile('styles/global.css');

        const has_red_warning = css_content.includes('proj-cal-warning-red');
        const has_yellow_warning = css_content.includes('proj-cal-warning-yellow');
        const has_green_dot = css_content.includes('proj-cal-dot-green');

        expect(has_red_warning).toBe(true);
        expect(has_yellow_warning).toBe(true);
        expect(has_green_dot).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'global.css has calendar warning cell classes');
    });
});
