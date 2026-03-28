import { useState, useEffect } from "react";
import { getAuth } from "firebase/auth";

function AccountsPage()
{
    const [accountList, setAccountList] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isSyncing, setIsSyncing] = useState(false);
    const [isLinking, setIsLinking] = useState(false);
    const [errorMessage, setErrorMessage] = useState('');
    const [statusMessage, setStatusMessage] = useState('');

    useEffect(function()
    {
        async function loadAccountData()
        {
            setIsLoading(true);
            const accounts_result = await window.api.getLinkedAccounts();
            if (accounts_result && accounts_result['result'] == 'SUCCESS')
            {
                setAccountList(accounts_result['data'] || []);
            }
            setIsLoading(false);
        }
        loadAccountData();
    }, []);

    async function refreshAuthToken()
    {
        const firebase_auth = getAuth();
        const current_user = firebase_auth['currentUser'];
        if (!current_user) return null;

        let id_token = null;
        try { id_token = await current_user.getIdToken(true); } catch (e) { id_token = null; }

        if (id_token)
        {
            await window.api.updateAuthToken(id_token);
        }

        return id_token;
    }

    async function handleStartHostedLink()
    {
        setErrorMessage('');
        setStatusMessage('');
        setIsLinking(true);

        const id_token = await refreshAuthToken();
        if (!id_token)
        {
            setErrorMessage('Authentication required. Please log in again.');
            setIsLinking(false);
            return;
        }

        const firebase_auth = getAuth();
        const current_user = firebase_auth['currentUser'];
        const user_id = current_user ? current_user['uid'] : '';

        if (!user_id)
        {
            setErrorMessage('Could not determine user ID.');
            setIsLinking(false);
            return;
        }

        setStatusMessage('Opening bank login in your browser... Complete the login there, then return to this app.');

        const link_result = await window.api.startHostedLink(user_id);

        if (!link_result || link_result['result'] != 'SUCCESS')
        {
            const error_text = link_result ? link_result['message'] : 'unknown error';
            setErrorMessage('Failed to link account: ' + error_text);
            setStatusMessage('');
            setIsLinking(false);
            return;
        }

        setStatusMessage('Account linked successfully! Loaded ' + (link_result['accounts_linked'] || 0) + ' account(s).');
        setIsLinking(false);

        const accounts_result = await window.api.getLinkedAccounts();
        if (accounts_result && accounts_result['result'] == 'SUCCESS')
        {
            setAccountList(accounts_result['data'] || []);
        }
    }

    async function handleSyncAll()
    {
        setIsSyncing(true);
        setErrorMessage('');
        setStatusMessage('Syncing all accounts...');

        await refreshAuthToken();

        const sync_result = await window.api.syncAllAccounts();

        if (!sync_result || sync_result['result'] != 'SUCCESS')
        {
            const error_text = sync_result ? sync_result['message'] : 'unknown error';
            setErrorMessage('Sync failed: ' + error_text);
            setStatusMessage('');
            setIsSyncing(false);
            return;
        }

        setStatusMessage('Sync complete. Synced ' + (sync_result['synced_items'] || 0) + ' institution(s).');

        const accounts_result = await window.api.getLinkedAccounts();
        if (accounts_result && accounts_result['result'] == 'SUCCESS')
        {
            setAccountList(accounts_result['data'] || []);
        }

        setIsSyncing(false);
    }

    async function handleUnlinkAccount(account_id, account_name)
    {
        const confirmed = window.confirm('Are you sure you want to unlink "' + account_name + '"? This will delete all transactions for this account.');
        if (!confirmed) return;

        setErrorMessage('');
        setStatusMessage('Unlinking account...');

        const unlink_result = await window.api.unlinkAccount(account_id);

        if (!unlink_result || unlink_result['result'] != 'SUCCESS')
        {
            const error_text = unlink_result ? unlink_result['message'] : 'unknown error';
            setErrorMessage('Failed to unlink account: ' + error_text);
            setStatusMessage('');
            return;
        }

        setStatusMessage('Account unlinked successfully.');

        const accounts_result = await window.api.getLinkedAccounts();
        if (accounts_result && accounts_result['result'] == 'SUCCESS')
        {
            setAccountList(accounts_result['data'] || []);
        }
    }

    function formatCurrency(amount_value)
    {
        if (amount_value == null || amount_value == undefined) return '--';
        const numeric_value = Number(amount_value);
        if (isNaN(numeric_value)) return '--';
        return '$' + numeric_value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function formatSyncDate(date_string)
    {
        if (!date_string) return 'Never';
        const date_obj = new Date(date_string + 'Z');
        return date_obj.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    }

    if (isLoading)
    {
        return (
            <div>
                <h1 className="page-title">Accounts</h1>
                <div className="loading-indicator">Loading accounts...</div>
            </div>
        );
    }

    const account_rows = [];
    for (const account_item of accountList)
    {
        account_rows.push(
            <div key={account_item['id']} className="account-row">
                <div className="account-info">
                    <div className="account-name-line">
                        <span className="account-institution">{account_item['institution_name'] || 'Unknown Institution'}</span>
                        <span className="account-name-separator"> — </span>
                        <span className="account-name">{account_item['account_name']}</span>
                        {account_item['account_mask'] ? <span className="account-mask"> (****{account_item['account_mask']})</span> : null}
                    </div>
                    <div className="account-details-line">
                        <span className="account-type-badge">{account_item['account_type']}</span>
                        <span className="account-sync-info">
                            Last synced: {formatSyncDate(account_item['last_sync_at'])}
                            {account_item['transaction_count'] != null ? ' | ' + account_item['transaction_count'] + ' transactions' : ''}
                        </span>
                    </div>
                </div>
                <div className="account-balance-section">
                    <span className="account-balance">{formatCurrency(account_item['current_balance'])}</span>
                    <button
                        className="btn-danger btn-sm"
                        onClick={function() { handleUnlinkAccount(account_item['id'], account_item['account_name']); }}
                    >
                        Unlink
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div>
            <h1 className="page-title">Accounts</h1>

            <div className="accounts-toolbar">
                <button
                    className="btn-primary"
                    onClick={handleStartHostedLink}
                    disabled={isLinking}
                >
                    {isLinking ? 'Linking... (complete in browser)' : 'Link Account'}
                </button>
                <button
                    className="btn-secondary"
                    onClick={handleSyncAll}
                    disabled={isSyncing || accountList.length == 0}
                >
                    {isSyncing ? 'Syncing...' : 'Refresh All'}
                </button>
            </div>

            {errorMessage ? <div className="error-message accounts-error">{errorMessage}</div> : null}
            {statusMessage ? <div className="status-message accounts-status">{statusMessage}</div> : null}

            {accountList.length == 0
                ? <div className="card-container accounts-empty">
                    <p style={{ textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 'var(--font-size-lg)' }}>
                        No accounts linked yet
                    </p>
                    <p style={{ textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 'var(--font-size-sm)', marginTop: 'var(--spacing-sm)' }}>
                        Click "Link Account" to connect your bank in your default browser
                    </p>
                  </div>
                : <div className="accounts-list">
                    {account_rows}
                  </div>
            }
        </div>
    );
}

export default AccountsPage;
