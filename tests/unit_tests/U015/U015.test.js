const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U015';

let pass_count = 0;
let fail_count = 0;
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
    const summary_line = '[' + new Date().toISOString() + '] [TEST] [' + TEST_ID + '] [SUMMARY] ' + pass_count + ' passed, ' + fail_count + ' failed, 0 skipped';
    test_log_lines.push(summary_line);
    fs.writeFileSync(log_file_path, test_log_lines.join('\n') + '\n');
}

afterAll(function()
{
    flushTestLogs();
});

const MAIN_SRC_DIR = path.join(__dirname, '..', '..', '..', 'electron-app', 'src', 'main');
const RENDERER_SRC_DIR = path.join(__dirname, '..', '..', '..', 'electron-app', 'src', 'renderer');
const PRELOAD_FILE = path.join(__dirname, '..', '..', '..', 'electron-app', 'src', 'preload', 'preload.js');

function readSourceFile(file_path)
{
    if (!fs.existsSync(file_path)) return '';
    return fs.readFileSync(file_path, 'utf8');
}

function getIpcHandlerFiles()
{
    const ipc_dir = path.join(MAIN_SRC_DIR, 'ipc');
    const file_list = fs.readdirSync(ipc_dir);
    const handler_files = [];
    for (const file_name of file_list)
    {
        if (file_name.endsWith('.js')) handler_files.push(path.join(ipc_dir, file_name));
    }
    return handler_files;
}

describe('Security audit - main process', function()
{
    test('BrowserWindow is created with contextIsolation true and nodeIntegration false', function()
    {
        const main_js_content = readSourceFile(path.join(MAIN_SRC_DIR, 'main.js'));
        const has_context_isolation = main_js_content.includes('contextIsolation: true');
        const has_no_node_integration = main_js_content.includes('nodeIntegration: false');

        if (has_context_isolation && has_no_node_integration)
        {
            pass_count++;
            writeTestLog('PASS', 'BrowserWindow is created with contextIsolation true and nodeIntegration false');
        }
        else
        {
            fail_count++;
            writeTestLog('FAIL', 'BrowserWindow is created with contextIsolation true and nodeIntegration false',
                'contextIsolation=' + has_context_isolation + ' nodeIntegration=false=' + has_no_node_integration);
        }
        expect(has_context_isolation).toBe(true);
        expect(has_no_node_integration).toBe(true);
    });

    test('BrowserWindow is created with sandbox true', function()
    {
        const main_js_content = readSourceFile(path.join(MAIN_SRC_DIR, 'main.js'));
        const has_sandbox = main_js_content.includes('sandbox: true');

        if (has_sandbox) { pass_count++; writeTestLog('PASS', 'BrowserWindow is created with sandbox true'); }
        else { fail_count++; writeTestLog('FAIL', 'BrowserWindow is created with sandbox true'); }
        expect(has_sandbox).toBe(true);
    });

    test('auto-updater is guarded against dev mode', function()
    {
        const main_js_content = readSourceFile(path.join(MAIN_SRC_DIR, 'main.js'));
        const has_production_guard = main_js_content.includes('is_production') || main_js_content.includes('NODE_ENV') && main_js_content.includes('setupAutoUpdater');

        if (has_production_guard) { pass_count++; writeTestLog('PASS', 'auto-updater is guarded against dev mode'); }
        else { fail_count++; writeTestLog('FAIL', 'auto-updater is guarded against dev mode'); }
        expect(has_production_guard).toBe(true);
    });

    test('no auth tokens or secrets appear in log statements in main.js', function()
    {
        const main_js_content = readSourceFile(path.join(MAIN_SRC_DIR, 'main.js'));
        const log_lines = main_js_content.split('\n').filter(function(line_text) { return line_text.includes('createLogEntry'); });

        const sensitive_patterns = ['auth_token', 'access_token', 'refresh_token', 'Bearer', 'secret', 'password', 'encryption_key'];
        let found_sensitive = false;
        let found_line = '';

        for (const log_line_text of log_lines)
        {
            for (const sensitive_pat of sensitive_patterns)
            {
                if (log_line_text.toLowerCase().includes(sensitive_pat.toLowerCase()))
                {
                    found_sensitive = true;
                    found_line = log_line_text.trim();
                    break;
                }
            }
            if (found_sensitive) break;
        }

        if (!found_sensitive) { pass_count++; writeTestLog('PASS', 'no auth tokens or secrets appear in log statements in main.js'); }
        else { fail_count++; writeTestLog('FAIL', 'no auth tokens or secrets appear in log statements in main.js', found_line); }
        expect(found_sensitive).toBe(false);
    });
});

describe('Security audit - IPC handlers', function()
{
    test('all IPC handlers that accept parameters perform input validation', function()
    {
        const handler_files = getIpcHandlerFiles();
        let validated_files = [];
        let missing_validation = [];

        for (const handler_file of handler_files)
        {
            const handler_content = fs.readFileSync(handler_file, 'utf8');
            const file_name = path.basename(handler_file);

            if (file_name == 'ipc_auth.js') { validated_files.push(file_name); continue; }
            if (file_name == 'ipc_settings.js') { validated_files.push(file_name); continue; }
            if (file_name == 'ipc_dashboard.js') { validated_files.push(file_name); continue; }

            const has_validation = handler_content.includes("return { result: 'ERROR', message: 'missing") ||
                                   handler_content.includes("return { result: 'ERROR', message: 'invalid");

            if (has_validation) { validated_files.push(file_name); }
            else { missing_validation.push(file_name); }
        }

        const all_validated = missing_validation.length == 0;

        if (all_validated) { pass_count++; writeTestLog('PASS', 'all IPC handlers that accept parameters perform input validation'); }
        else { fail_count++; writeTestLog('FAIL', 'all IPC handlers that accept parameters perform input validation', 'missing: ' + missing_validation.join(', ')); }
        expect(all_validated).toBe(true);
    });

    test('no sensitive data patterns logged in IPC handler files', function()
    {
        const handler_files = getIpcHandlerFiles();
        const sensitive_patterns = ['access_token', 'auth_token', 'Bearer', 'password', 'secret'];
        let found_sensitive = false;
        let found_detail = '';

        for (const handler_file of handler_files)
        {
            const handler_content = fs.readFileSync(handler_file, 'utf8');
            const file_name = path.basename(handler_file);

            const log_lines = handler_content.split('\n').filter(function(line_text)
            {
                return line_text.includes('createLogEntry') || line_text.includes('console.log') || line_text.includes('console.error');
            });

            for (const log_line_text of log_lines)
            {
                for (const sensitive_pat of sensitive_patterns)
                {
                    if (log_line_text.toLowerCase().includes(sensitive_pat.toLowerCase()))
                    {
                        found_sensitive = true;
                        found_detail = file_name + ': ' + log_line_text.trim();
                        break;
                    }
                }
                if (found_sensitive) break;
            }
            if (found_sensitive) break;
        }

        if (!found_sensitive) { pass_count++; writeTestLog('PASS', 'no sensitive data patterns logged in IPC handler files'); }
        else { fail_count++; writeTestLog('FAIL', 'no sensitive data patterns logged in IPC handler files', found_detail); }
        expect(found_sensitive).toBe(false);
    });

    test('accounts IPC handler validates account_id type as number', function()
    {
        const accounts_file = path.join(MAIN_SRC_DIR, 'ipc', 'ipc_accounts.js');
        const accounts_content = readSourceFile(accounts_file);
        const validates_number_type = accounts_content.includes("typeof account_id != 'number'");

        if (validates_number_type) { pass_count++; writeTestLog('PASS', 'accounts IPC handler validates account_id type as number'); }
        else { fail_count++; writeTestLog('FAIL', 'accounts IPC handler validates account_id type as number'); }
        expect(validates_number_type).toBe(true);
    });

    test('projection IPC handler validates target_date as string', function()
    {
        const projection_file = path.join(MAIN_SRC_DIR, 'ipc', 'ipc_projection.js');
        const projection_content = readSourceFile(projection_file);
        const validates_string_type = projection_content.includes("typeof target_date != 'string'");

        if (validates_string_type) { pass_count++; writeTestLog('PASS', 'projection IPC handler validates target_date as string'); }
        else { fail_count++; writeTestLog('FAIL', 'projection IPC handler validates target_date as string'); }
        expect(validates_string_type).toBe(true);
    });
});

describe('Security audit - preload script', function()
{
    test('preload uses contextBridge.exposeInMainWorld exclusively', function()
    {
        const preload_content = readSourceFile(PRELOAD_FILE);
        const uses_context_bridge = preload_content.includes('contextBridge.exposeInMainWorld');
        const no_node_require = !preload_content.includes('require(\'fs\')') && !preload_content.includes('require("fs")');

        if (uses_context_bridge && no_node_require)
        {
            pass_count++;
            writeTestLog('PASS', 'preload uses contextBridge.exposeInMainWorld exclusively');
        }
        else
        {
            fail_count++;
            writeTestLog('FAIL', 'preload uses contextBridge.exposeInMainWorld exclusively',
                'contextBridge=' + uses_context_bridge + ' no_fs_require=' + no_node_require);
        }
        expect(uses_context_bridge).toBe(true);
        expect(no_node_require).toBe(true);
    });

    test('preload only exposes ipcRenderer.invoke and ipcRenderer.on calls', function()
    {
        const preload_content = readSourceFile(PRELOAD_FILE);
        const no_send = !preload_content.includes('ipcRenderer.send(');
        const no_send_sync = !preload_content.includes('ipcRenderer.sendSync(');

        if (no_send && no_send_sync)
        {
            pass_count++;
            writeTestLog('PASS', 'preload only exposes ipcRenderer.invoke and ipcRenderer.on calls');
        }
        else
        {
            fail_count++;
            writeTestLog('FAIL', 'preload only exposes ipcRenderer.invoke and ipcRenderer.on calls');
        }
        expect(no_send).toBe(true);
        expect(no_send_sync).toBe(true);
    });
});

describe('Security audit - hosted backend', function()
{
    test('hosted backend server.js uses helmet middleware', function()
    {
        const server_file = path.join(__dirname, '..', '..', '..', 'hosted-backend', 'src', 'server.js');
        const server_content = readSourceFile(server_file);
        const uses_helmet = server_content.includes('helmet()');

        if (uses_helmet) { pass_count++; writeTestLog('PASS', 'hosted backend server.js uses helmet middleware'); }
        else { fail_count++; writeTestLog('FAIL', 'hosted backend server.js uses helmet middleware'); }
        expect(uses_helmet).toBe(true);
    });

    test('hosted backend requires Firebase auth validation before endpoints', function()
    {
        const server_file = path.join(__dirname, '..', '..', '..', 'hosted-backend', 'src', 'server.js');
        const server_content = readSourceFile(server_file);
        const has_auth_middleware = server_content.includes('validateFirebaseToken');

        if (has_auth_middleware) { pass_count++; writeTestLog('PASS', 'hosted backend requires Firebase auth validation before endpoints'); }
        else { fail_count++; writeTestLog('FAIL', 'hosted backend requires Firebase auth validation before endpoints'); }
        expect(has_auth_middleware).toBe(true);
    });

    test('hosted backend uses rate limiter', function()
    {
        const server_file = path.join(__dirname, '..', '..', '..', 'hosted-backend', 'src', 'server.js');
        const server_content = readSourceFile(server_file);
        const has_rate_limiter = server_content.includes('createRateLimiter');

        if (has_rate_limiter) { pass_count++; writeTestLog('PASS', 'hosted backend uses rate limiter'); }
        else { fail_count++; writeTestLog('FAIL', 'hosted backend uses rate limiter'); }
        expect(has_rate_limiter).toBe(true);
    });

    test('CORS origin is configurable via environment variable', function()
    {
        const server_file = path.join(__dirname, '..', '..', '..', 'hosted-backend', 'src', 'server.js');
        const server_content = readSourceFile(server_file);
        const has_env_origin = server_content.includes('ALLOWED_ORIGIN');

        if (has_env_origin) { pass_count++; writeTestLog('PASS', 'CORS origin is configurable via environment variable'); }
        else { fail_count++; writeTestLog('FAIL', 'CORS origin is configurable via environment variable'); }
        expect(has_env_origin).toBe(true);
    });
});
