const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

let database_connection = null;
let credential_store_ref = null;

const MIGRATION_LIST = [
    {
        version: 1,
        description: 'initial schema',
        statements: [
            `CREATE TABLE IF NOT EXISTS migrations (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 version INTEGER NOT NULL UNIQUE,
                 description TEXT NOT NULL,
                 applied_at TEXT NOT NULL DEFAULT (datetime('now'))
             )`,
            `CREATE TABLE IF NOT EXISTS accounts (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 plaid_account_id TEXT,
                 plaid_item_id TEXT,
                 institution_name TEXT,
                 account_name TEXT,
                 account_type TEXT,
                 account_mask TEXT,
                 current_balance REAL,
                 created_at TEXT NOT NULL DEFAULT (datetime('now')),
                 updated_at TEXT NOT NULL DEFAULT (datetime('now'))
             )`,
            `CREATE TABLE IF NOT EXISTS transactions (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 plaid_transaction_id TEXT,
                 account_id INTEGER,
                 date TEXT,
                 amount REAL,
                 raw_merchant_name TEXT,
                 normalized_merchant_name TEXT,
                 category TEXT,
                 original_category TEXT,
                 is_pending INTEGER DEFAULT 0,
                 created_at TEXT NOT NULL DEFAULT (datetime('now')),
                 updated_at TEXT NOT NULL DEFAULT (datetime('now')),
                 FOREIGN KEY (account_id) REFERENCES accounts(id)
             )`,
            `CREATE TABLE IF NOT EXISTS settings (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 setting_key TEXT NOT NULL UNIQUE,
                 setting_value TEXT,
                 created_at TEXT NOT NULL DEFAULT (datetime('now')),
                 updated_at TEXT NOT NULL DEFAULT (datetime('now'))
             )`,
            `CREATE TABLE IF NOT EXISTS merchant_overrides (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 raw_pattern TEXT NOT NULL,
                 display_name TEXT NOT NULL,
                 created_at TEXT NOT NULL DEFAULT (datetime('now')),
                 updated_at TEXT NOT NULL DEFAULT (datetime('now'))
             )`,
            `CREATE TABLE IF NOT EXISTS category_overrides (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 original_category TEXT NOT NULL,
                 new_category TEXT NOT NULL,
                 created_at TEXT NOT NULL DEFAULT (datetime('now')),
                 updated_at TEXT NOT NULL DEFAULT (datetime('now'))
             )`,
            `INSERT OR IGNORE INTO settings (setting_key, setting_value) VALUES ('auto_lock_timeout', '300000')`,
            `INSERT OR IGNORE INTO settings (setting_key, setting_value) VALUES ('projection_threshold', '500')`
        ]
    },
    {
        version: 2,
        description: 'plaid sync state table',
        statements: [
            `CREATE TABLE IF NOT EXISTS plaid_sync_state (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 account_id INTEGER UNIQUE,
                 sync_cursor TEXT DEFAULT '',
                 last_sync_at TEXT,
                 transaction_count INTEGER DEFAULT 0,
                 created_at TEXT NOT NULL DEFAULT (datetime('now')),
                 updated_at TEXT NOT NULL DEFAULT (datetime('now')),
                 FOREIGN KEY (account_id) REFERENCES accounts(id)
             )`,
            `CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_plaid_id
                 ON transactions(plaid_transaction_id)
              WHERE plaid_transaction_id IS NOT NULL`,
            `CREATE UNIQUE INDEX IF NOT EXISTS idx_merchant_overrides_pattern
                 ON merchant_overrides(raw_pattern)`
        ]
    },
    {
        version: 3,
        description: 'category overrides unique index',
        statements: [
            `CREATE UNIQUE INDEX IF NOT EXISTS idx_category_overrides_original
                 ON category_overrides(original_category)`
        ]
    },
    {
        version: 4,
        description: 'recurring patterns table',
        statements: [
            `CREATE TABLE IF NOT EXISTS recurring_patterns (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 pattern_type TEXT NOT NULL,
                 account_id INTEGER NOT NULL,
                 description TEXT NOT NULL,
                 typical_amount REAL NOT NULL,
                 frequency_days INTEGER NOT NULL,
                 last_occurrence_date TEXT,
                 next_projected_date TEXT,
                 is_user_override INTEGER DEFAULT 0,
                 override_amount REAL,
                 override_day_of_month INTEGER,
                 created_at TEXT NOT NULL DEFAULT (datetime('now')),
                 updated_at TEXT NOT NULL DEFAULT (datetime('now')),
                 FOREIGN KEY (account_id) REFERENCES accounts(id)
             )`,
            `CREATE UNIQUE INDEX IF NOT EXISTS idx_recurring_patterns_key
                 ON recurring_patterns(pattern_type, account_id, description)`
        ]
    },
    {
        version: 5,
        description: 'add subcategory column and custom display name for accounts',
        statements: [
            `ALTER TABLE transactions ADD COLUMN subcategory TEXT DEFAULT ''`,
            `ALTER TABLE accounts ADD COLUMN custom_display_name TEXT DEFAULT ''`
        ]
    },
    {
        version: 6,
        description: 'manual entries table for income, recurring expenses, and one-time payments',
        statements: [
            `CREATE TABLE IF NOT EXISTS manual_entries (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 entry_type TEXT NOT NULL,
                 description TEXT NOT NULL,
                 amount REAL NOT NULL,
                 frequency TEXT NOT NULL,
                 day_of_month INTEGER,
                 day_of_week INTEGER,
                 anchor_date TEXT,
                 start_date TEXT,
                 end_date TEXT,
                 source_account_id INTEGER,
                 linked_cc_account_id INTEGER,
                 is_active INTEGER DEFAULT 1,
                 created_at TEXT NOT NULL DEFAULT (datetime('now')),
                 updated_at TEXT NOT NULL DEFAULT (datetime('now')),
                 FOREIGN KEY (source_account_id) REFERENCES accounts(id),
                 FOREIGN KEY (linked_cc_account_id) REFERENCES accounts(id)
             )`
        ]
    },
    {
        version: 7,
        description: 'credit card statement history and liability fields',
        statements: [
            `ALTER TABLE accounts ADD COLUMN last_statement_balance REAL DEFAULT NULL`,
            `ALTER TABLE accounts ADD COLUMN last_statement_issue_date TEXT DEFAULT NULL`,
            `ALTER TABLE accounts ADD COLUMN minimum_payment_amount REAL DEFAULT NULL`,
            `ALTER TABLE accounts ADD COLUMN next_payment_due_date TEXT DEFAULT NULL`,
            `CREATE TABLE IF NOT EXISTS statement_history (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 account_id INTEGER NOT NULL,
                 statement_balance REAL NOT NULL,
                 statement_issue_date TEXT NOT NULL,
                 minimum_payment REAL,
                 due_date TEXT,
                 recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
                 FOREIGN KEY (account_id) REFERENCES accounts(id)
             )`,
            `CREATE UNIQUE INDEX IF NOT EXISTS idx_statement_history_account_date
                 ON statement_history(account_id, statement_issue_date)`
        ]
    },
    {
        version: 8,
        description: 'event overrides for calendar event management',
        statements: [
            `CREATE TABLE IF NOT EXISTS event_overrides (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 source_type TEXT NOT NULL,
                 source_id INTEGER NOT NULL,
                 override_type TEXT NOT NULL,
                 override_date TEXT NOT NULL,
                 override_amount REAL,
                 created_at TEXT NOT NULL DEFAULT (datetime('now'))
             )`,
            `CREATE INDEX IF NOT EXISTS idx_event_overrides_source
                 ON event_overrides(source_type, source_id)`
        ]
    }
];

function initializeDatabase(app_data_path, credential_store_module)
{
    if (!app_data_path) return { result: 'ERROR', message: 'missing app_data_path parameter' };
    if (typeof app_data_path != 'string') return { result: 'ERROR', message: 'app_data_path must be a string' };
    if (!credential_store_module) return { result: 'ERROR', message: 'missing credential_store_module parameter' };

    credential_store_ref = credential_store_module;

    const database_directory = path.join(app_data_path, 'data');
    if (!fs.existsSync(database_directory))
    {
        fs.mkdirSync(database_directory, { recursive: true });
    }

    const database_path = path.join(database_directory, 'cashpulse.db');
    const credential_key = 'database_encryption_key';

    let encryption_key = null;
    const existing_key_check = credential_store_ref.checkCredentialExists(credential_key);
    if (existing_key_check['result'] != 'SUCCESS')
    {
        return { result: 'ERROR', message: 'failed to check credential store: ' + existing_key_check['message'] };
    }

    if (existing_key_check['exists'])
    {
        const key_retrieval = credential_store_ref.retrieveCredential(credential_key);
        if (key_retrieval['result'] != 'SUCCESS')
        {
            return { result: 'ERROR', message: 'failed to retrieve database key: ' + key_retrieval['message'] };
        }
        encryption_key = key_retrieval['value'];
    }

    if (!existing_key_check['exists'])
    {
        const random_bytes = crypto.randomBytes(32);
        encryption_key = random_bytes.toString('hex');
        const store_result = credential_store_ref.storeCredential(credential_key, encryption_key);
        if (store_result['result'] != 'SUCCESS')
        {
            return { result: 'ERROR', message: 'failed to store database key: ' + store_result['message'] };
        }
    }

    const Database = require('better-sqlite3-multiple-ciphers');
    database_connection = new Database(database_path);
    database_connection.pragma("cipher='sqlcipher'");
    database_connection.pragma("legacy=4");
    database_connection.pragma("key='" + encryption_key.replace(/'/g, "''") + "'");
    database_connection.pragma('foreign_keys = ON');

    const migration_result = applyPendingMigrations();
    if (migration_result['result'] != 'SUCCESS')
    {
        return { result: 'ERROR', message: 'migration failed: ' + migration_result['message'] };
    }

    const init_result = {};
    init_result['result'] = 'SUCCESS';
    return init_result;
}

function applyPendingMigrations()
{
    if (!database_connection) return { result: 'ERROR', message: 'database not initialized' };

    database_connection.exec(`
        CREATE TABLE IF NOT EXISTS migrations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            version INTEGER NOT NULL UNIQUE,
            description TEXT NOT NULL,
            applied_at TEXT NOT NULL DEFAULT (datetime('now'))
        )
    `);

    const applied_rows = database_connection.prepare('SELECT version FROM migrations ORDER BY version').all();

    const applied_versions = [];
    for (let r = 0; r < applied_rows.length; r++)
    {
        applied_versions.push(applied_rows[r]['version']);
    }

    for (let i = 0; i < MIGRATION_LIST.length; i++)
    {
        const migration_entry = MIGRATION_LIST[i];
        let already_applied = false;
        for (let j = 0; j < applied_versions.length; j++)
        {
            if (applied_versions[j] == migration_entry['version'])
            {
                already_applied = true;
            }
        }

        if (already_applied) continue;

        for (let k = 0; k < migration_entry['statements'].length; k++)
        {
            database_connection.exec(migration_entry['statements'][k]);
        }

        database_connection.prepare(
            'INSERT INTO migrations (version, description) VALUES (?, ?)'
        ).run(migration_entry['version'], migration_entry['description']);
    }

    const migration_result = {};
    migration_result['result'] = 'SUCCESS';
    return migration_result;
}

function runDatabaseQuery(sql_string, params_array)
{
    if (!database_connection) return { result: 'ERROR', message: 'database not initialized' };
    if (!sql_string) return { result: 'ERROR', message: 'missing sql_string parameter' };
    if (typeof sql_string != 'string') return { result: 'ERROR', message: 'sql_string must be a string' };

    const safe_params = params_array || [];

    let query_rows = null;
    let query_error = null;

    try { query_rows = database_connection.prepare(sql_string).all.apply(database_connection.prepare(sql_string), safe_params); }
    catch (e) { query_error = e; }

    if (query_error)
    {
        const error_result = {};
        error_result['result'] = 'ERROR';
        error_result['message'] = query_error.message;
        return error_result;
    }

    const success_result = {};
    success_result['result'] = 'SUCCESS';
    success_result['data'] = query_rows || [];
    return success_result;
}

function runDatabaseExecute(sql_string, params_array)
{
    if (!database_connection) return { result: 'ERROR', message: 'database not initialized' };
    if (!sql_string) return { result: 'ERROR', message: 'missing sql_string parameter' };
    if (typeof sql_string != 'string') return { result: 'ERROR', message: 'sql_string must be a string' };

    const safe_params = params_array || [];

    let exec_result = null;
    let exec_error = null;

    try { exec_result = database_connection.prepare(sql_string).run.apply(database_connection.prepare(sql_string), safe_params); }
    catch (e) { exec_error = e; }

    if (exec_error)
    {
        const error_result = {};
        error_result['result'] = 'ERROR';
        error_result['message'] = exec_error.message;
        return error_result;
    }

    const success_result = {};
    success_result['result'] = 'SUCCESS';
    success_result['changes'] = exec_result ? exec_result['changes'] : 0;
    return success_result;
}

function closeDatabaseConnection()
{
    if (!database_connection)
    {
        return { result: 'SUCCESS' };
    }

    database_connection.close();
    database_connection = null;

    const close_result = {};
    close_result['result'] = 'SUCCESS';
    return close_result;
}

function getDatabaseConnection()
{
    return database_connection;
}

module.exports = {
    initializeDatabase: initializeDatabase,
    applyPendingMigrations: applyPendingMigrations,
    runDatabaseQuery: runDatabaseQuery,
    runDatabaseExecute: runDatabaseExecute,
    closeDatabaseConnection: closeDatabaseConnection,
    getDatabaseConnection: getDatabaseConnection
};
