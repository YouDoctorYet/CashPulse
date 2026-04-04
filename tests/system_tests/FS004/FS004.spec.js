const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'FS004';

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

const environment_ready = checkEnvironmentReady();

let electron_app = null;
let main_window = null;

beforeAll(async function()
{
    if (!environment_ready)
    {
        skip_count++;
        writeTestLog('SKIP', 'FS004 suite skipped - missing env vars or playwright not installed');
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

describe('Dashboard accuracy - FS004', function()
{
    test('dashboard is the default landing page after login', async function()
    {
        if (!environment_ready) { skip_count++; writeTestLog('SKIP', 'dashboard is default landing page'); return; }

        const summary_row = await main_window.$('.dash-summary-row');
        const has_summary = summary_row != null;

        if (has_summary) { pass_count++; writeTestLog('PASS', 'dashboard is the default landing page after login'); }
        else { fail_count++; writeTestLog('FAIL', 'dashboard is the default landing page', 'no .dash-summary-row found'); }
        expect(has_summary).toBe(true);
    });

    test('summary cards display numeric values', async function()
    {
        if (!environment_ready) { skip_count++; writeTestLog('SKIP', 'summary cards display numeric values'); return; }

        await main_window.waitForTimeout(2000);

        const card_elements = await main_window.$$('.dash-summary-card');
        const has_cards = card_elements.length >= 3;

        let all_have_values = true;
        if (has_cards)
        {
            for (let i = 0; i < 3; i++)
            {
                const card_text = await card_elements[i].textContent();
                const has_dollar = card_text && card_text.includes('$');
                if (!has_dollar) { all_have_values = false; }
            }
        }

        const test_passed = has_cards && all_have_values;
        if (test_passed) { pass_count++; writeTestLog('PASS', 'summary cards display numeric values'); }
        else { fail_count++; writeTestLog('FAIL', 'summary cards display numeric values', 'cards: ' + card_elements.length + ', all values: ' + all_have_values); }
        expect(test_passed).toBe(true);
    });

    test('net position equals checking minus credit debt', async function()
    {
        if (!environment_ready) { skip_count++; writeTestLog('SKIP', 'net position equals checking minus credit debt'); return; }

        const card_elements = await main_window.$$('.dash-summary-card .dash-summary-value');
        if (card_elements.length < 3)
        {
            skip_count++;
            writeTestLog('SKIP', 'net position check - fewer than 3 summary values');
            return;
        }

        const checking_text = await card_elements[0].textContent();
        const credit_text = await card_elements[1].textContent();
        const net_text = await card_elements[2].textContent();

        function parseDollarAmount(text_val)
        {
            if (!text_val) return NaN;
            const cleaned = text_val.replace(/[$,]/g, '').replace(/[()]/g, '').trim();
            const is_negative = text_val.includes('-') || text_val.includes('(');
            const num_val = parseFloat(cleaned);
            return is_negative ? -num_val : num_val;
        }

        const checking_val = parseDollarAmount(checking_text);
        const credit_val = parseDollarAmount(credit_text);
        const net_val = parseDollarAmount(net_text);

        const expected_net = Math.round((checking_val - credit_val) * 100);
        const actual_net = Math.round(net_val * 100);
        const net_matches = expected_net == actual_net;

        if (net_matches) { pass_count++; writeTestLog('PASS', 'net position equals checking minus credit debt'); }
        else { fail_count++; writeTestLog('FAIL', 'net position check', 'checking: ' + checking_val + ', credit: ' + credit_val + ', net: ' + net_val + ', expected: ' + (expected_net / 100)); }
        expect(net_matches).toBe(true);
    });

    test('recent transactions section exists', async function()
    {
        if (!environment_ready) { skip_count++; writeTestLog('SKIP', 'recent transactions section'); return; }

        const recent_section = await main_window.$('.dash-recent-section');
        const has_section = recent_section != null;

        if (has_section) { pass_count++; writeTestLog('PASS', 'recent transactions section exists'); }
        else { fail_count++; writeTestLog('FAIL', 'recent transactions section', 'no .dash-recent-section found'); }
        expect(has_section).toBe(true);
    });

    test('account cards section exists', async function()
    {
        if (!environment_ready) { skip_count++; writeTestLog('SKIP', 'account cards section'); return; }

        const accounts_section = await main_window.$('.dash-accounts-section');
        const has_section = accounts_section != null;

        if (has_section) { pass_count++; writeTestLog('PASS', 'account cards section exists'); }
        else { fail_count++; writeTestLog('FAIL', 'account cards section', 'no .dash-accounts-section found'); }
        expect(has_section).toBe(true);
    });

    test('dashboard navigation item is first in sidebar', async function()
    {
        if (!environment_ready) { skip_count++; writeTestLog('SKIP', 'dashboard nav item first'); return; }

        const nav_items = await main_window.$$('button.sidebar-nav-item');
        if (nav_items.length == 0)
        {
            fail_count++;
            writeTestLog('FAIL', 'dashboard nav item first', 'no nav items found');
            expect(false).toBe(true);
            return;
        }

        const first_label = await nav_items[0].textContent();
        const is_dashboard = first_label && first_label.includes('Dashboard');

        if (is_dashboard) { pass_count++; writeTestLog('PASS', 'dashboard navigation item is first in sidebar'); }
        else { fail_count++; writeTestLog('FAIL', 'dashboard nav item first', 'first label: ' + first_label); }
        expect(is_dashboard).toBe(true);
    });
});
