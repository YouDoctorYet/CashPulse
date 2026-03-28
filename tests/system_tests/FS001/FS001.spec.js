const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'FS001';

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

let electron_app = null;
let main_window = null;
const environment_ready = checkEnvironmentReady();

beforeAll(async function()
{
    if (!environment_ready)
    {
        skip_count++;
        writeTestLog('SKIP', 'FS001 suite skipped - missing FIREBASE_TEST_EMAIL, FIREBASE_TEST_PASSWORD, or playwright not installed');
        return;
    }

    const { _electron: electron } = require('playwright');

    electron_app = await electron.launch({
        args: [ELECTRON_DIR],
        env: Object.assign({}, process.env, { NODE_ENV: 'development' })
    });

    main_window = await electron_app.firstWindow();
    await main_window.waitForLoadState('domcontentloaded');
}, 30000);

afterAll(async function()
{
    if (electron_app)
    {
        await electron_app.close();
    }
    flushTestLogs();
});

describe('Full user journey - FS001', function()
{
    test('app launches and shows login or main screen', async function()
    {
        if (!environment_ready) { skip_count++; writeTestLog('SKIP', 'app launches and shows login or main screen', 'environment not ready'); return; }

        const title_text = await main_window.title();
        const has_title = title_text.includes('CashPulse') || title_text.length > 0;

        if (has_title) { pass_count++; writeTestLog('PASS', 'app launches and shows login or main screen'); }
        else { fail_count++; writeTestLog('FAIL', 'app launches and shows login or main screen', 'title=' + title_text); }
        expect(has_title).toBe(true);
    });

    test('login page renders with email and password fields', async function()
    {
        if (!environment_ready) { skip_count++; writeTestLog('SKIP', 'login page renders with email and password fields', 'environment not ready'); return; }

        const email_input = await main_window.waitForSelector('input[type="email"]', { timeout: 5000 });
        const password_input = await main_window.waitForSelector('input[type="password"]', { timeout: 5000 });

        const has_email = email_input !== null;
        const has_password = password_input !== null;

        if (has_email && has_password) { pass_count++; writeTestLog('PASS', 'login page renders with email and password fields'); }
        else { fail_count++; writeTestLog('FAIL', 'login page renders with email and password fields'); }
        expect(has_email).toBe(true);
        expect(has_password).toBe(true);
    });

    test('user can sign in with test credentials', async function()
    {
        if (!environment_ready) { skip_count++; writeTestLog('SKIP', 'user can sign in with test credentials', 'environment not ready'); return; }

        const test_email = process.env['FIREBASE_TEST_EMAIL'];
        const test_password = process.env['FIREBASE_TEST_PASSWORD'];

        await main_window.fill('input[type="email"]', test_email);
        await main_window.fill('input[type="password"]', test_password);
        await main_window.click('button[type="submit"]');

        await main_window.waitForSelector('.app-layout', { timeout: 15000 });

        const app_layout = await main_window.$('.app-layout');
        const is_logged_in = app_layout !== null;

        if (is_logged_in) { pass_count++; writeTestLog('PASS', 'user can sign in with test credentials'); }
        else { fail_count++; writeTestLog('FAIL', 'user can sign in with test credentials'); }
        expect(is_logged_in).toBe(true);
    });

    test('navigation sidebar is visible after login', async function()
    {
        if (!environment_ready) { skip_count++; writeTestLog('SKIP', 'navigation sidebar is visible after login', 'environment not ready'); return; }

        const sidebar = await main_window.$('.nav-sidebar');
        const has_sidebar = sidebar !== null;

        if (has_sidebar) { pass_count++; writeTestLog('PASS', 'navigation sidebar is visible after login'); }
        else { fail_count++; writeTestLog('FAIL', 'navigation sidebar is visible after login'); }
        expect(has_sidebar).toBe(true);
    });

    test('spending dashboard loads without crashing', async function()
    {
        if (!environment_ready) { skip_count++; writeTestLog('SKIP', 'spending dashboard loads without crashing', 'environment not ready'); return; }

        await main_window.click('a[href="#/spending"]');
        await main_window.waitForSelector('.spending-dashboard', { timeout: 10000 });

        const dashboard = await main_window.$('.spending-dashboard');
        const has_dashboard = dashboard !== null;

        if (has_dashboard) { pass_count++; writeTestLog('PASS', 'spending dashboard loads without crashing'); }
        else { fail_count++; writeTestLog('FAIL', 'spending dashboard loads without crashing'); }
        expect(has_dashboard).toBe(true);
    });

    test('projection calendar page loads without crashing', async function()
    {
        if (!environment_ready) { skip_count++; writeTestLog('SKIP', 'projection calendar page loads without crashing', 'environment not ready'); return; }

        await main_window.click('a[href="#/projection"]');
        await main_window.waitForSelector('.projection-calendar', { timeout: 10000 });

        const calendar = await main_window.$('.projection-calendar');
        const has_calendar = calendar !== null;

        if (has_calendar) { pass_count++; writeTestLog('PASS', 'projection calendar page loads without crashing'); }
        else { fail_count++; writeTestLog('FAIL', 'projection calendar page loads without crashing'); }
        expect(has_calendar).toBe(true);
    });

    test('accounts page shows link account button', async function()
    {
        if (!environment_ready) { skip_count++; writeTestLog('SKIP', 'accounts page shows link account button', 'environment not ready'); return; }

        await main_window.click('a[href="#/accounts"]');
        await main_window.waitForSelector('.accounts-toolbar', { timeout: 5000 });

        const link_button = await main_window.$('.btn-primary');
        const has_link_button = link_button !== null;

        if (has_link_button) { pass_count++; writeTestLog('PASS', 'accounts page shows link account button'); }
        else { fail_count++; writeTestLog('FAIL', 'accounts page shows link account button'); }
        expect(has_link_button).toBe(true);
    });

    test('settings page loads and shows projection threshold field', async function()
    {
        if (!environment_ready) { skip_count++; writeTestLog('SKIP', 'settings page loads and shows projection threshold field', 'environment not ready'); return; }

        await main_window.click('a[href="#/settings"]');
        await main_window.waitForSelector('.settings-page', { timeout: 5000 });

        const threshold_input = await main_window.$('input[name="projection_threshold"]');
        const has_threshold = threshold_input !== null;

        if (has_threshold) { pass_count++; writeTestLog('PASS', 'settings page loads and shows projection threshold field'); }
        else { fail_count++; writeTestLog('FAIL', 'settings page loads and shows projection threshold field'); }
        expect(has_threshold).toBe(true);
    });
});
