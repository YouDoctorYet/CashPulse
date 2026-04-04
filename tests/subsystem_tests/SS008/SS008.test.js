const path = require('path');
const fs = require('fs');

const LOG_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'SS008';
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

describe('Color coding consistency', function()
{
    afterAll(function()
    {
        const date_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const log_file = path.join(LOG_DIR, 'test_' + TEST_ID + '_' + date_str + '.log');
        const summary_line = '[' + new Date().toISOString() + '] [TEST] [' + TEST_ID + '] [SUMMARY] ' + pass_count + ' passed, ' + fail_count + ' failed, 0 skipped\n';
        fs.appendFileSync(log_file, summary_line);
    });

    test('global.css defines green, red, yellow color variables', function()
    {
        const css_content = readRendererFile('styles/global.css');

        const has_green = css_content.includes('--color-accent-green');
        const has_red = css_content.includes('--color-accent-red');
        const has_yellow = css_content.includes('--color-accent-yellow');

        expect(has_green).toBe(true);
        expect(has_red).toBe(true);
        expect(has_yellow).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'global.css defines green, red, yellow color variables');
    });

    test('global.css has color-coded amount classes', function()
    {
        const css_content = readRendererFile('styles/global.css');

        const has_positive = css_content.includes('dash-amount-positive');
        const has_negative = css_content.includes('dash-amount-negative');

        expect(has_positive).toBe(true);
        expect(has_negative).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'global.css has color-coded amount classes');
    });

    test('SpendingDashboard uses color-coded amount classes for transactions', function()
    {
        const dashboard_content = readRendererFile('pages/SpendingDashboard.jsx');

        const has_credit_class = dashboard_content.includes('tx-amount-credit');
        const has_debit_class = dashboard_content.includes('tx-amount-debit');

        expect(has_credit_class).toBe(true);
        expect(has_debit_class).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'SpendingDashboard uses color-coded amount classes for transactions');
    });

    test('DashboardPage uses green for income and red for expenses', function()
    {
        const page_content = readRendererFile('pages/DashboardPage.jsx');

        const has_positive_class = page_content.includes('dash-amount-positive');
        const has_negative_class = page_content.includes('dash-amount-negative');
        const has_income_icon = page_content.includes('dash-icon-income');
        const has_expense_icon = page_content.includes('dash-icon-expense');

        expect(has_positive_class).toBe(true);
        expect(has_negative_class).toBe(true);
        expect(has_income_icon).toBe(true);
        expect(has_expense_icon).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'DashboardPage uses green for income and red for expenses');
    });

    test('ProjectionCalendar uses green/red dots for income/expense markers', function()
    {
        const projection_content = readRendererFile('pages/ProjectionCalendar.jsx');

        const has_green_dot = projection_content.includes('proj-cal-dot-green');
        const has_red_dot = projection_content.includes('proj-cal-dot-red');

        expect(has_green_dot).toBe(true);
        expect(has_red_dot).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'ProjectionCalendar uses green/red dots for income/expense markers');
    });

    test('ProjectionCalendar uses red/yellow warning borders', function()
    {
        const projection_content = readRendererFile('pages/ProjectionCalendar.jsx');

        const has_red_warning = projection_content.includes('proj-cal-warning-red');
        const has_yellow_warning = projection_content.includes('proj-cal-warning-yellow');

        expect(has_red_warning).toBe(true);
        expect(has_yellow_warning).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'ProjectionCalendar uses red/yellow warning borders');
    });

    test('global.css has alternating row styling for transaction table', function()
    {
        const css_content = readRendererFile('styles/global.css');

        const has_alt_rows = css_content.includes('tx-row:nth-child(even)');

        expect(has_alt_rows).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'global.css has alternating row styling for transaction table');
    });

    test('global.css has skeleton loading animation', function()
    {
        const css_content = readRendererFile('styles/global.css');

        const has_skeleton = css_content.includes('skeleton-pulse');
        const has_skeleton_card = css_content.includes('dash-skeleton-card');

        expect(has_skeleton).toBe(true);
        expect(has_skeleton_card).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'global.css has skeleton loading animation');
    });

    test('DashboardPage exists and is the default route', function()
    {
        const app_content = readRendererFile('App.jsx');

        const has_dashboard_import = app_content.includes('DashboardPage');
        const has_dashboard_route = app_content.includes('/dashboard');
        const defaults_to_dashboard = app_content.includes('Navigate to="/dashboard"');

        expect(has_dashboard_import).toBe(true);
        expect(has_dashboard_route).toBe(true);
        expect(defaults_to_dashboard).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'DashboardPage exists and is the default route');
    });

    test('NavigationSidebar includes Dashboard as first nav item', function()
    {
        const sidebar_content = readRendererFile('components/NavigationSidebar.jsx');

        const has_dashboard_icon = sidebar_content.includes('DashboardIcon');
        const has_dashboard_path = sidebar_content.includes("'/dashboard'");

        const dashboard_idx = sidebar_content.indexOf("'/dashboard'");
        const spending_idx = sidebar_content.indexOf("'/spending'");

        expect(has_dashboard_icon).toBe(true);
        expect(has_dashboard_path).toBe(true);
        expect(dashboard_idx).toBeLessThan(spending_idx);
        pass_count++;
        writeTestLog('PASS', 'NavigationSidebar includes Dashboard as first nav item');
    });

    test('settings sections use card-based layout', function()
    {
        const css_content = readRendererFile('styles/global.css');

        const settings_section_match = css_content.match(/\.settings-section\s*\{[^}]*background-color/);

        expect(settings_section_match).not.toBeNull();
        pass_count++;
        writeTestLog('PASS', 'settings sections use card-based layout');
    });
});
