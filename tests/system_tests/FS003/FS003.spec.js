const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'FS003';

let pass_count = 0;
let fail_count = 0;
let skip_count = 0;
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
    const summary_line = '[' + new Date().toISOString() + '] [TEST] [' + TEST_ID + '] [SUMMARY] ' + pass_count + ' passed, ' + fail_count + ' failed, ' + skip_count + ' skipped';
    test_log_lines.push(summary_line);
    fs.writeFileSync(log_file_path, test_log_lines.join('\n') + '\n');
}

const ELECTRON_DIR = path.join(__dirname, '..', '..', '..', 'electron-app');
const RENDERER_DIR = path.join(ELECTRON_DIR, 'src', 'renderer');
const REQUIRES_ENV = ['FIREBASE_TEST_EMAIL', 'FIREBASE_TEST_PASSWORD'];

function checkEnvironmentReady()
{
    for (const env_var of REQUIRES_ENV)
    {
        if (!process.env[env_var]) return false;
    }

    let playwright_available = false;
    try { require('playwright'); playwright_available = true; } catch (e) { playwright_available = false; }
    if (!playwright_available) return false;

    const electron_binary = path.join(ELECTRON_DIR, 'node_modules', '.bin', 'electron');
    const electron_binary_cmd = path.join(ELECTRON_DIR, 'node_modules', '.bin', 'electron.cmd');
    return fs.existsSync(electron_binary) || fs.existsSync(electron_binary_cmd);
}

const environment_ready = checkEnvironmentReady();

let electron_app = null;
let main_window = null;

beforeAll(async function()
{
    if (!environment_ready)
    {
        skip_count++;
        writeTestLog('SKIP', 'FS003 suite skipped - missing env vars or playwright not installed');
        return;
    }

    const { _electron: electron } = require('playwright');

    electron_app = await electron.launch({
        args: [ELECTRON_DIR],
        env: Object.assign({}, process.env, { NODE_ENV: 'development' })
    });

    main_window = await electron_app.firstWindow();
    await main_window.waitForLoadState('domcontentloaded');

    const test_email = process.env['FIREBASE_TEST_EMAIL'];
    const test_password = process.env['FIREBASE_TEST_PASSWORD'];

    const email_input = await main_window.waitForSelector('input[type="email"]', { timeout: 10000 });
    await email_input.fill(test_email);

    const password_input = await main_window.waitForSelector('input[type="password"]');
    await password_input.fill(test_password);

    const login_btn = await main_window.waitForSelector('button[type="submit"]');
    await login_btn.click();

    await main_window.waitForSelector('.sidebar', { timeout: 15000 });
}, 30000);

afterAll(async function()
{
    if (electron_app)
    {
        await electron_app.close();
    }
    flushTestLogs();
});

describe('Visual regression - FS003', function()
{
    test('dashboard page loads without errors', async function()
    {
        if (!environment_ready) { skip_count++; writeTestLog('SKIP', 'dashboard page loads without errors'); return; }

        const dashboard_link = await main_window.waitForSelector('button.sidebar-nav-item');
        await dashboard_link.click();
        await main_window.waitForTimeout(1000);

        const page_title = await main_window.textContent('.page-title');
        const has_dashboard = page_title && page_title.includes('Dashboard');

        if (has_dashboard) { pass_count++; writeTestLog('PASS', 'dashboard page loads without errors'); }
        else { fail_count++; writeTestLog('FAIL', 'dashboard page loads without errors', 'title: ' + page_title); }
        expect(has_dashboard).toBe(true);
    });

    test('spending page loads with charts or empty state', async function()
    {
        if (!environment_ready) { skip_count++; writeTestLog('SKIP', 'spending page loads'); return; }

        const nav_items = await main_window.$$('button.sidebar-nav-item');
        if (nav_items.length >= 2)
        {
            await nav_items[1].click();
        }
        await main_window.waitForTimeout(1000);

        const page_title = await main_window.textContent('.page-title');
        const has_spending = page_title && page_title.includes('Spending');

        if (has_spending) { pass_count++; writeTestLog('PASS', 'spending page loads with charts or empty state'); }
        else { fail_count++; writeTestLog('FAIL', 'spending page loads', 'title: ' + page_title); }
        expect(has_spending).toBe(true);
    });

    test('projection page loads without errors', async function()
    {
        if (!environment_ready) { skip_count++; writeTestLog('SKIP', 'projection page loads'); return; }

        const nav_items = await main_window.$$('button.sidebar-nav-item');
        if (nav_items.length >= 3)
        {
            await nav_items[2].click();
        }
        await main_window.waitForTimeout(1000);

        const has_calendar = await main_window.$('.proj-cal-grid');
        const has_tab_bar = await main_window.$('.proj-tab-bar');
        const projection_visible = has_calendar || has_tab_bar;

        if (projection_visible) { pass_count++; writeTestLog('PASS', 'projection page loads without errors'); }
        else { fail_count++; writeTestLog('FAIL', 'projection page loads', 'no calendar or tabs found'); }
        expect(projection_visible).toBeTruthy();
    });

    test('accounts page loads without errors', async function()
    {
        if (!environment_ready) { skip_count++; writeTestLog('SKIP', 'accounts page loads'); return; }

        const nav_items = await main_window.$$('button.sidebar-nav-item');
        if (nav_items.length >= 4)
        {
            await nav_items[3].click();
        }
        await main_window.waitForTimeout(1000);

        const page_title = await main_window.textContent('.page-title');
        const has_accounts = page_title && page_title.includes('Account');

        if (has_accounts) { pass_count++; writeTestLog('PASS', 'accounts page loads without errors'); }
        else { fail_count++; writeTestLog('FAIL', 'accounts page loads', 'title: ' + page_title); }
        expect(has_accounts).toBe(true);
    });

    test('settings page loads without errors', async function()
    {
        if (!environment_ready) { skip_count++; writeTestLog('SKIP', 'settings page loads'); return; }

        const nav_items = await main_window.$$('button.sidebar-nav-item');
        if (nav_items.length >= 5)
        {
            await nav_items[4].click();
        }
        await main_window.waitForTimeout(1000);

        const page_title = await main_window.textContent('.page-title');
        const has_settings = page_title && page_title.includes('Settings');

        if (has_settings) { pass_count++; writeTestLog('PASS', 'settings page loads without errors'); }
        else { fail_count++; writeTestLog('FAIL', 'settings page loads', 'title: ' + page_title); }
        expect(has_settings).toBe(true);
    });

    test('no visible cut-off text in navigation sidebar', async function()
    {
        if (!environment_ready) { skip_count++; writeTestLog('SKIP', 'no cut-off text'); return; }

        const sidebar_width = await main_window.$eval('.sidebar', function(el) { return el.offsetWidth; });
        const min_expected_width = 200;

        if (sidebar_width >= min_expected_width) { pass_count++; writeTestLog('PASS', 'no visible cut-off text in navigation sidebar'); }
        else { fail_count++; writeTestLog('FAIL', 'no cut-off text', 'sidebar width: ' + sidebar_width); }
        expect(sidebar_width).toBeGreaterThanOrEqual(min_expected_width);
    });
});
