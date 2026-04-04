const path = require('path');
const fs = require('fs');

const LOG_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'SS010';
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

describe('Phase 15 renderer component implementation', function()
{
    afterAll(function()
    {
        const date_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const log_file = path.join(LOG_DIR, 'test_' + TEST_ID + '_' + date_str + '.log');
        const summary_line = '[' + new Date().toISOString() + '] [TEST] [' + TEST_ID + '] [SUMMARY] ' + pass_count + ' passed, ' + fail_count + ' failed, 0 skipped\n';
        fs.appendFileSync(log_file, summary_line);
    });

    test('DashboardPage has AnimatedBalance component with requestAnimationFrame', function()
    {
        const page_content = readRendererFile('pages/DashboardPage.jsx');

        const has_animated_balance = page_content.includes('function AnimatedBalance');
        const has_raf = page_content.includes('requestAnimationFrame');
        const has_cancel = page_content.includes('cancelAnimationFrame');

        expect(has_animated_balance).toBe(true);
        expect(has_raf).toBe(true);
        expect(has_cancel).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'DashboardPage has AnimatedBalance component with requestAnimationFrame');
    });

    test('DashboardPage uses data-accent attribute for summary card color coding', function()
    {
        const page_content = readRendererFile('pages/DashboardPage.jsx');

        const has_data_accent_green = page_content.includes('data-accent="green"');
        const has_data_accent_red = page_content.includes('data-accent="red"');
        const has_dynamic_accent = page_content.includes('data-accent={net_accent}');

        expect(has_data_accent_green).toBe(true);
        expect(has_data_accent_red).toBe(true);
        expect(has_dynamic_accent).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'DashboardPage uses data-accent attribute for summary card color coding');
    });

    test('DashboardPage has section navigation links', function()
    {
        const page_content = readRendererFile('pages/DashboardPage.jsx');

        const has_view_projections = page_content.includes('View projections') || page_content.includes('projection');
        const has_view_all = page_content.includes('View all') || page_content.includes('spending');

        expect(has_view_projections).toBe(true);
        expect(has_view_all).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'DashboardPage has section navigation links');
    });

    test('App.jsx imports DashboardPage and has /dashboard route', function()
    {
        const app_content = readRendererFile('App.jsx');

        const has_import = app_content.includes("import DashboardPage from");
        const has_route = app_content.includes('path="/dashboard"');
        const has_redirect = app_content.includes('to="/dashboard"');

        expect(has_import).toBe(true);
        expect(has_route).toBe(true);
        expect(has_redirect).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'App.jsx imports DashboardPage and has /dashboard route');
    });

    test('App.jsx has toast notification system', function()
    {
        const app_content = readRendererFile('App.jsx');

        const has_toast_list = app_content.includes('toastList');
        const has_toast_event = app_content.includes('show-toast');
        const has_toast_container = app_content.includes('toast-container');
        const has_toast_class = app_content.includes('toast-');

        expect(has_toast_list).toBe(true);
        expect(has_toast_event).toBe(true);
        expect(has_toast_container).toBe(true);
        expect(has_toast_class).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'App.jsx has toast notification system');
    });

    test('App.jsx sync-status-bar uses conditional active and error classes', function()
    {
        const app_content = readRendererFile('App.jsx');

        const has_sync_active = app_content.includes('sync-active');
        const has_sync_error = app_content.includes('sync-error');

        expect(has_sync_active).toBe(true);
        expect(has_sync_error).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'App.jsx sync-status-bar uses conditional active and error classes');
    });

    test('ProjectionCalendar uses proj-source-badge for ledger source labels', function()
    {
        const page_content = readRendererFile('pages/ProjectionCalendar.jsx');

        const has_source_badge = page_content.includes('proj-source-badge');
        const has_auto_class = page_content.includes('proj-source-auto');
        const has_manual_class = page_content.includes('proj-source-manual');
        const has_auto_check = page_content.includes('auto-detected');

        expect(has_source_badge).toBe(true);
        expect(has_auto_class).toBe(true);
        expect(has_manual_class).toBe(true);
        expect(has_auto_check).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'ProjectionCalendar uses proj-source-badge for ledger source labels');
    });

    test('ProjectionCalendar uses warning CSS classes on calendar cells', function()
    {
        const page_content = readRendererFile('pages/ProjectionCalendar.jsx');

        const has_warning_red = page_content.includes('proj-cal-warning-red');
        const has_warning_yellow = page_content.includes('proj-cal-warning-yellow');
        const has_green_dot = page_content.includes('proj-cal-dot-green');

        expect(has_warning_red).toBe(true);
        expect(has_warning_yellow).toBe(true);
        expect(has_green_dot).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'ProjectionCalendar uses warning CSS classes on calendar cells');
    });

    test('AccountsPage has account-type-indicator element with data-type', function()
    {
        const page_content = readRendererFile('pages/AccountsPage.jsx');

        const has_type_indicator = page_content.includes('account-type-indicator');
        const has_data_type = page_content.includes('data-type={acct_type}') || page_content.includes('data-type=');

        expect(has_type_indicator).toBe(true);
        expect(has_data_type).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'AccountsPage has account-type-indicator element with data-type');
    });

    test('SettingsPage dispatches show-toast event for save confirmations', function()
    {
        const page_content = readRendererFile('pages/SettingsPage.jsx');

        const has_toast_dispatch = page_content.includes('show-toast');
        const has_custom_event = page_content.includes('CustomEvent');

        expect(has_toast_dispatch).toBe(true);
        expect(has_custom_event).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'SettingsPage dispatches show-toast event for save confirmations');
    });

    test('NavigationSidebar has BrandIcon component and five nav items', function()
    {
        const nav_content = readRendererFile('components/NavigationSidebar.jsx');

        const has_brand_icon = nav_content.includes('function BrandIcon');
        const has_dashboard_nav = nav_content.includes('/dashboard');
        const has_spending_nav = nav_content.includes('/spending');
        const has_projection_nav = nav_content.includes('/projection');
        const has_accounts_nav = nav_content.includes('/accounts');
        const has_settings_nav = nav_content.includes('/settings');

        expect(has_brand_icon).toBe(true);
        expect(has_dashboard_nav).toBe(true);
        expect(has_spending_nav).toBe(true);
        expect(has_projection_nav).toBe(true);
        expect(has_accounts_nav).toBe(true);
        expect(has_settings_nav).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'NavigationSidebar has BrandIcon component and five nav items');
    });

    test('SpendingDashboard uses new chart color palette', function()
    {
        const page_content = readRendererFile('pages/SpendingDashboard.jsx');

        const has_indigo = page_content.includes('#6366f1');
        const has_green = page_content.includes('#22c55e');
        const has_amber = page_content.includes('#f59e0b');
        const has_new_tooltip_bg = page_content.includes('#1a1b23');

        expect(has_indigo).toBe(true);
        expect(has_green).toBe(true);
        expect(has_amber).toBe(true);
        expect(has_new_tooltip_bg).toBe(true);
        pass_count++;
        writeTestLog('PASS', 'SpendingDashboard uses new chart color palette');
    });
});
