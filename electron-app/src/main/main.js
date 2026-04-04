const { app, BrowserWindow, session, ipcMain } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('path');
const fs = require('fs');

const credential_store = require('./modules/credential_store/credential_store.js');
const database_access = require('./modules/database_access/database_access.js');
const merchant_normalizer = require('./modules/merchant_normalizer/merchant_normalizer.js');
const recurring_detector = require('./modules/recurring_detector/recurring_detector.js');
const plaid_integration = require('./subsystems/plaid_integration/plaid_integration.js');
const projection_engine = require('./subsystems/projection_engine/projection_engine.js');
const registerSettingsHandlers = require('./ipc/ipc_settings.js');
const { registerAuthHandlers } = require('./ipc/ipc_auth.js');
const registerAccountHandlers = require('./ipc/ipc_accounts.js');
const registerTransactionHandlers = require('./ipc/ipc_transactions.js');
const registerProjectionHandlers = require('./ipc/ipc_projection.js');
const registerManualEntryHandlers = require('./ipc/ipc_manual_entries.js');
const registerDashboardHandlers = require('./ipc/ipc_dashboard.js');

let main_window = null;

const runtime_config = {};
runtime_config['backend_url'] = process.env['BACKEND_URL'] || 'https://localhost:3001';
runtime_config['auth_token'] = '';

function createLogEntry(tag_name, log_message)
{
    const now_date = new Date();
    const time_string = now_date.toTimeString().split(' ')[0];
    const date_string = now_date.toISOString().slice(0, 10).replace(/-/g, '');

    const log_dir = path.join(app.getAppPath(), '..', '..', 'logs');
    if (!fs.existsSync(log_dir))
    {
        fs.mkdirSync(log_dir, { recursive: true });
    }

    const log_file = path.join(log_dir, 'electron_main_' + date_string + '.log');
    const log_line = time_string + ' [' + tag_name + '] ' + log_message + '\n';
    fs.appendFileSync(log_file, log_line);
}

function setupAutoUpdater()
{
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('checking-for-update', function()
    {
        createLogEntry('UPDATE', 'Checking for updates');
    });

    autoUpdater.on('update-available', function(update_info)
    {
        createLogEntry('UPDATE', 'Update available: v' + (update_info['version'] || 'unknown') + ', downloading');
    });

    autoUpdater.on('update-not-available', function()
    {
        createLogEntry('UPDATE', 'App is up to date');
    });

    autoUpdater.on('update-downloaded', function(update_info)
    {
        createLogEntry('UPDATE', 'Update downloaded: v' + (update_info['version'] || 'unknown') + ', will install on quit');
        if (main_window)
        {
            main_window.webContents.send('app:updateReady');
        }
    });

    autoUpdater.on('error', function(error_obj)
    {
        createLogEntry('UPDATE', 'Update check error: ' + (error_obj['message'] || 'unknown'));
    });

    autoUpdater.checkForUpdatesAndNotify();
}

function initializeApplicationServices()
{
    const app_data_path = app.getPath('userData');

    createLogEntry('STARTUP', 'Initializing credential store');
    const cred_init = credential_store.initializeCredentialStore(app_data_path);
    if (cred_init['result'] != 'SUCCESS')
    {
        createLogEntry('ERROR', 'Credential store init failed: ' + cred_init['message']);
        return { result: 'ERROR', message: 'credential store init failed' };
    }

    createLogEntry('STARTUP', 'Initializing database');
    const db_init = database_access.initializeDatabase(app_data_path, credential_store);
    if (db_init['result'] != 'SUCCESS')
    {
        createLogEntry('ERROR', 'Database init failed: ' + db_init['message']);
        return { result: 'ERROR', message: 'database init failed' };
    }

    createLogEntry('STARTUP', 'Loading merchant normalization overrides');
    merchant_normalizer.loadUserOverrides(database_access);

    createLogEntry('STARTUP', 'Registering IPC handlers');
    registerSettingsHandlers(database_access);
    registerAuthHandlers(credential_store);
    registerAccountHandlers(database_access, credential_store, plaid_integration, merchant_normalizer, runtime_config, recurring_detector);
    registerTransactionHandlers(database_access, merchant_normalizer);
    registerProjectionHandlers(database_access, recurring_detector, projection_engine);


    registerManualEntryHandlers(database_access, recurring_detector);
    registerDashboardHandlers(database_access, projection_engine);

    ipcMain.handle('app:restartForUpdate', function()
    {
        createLogEntry('UPDATE', 'User triggered restart for update');
        autoUpdater.quitAndInstall();
        return { result: 'SUCCESS' };
    });

    return { result: 'SUCCESS' };
}

function createMainWindow()
{
    const preload_path = path.join(__dirname, '..', 'preload', 'preload.js');

    const chrome_user_agent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

    main_window = new BrowserWindow({
        width: 1280,
        height: 800,
        minWidth: 900,
        minHeight: 600,
        title: 'CashPulse',
        backgroundColor: '#1a1a2e',
        show: false,
        webPreferences: {
            preload: preload_path,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true
        }
    });

    main_window.webContents.setUserAgent(chrome_user_agent);
    session.defaultSession.setUserAgent(chrome_user_agent);

    session.defaultSession.webRequest.onBeforeSendHeaders(function(details, callback)
    {
        const request_headers = Object.assign({}, details['requestHeaders']);
        request_headers['User-Agent'] = chrome_user_agent;
        callback({ requestHeaders: request_headers });
    });

    const is_dev_mode = process.env['NODE_ENV'] == 'development' || process.argv.includes('--dev');
    if (is_dev_mode)
    {
        main_window.webContents.session.webRequest.onHeadersReceived(function(details, callback)
        {
            const response_headers = Object.assign({}, details['responseHeaders']);
            delete response_headers['content-security-policy'];
            delete response_headers['Content-Security-Policy'];
            callback({ responseHeaders: response_headers });
        });
    }

    main_window.once('ready-to-show', function()
    {
        main_window.show();
    });

    if (process.env['NODE_ENV'] == 'development' || process.argv.includes('--dev'))
    {
        main_window.loadURL('http://localhost:5173');
    }

    if (process.env['NODE_ENV'] != 'development' && !process.argv.includes('--dev'))
    {
        const renderer_path = path.join(__dirname, '..', 'renderer', 'index.html');
        main_window.loadFile(renderer_path);
    }

    main_window.on('closed', function()
    {
        main_window = null;
    });
}

app.whenReady().then(function()
{
    createLogEntry('STARTUP', 'CashPulse starting');

    const services_result = initializeApplicationServices();
    if (services_result['result'] != 'SUCCESS')
    {
        createLogEntry('ERROR', 'Failed to initialize services, exiting');
        app.quit();
        return;
    }

    createMainWindow();
    createLogEntry('STARTUP', 'Main window created');

    const is_production = process.env['NODE_ENV'] != 'development' && !process.argv.includes('--dev');
    if (is_production)
    {
        setTimeout(function() { setupAutoUpdater(); }, 3000);
    }
});

app.on('window-all-closed', function()
{
    createLogEntry('SHUTDOWN', 'All windows closed');
    database_access.closeDatabaseConnection();
    createLogEntry('SHUTDOWN', 'Database connection closed');
    app.quit();
});

app.on('activate', function()
{
    if (BrowserWindow.getAllWindows().length == 0)
    {
        createMainWindow();
    }
});
