import { useState, useEffect } from "react";
import { HashRouter, Routes, Route, Navigate } from "react-router-dom";
import NavigationSidebar from "./components/NavigationSidebar.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import LockScreen from "./pages/LockScreen.jsx";
import DashboardPage from "./pages/DashboardPage.jsx";
import SpendingDashboard from "./pages/SpendingDashboard.jsx";
import ProjectionCalendar from "./pages/ProjectionCalendar.jsx";
import AccountsPage from "./pages/AccountsPage.jsx";
import SettingsPage from "./pages/SettingsPage.jsx";
import { initializeApp } from "firebase/app";
import { getAuth, onAuthStateChanged } from "firebase/auth";

const firebase_config = {};
firebase_config['apiKey'] = import.meta.env['VITE_FIREBASE_API_KEY'] || '';
firebase_config['authDomain'] = import.meta.env['VITE_FIREBASE_AUTH_DOMAIN'] || '';
firebase_config['projectId'] = import.meta.env['VITE_FIREBASE_PROJECT_ID'] || '';

let firebase_app = null;
let firebase_auth = null;

if (firebase_config['apiKey'])
{
    firebase_app = initializeApp(firebase_config);
    firebase_auth = getAuth(firebase_app);
}

function App()
{
    const [authUser, setAuthUser] = useState(null);
    const [authLoading, setAuthLoading] = useState(true);
    const [isLocked, setIsLocked] = useState(false);
    const [syncStatus, setSyncStatus] = useState('');
    const [updateReady, setUpdateReady] = useState(false);
    const [toastList, setToastList] = useState([]);

    useEffect(function()
    {
        async function checkExistingAuth()
        {
            if (firebase_auth)
            {
                onAuthStateChanged(firebase_auth, function(user_object)
                {
                    if (user_object)
                    {
                        setAuthUser(user_object);
                    }
                    setAuthLoading(false);
                });
                return;
            }

            const token_result = await window.api.getStoredToken();
            if (token_result && token_result['result'] == 'SUCCESS' && token_result['value'])
            {
                setAuthUser({ offline: true });
            }
            setAuthLoading(false);
        }
        checkExistingAuth();
    }, []);

    useEffect(function()
    {
        window.api.onUpdateReady(function()
        {
            setUpdateReady(true);
        });
    }, []);

    useEffect(function()
    {
        if (!authUser) return;

        let inactivity_timer = null;
        let lock_timeout_ms = 300000;

        async function loadLockTimeout()
        {
            const settings_result = await window.api.getSettings();
            if (settings_result && settings_result['result'] == 'SUCCESS' && settings_result['data'])
            {
                const stored_timeout = settings_result['data']['auto_lock_timeout'];
                if (stored_timeout)
                {
                    lock_timeout_ms = parseInt(stored_timeout, 10);
                }
            }
        }
        loadLockTimeout();

        function resetInactivityTimer()
        {
            if (isLocked) return;
            if (inactivity_timer) clearTimeout(inactivity_timer);
            inactivity_timer = setTimeout(function()
            {
                handleAutoLock();
            }, lock_timeout_ms);
        }

        async function handleAutoLock()
        {
            await window.api.lockApp();
            setIsLocked(true);
        }

        window.addEventListener('mousemove', resetInactivityTimer);
        window.addEventListener('keydown', resetInactivityTimer);
        window.addEventListener('click', resetInactivityTimer);

        resetInactivityTimer();

        return function()
        {
            window.removeEventListener('mousemove', resetInactivityTimer);
            window.removeEventListener('keydown', resetInactivityTimer);
            window.removeEventListener('click', resetInactivityTimer);
            if (inactivity_timer) clearTimeout(inactivity_timer);
        };
    }, [authUser, isLocked]);

    useEffect(function()
    {
        function handleToastEvent(event_data)
        {
            const toast_id = Date.now() + Math.random();
            const toast_item = {};
            toast_item['id'] = toast_id;
            toast_item['type'] = event_data.detail['type'] || 'info';
            toast_item['message'] = event_data.detail['message'] || '';

            setToastList(function(prev_list)
            {
                const new_list = [];
                for (const existing_item of prev_list)
                {
                    new_list.push(existing_item);
                }
                new_list.push(toast_item);
                return new_list;
            });

            setTimeout(function()
            {
                setToastList(function(prev_list)
                {
                    const filtered_list = [];
                    for (const existing_item of prev_list)
                    {
                        if (existing_item['id'] != toast_id)
                        {
                            filtered_list.push(existing_item);
                        }
                    }
                    return filtered_list;
                });
            }, 3500);
        }

        window.addEventListener('show-toast', handleToastEvent);
        return function() { window.removeEventListener('show-toast', handleToastEvent); };
    }, []);

    async function triggerBackgroundSync()
    {
        const accounts_result = await window.api.getLinkedAccounts();
        if (!accounts_result || accounts_result['result'] != 'SUCCESS') return;
        if (!accounts_result['data'] || accounts_result['data'].length == 0) return;

        setSyncStatus('Syncing accounts...');

        const sync_result = await window.api.syncAllAccounts();

        if (sync_result && sync_result['result'] == 'SUCCESS')
        {
            const synced_count = sync_result['synced_items'] || 0;
            setSyncStatus('Sync complete (' + synced_count + ' institution' + (synced_count == 1 ? '' : 's') + ')');
        }
        else
        {
            const error_msg = sync_result ? sync_result['message'] : 'unknown error';
            setSyncStatus('Sync failed: ' + error_msg + '. Check Accounts page to retry.');
        }

        setTimeout(function() { setSyncStatus(''); }, 5000);
    }

    function handleLoginSuccess(user_object)
    {
        setAuthUser(user_object);
        triggerBackgroundSync();
    }

    async function handleLogout()
    {
        if (firebase_auth)
        {
            await firebase_auth.signOut();
        }
        await window.api.logout();
        setAuthUser(null);
        setIsLocked(false);
        setSyncStatus('');
    }

    async function handleUnlock()
    {
        await window.api.unlockApp();
        setIsLocked(false);
    }

    async function handleRestartForUpdate()
    {
        await window.api.restartForUpdate();
    }

    if (authLoading)
    {
        return <div className="loading-indicator">Loading...</div>;
    }

    if (!authUser)
    {
        return <LoginPage onLoginSuccess={handleLoginSuccess} firebaseAuth={firebase_auth} />;
    }

    if (isLocked)
    {
        return <LockScreen onUnlock={handleUnlock} firebaseAuth={firebase_auth} />;
    }

    const toast_elements = [];
    for (const toast_item of toastList)
    {
        toast_elements.push(
            <div key={toast_item['id']} className={'toast toast-' + toast_item['type']}>
                {toast_item['message']}
            </div>
        );
    }

    return (
        <HashRouter>
            <div className="app-layout">
                <NavigationSidebar onLogout={handleLogout} />
                <div className="main-content">
                    {updateReady
                        ? <div className="update-banner">
                            <span className="update-banner-text">An update is ready to install.</span>
                            <button className="update-banner-btn" onClick={handleRestartForUpdate}>Restart Now</button>
                            <button className="update-banner-dismiss" onClick={function() { setUpdateReady(false); }}>Later</button>
                          </div>
                        : null
                    }
                    {syncStatus
                        ? <div className={'sync-status-bar' + (syncStatus.includes('Syncing') ? ' sync-active' : syncStatus.includes('failed') ? ' sync-error' : '')}>{syncStatus}</div>
                        : null
                    }
                    <div className="app-routes page-content">
                        <Routes>
                            <Route path="/" element={<Navigate to="/dashboard" replace />} />
                            <Route path="/dashboard" element={<DashboardPage />} />
                            <Route path="/spending" element={<SpendingDashboard />} />
                            <Route path="/projection" element={<ProjectionCalendar />} />
                            <Route path="/accounts" element={<AccountsPage />} />
                            <Route path="/settings" element={<SettingsPage />} />
                        </Routes>
                    </div>
                </div>
            </div>
            {toast_elements.length > 0
                ? <div className="toast-container">{toast_elements}</div>
                : null
            }
        </HashRouter>
    );
}

export default App;
