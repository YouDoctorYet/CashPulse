const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'FS002';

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
const SHORT_LOCK_TIMEOUT_MS = 3000;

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
        writeTestLog('SKIP', 'FS002 suite skipped - missing FIREBASE_TEST_EMAIL, FIREBASE_TEST_PASSWORD, or playwright not installed');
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

    await main_window.fill('input[type="email"]', test_email);
    await main_window.fill('input[type="password"]', test_password);
    await main_window.click('button[type="submit"]');

    await main_window.waitForSelector('.app-layout', { timeout: 15000 });
}, 45000);

afterAll(async function()
{
    if (electron_app)
    {
        await electron_app.close();
    }
    flushTestLogs();
});

describe('Auto-lock flow - FS002', function()
{
    test('app is logged in and shows main layout before lock test', async function()
    {
        if (!environment_ready) { skip_count++; writeTestLog('SKIP', 'app is logged in and shows main layout before lock test', 'environment not ready'); return; }

        const app_layout = await main_window.$('.app-layout');
        const is_authenticated = app_layout !== null;

        if (is_authenticated) { pass_count++; writeTestLog('PASS', 'app is logged in and shows main layout before lock test'); }
        else { fail_count++; writeTestLog('FAIL', 'app is logged in and shows main layout before lock test'); }
        expect(is_authenticated).toBe(true);
    });

    test('lock screen appears after inactivity timeout fires via IPC', async function()
    {
        if (!environment_ready) { skip_count++; writeTestLog('SKIP', 'lock screen appears after inactivity timeout fires via IPC', 'environment not ready'); return; }

        await main_window.evaluate(async function()
        {
            if (window.api && window.api.lockApp)
            {
                await window.api.lockApp();
            }
        });

        await new Promise(function(resolve) { setTimeout(resolve, 500); });

        const lock_screen = await main_window.$('.lock-screen');
        const is_locked = lock_screen !== null;

        if (is_locked) { pass_count++; writeTestLog('PASS', 'lock screen appears after inactivity timeout fires via IPC'); }
        else { fail_count++; writeTestLog('FAIL', 'lock screen appears after inactivity timeout fires via IPC', 'lock screen not found'); }
        expect(is_locked).toBe(true);
    });

    test('lock screen shows password field for re-authentication', async function()
    {
        if (!environment_ready) { skip_count++; writeTestLog('SKIP', 'lock screen shows password field for re-authentication', 'environment not ready'); return; }

        const password_field = await main_window.$('.lock-screen input[type="password"]');
        const has_password_field = password_field !== null;

        if (has_password_field) { pass_count++; writeTestLog('PASS', 'lock screen shows password field for re-authentication'); }
        else { fail_count++; writeTestLog('FAIL', 'lock screen shows password field for re-authentication'); }
        expect(has_password_field).toBe(true);
    });

    test('app unlocks after re-authentication and shows main layout', async function()
    {
        if (!environment_ready) { skip_count++; writeTestLog('SKIP', 'app unlocks after re-authentication and shows main layout', 'environment not ready'); return; }

        const test_password = process.env['FIREBASE_TEST_PASSWORD'];

        const password_field = await main_window.$('.lock-screen input[type="password"]');
        if (password_field)
        {
            await password_field.fill(test_password);
        }

        const unlock_button = await main_window.$('.lock-screen button[type="submit"]');
        if (unlock_button)
        {
            await unlock_button.click();
        }

        await main_window.waitForSelector('.app-layout', { timeout: 10000 });

        const app_layout = await main_window.$('.app-layout');
        const lock_screen_gone = await main_window.$('.lock-screen');

        const is_unlocked = app_layout !== null && lock_screen_gone === null;

        if (is_unlocked) { pass_count++; writeTestLog('PASS', 'app unlocks after re-authentication and shows main layout'); }
        else { fail_count++; writeTestLog('FAIL', 'app unlocks after re-authentication and shows main layout'); }
        expect(is_unlocked).toBe(true);
    });

    test('navigation is functional after unlocking', async function()
    {
        if (!environment_ready) { skip_count++; writeTestLog('SKIP', 'navigation is functional after unlocking', 'environment not ready'); return; }

        await main_window.click('a[href="#/accounts"]');
        await main_window.waitForSelector('.accounts-toolbar', { timeout: 5000 });

        const accounts_toolbar = await main_window.$('.accounts-toolbar');
        const nav_works = accounts_toolbar !== null;

        if (nav_works) { pass_count++; writeTestLog('PASS', 'navigation is functional after unlocking'); }
        else { fail_count++; writeTestLog('FAIL', 'navigation is functional after unlocking'); }
        expect(nav_works).toBe(true);
    });
});
