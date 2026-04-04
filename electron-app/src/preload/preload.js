const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
    getSettings: function()
    {
        return ipcRenderer.invoke('settings:getAll');
    },
    updateSetting: function(setting_key, setting_value)
    {
        return ipcRenderer.invoke('settings:update', setting_key, setting_value);
    },
    login: function(auth_token_data)
    {
        return ipcRenderer.invoke('auth:storeToken', auth_token_data);
    },
    logout: function()
    {
        return ipcRenderer.invoke('auth:clearToken');
    },
    getStoredToken: function()
    {
        return ipcRenderer.invoke('auth:getToken');
    },
    lockApp: function()
    {
        return ipcRenderer.invoke('auth:lock');
    },
    unlockApp: function()
    {
        return ipcRenderer.invoke('auth:unlock');
    },
    isAppLocked: function()
    {
        return ipcRenderer.invoke('auth:isLocked');
    },
    startGoogleSignIn: function(oauth_config)
    {
        return ipcRenderer.invoke('auth:googleSignIn', oauth_config);
    },
    getLinkToken: function(user_id)
    {
        return ipcRenderer.invoke('accounts:getLinkToken', user_id);
    },
    startHostedLink: function(user_id)
    {
        return ipcRenderer.invoke('accounts:startHostedLink', user_id);
    },
    exchangePublicToken: function(public_token)
    {
        return ipcRenderer.invoke('accounts:exchangeToken', public_token);
    },
    getLinkedAccounts: function()
    {
        return ipcRenderer.invoke('accounts:getLinked');
    },
    unlinkAccount: function(account_id)
    {
        return ipcRenderer.invoke('accounts:unlinkAccount', account_id);
    },
    syncAllAccounts: function()
    {
        return ipcRenderer.invoke('accounts:syncAll');
    },
    getTransactions: function(filter_params)
    {
        return ipcRenderer.invoke('accounts:getTransactions', filter_params);
    },
    updateAuthToken: function(new_token)
    {
        return ipcRenderer.invoke('accounts:updateAuthToken', new_token);
    },
    backfillData: function()
    {
        return ipcRenderer.invoke('accounts:backfillData');
    },
    updateAccountDisplayName: function(account_id, display_name)
    {
        return ipcRenderer.invoke('accounts:updateDisplayName', account_id, display_name);
    },
    getSpendingByCategory: function(filter_params)
    {
        return ipcRenderer.invoke('transactions:getSpendingByCategory', filter_params);
    },
    getSpendingByMerchant: function(filter_params)
    {
        return ipcRenderer.invoke('transactions:getSpendingByMerchant', filter_params);
    },
    getMonthlySpendingTotals: function(filter_params)
    {
        return ipcRenderer.invoke('transactions:getMonthlySpendingTotals', filter_params);
    },
    updateTransactionCategory: function(transaction_id, new_category)
    {
        return ipcRenderer.invoke('transactions:updateTransactionCategory', transaction_id, new_category);
    },
    updateTransactionMerchant: function(transaction_id, new_merchant_name)
    {
        return ipcRenderer.invoke('transactions:updateTransactionMerchant', transaction_id, new_merchant_name);
    },
    getMerchantOverrides: function()
    {
        return ipcRenderer.invoke('transactions:getMerchantOverrides');
    },
    deleteMerchantOverride: function(override_id)
    {
        return ipcRenderer.invoke('transactions:deleteMerchantOverride', override_id);
    },
    getCategoryOverrides: function()
    {
        return ipcRenderer.invoke('transactions:getCategoryOverrides');
    },
    deleteCategoryOverride: function(override_id)
    {
        return ipcRenderer.invoke('transactions:deleteCategoryOverride', override_id);
    },
    detectProjectionPatterns: function()
    {
        return ipcRenderer.invoke('projection:detectAndSave');
    },
    getProjectionPatterns: function()
    {
        return ipcRenderer.invoke('projection:getPatterns');
    },
    calculateProjection: function(target_date, anchor_override)
    {
        return ipcRenderer.invoke('projection:calculateProjection', target_date, anchor_override || null);
    },
    getCalendarFlags: function(year, month)
    {
        return ipcRenderer.invoke('projection:getCalendarFlags', year, month);
    },
    updateProjectionPattern: function(pattern_id, update_data)
    {
        return ipcRenderer.invoke('projection:updatePattern', pattern_id, update_data);
    },
    deleteProjectionPattern: function(pattern_id)
    {
        return ipcRenderer.invoke('projection:deletePattern', pattern_id);
    },
    saveDetectedPattern: function(pattern_data)
    {
        return ipcRenderer.invoke('projection:saveDetectedPattern', pattern_data);
    },
    getManualEntries: function()
    {
        return ipcRenderer.invoke('manualEntries:getAll');
    },
    createManualEntry: function(entry_data)
    {
        return ipcRenderer.invoke('manualEntries:create', entry_data);
    },
    updateManualEntry: function(entry_id, entry_data)
    {
        return ipcRenderer.invoke('manualEntries:update', entry_id, entry_data);
    },
    deleteManualEntry: function(entry_id)
    {
        return ipcRenderer.invoke('manualEntries:delete', entry_id);
    },
    toggleManualEntry: function(entry_id)
    {
        return ipcRenderer.invoke('manualEntries:toggleActive', entry_id);
    },
    getEntrySuggestions: function()
    {
        return ipcRenderer.invoke('manualEntries:getSuggestions');
    },
    createEventOverride: function(override_data)
    {
        return ipcRenderer.invoke('projection:createOverride', override_data);
    },
    deleteEventOverride: function(override_id)
    {
        return ipcRenderer.invoke('projection:deleteOverride', override_id);
    },
    getEventOverrides: function(source_type, source_id)
    {
        return ipcRenderer.invoke('projection:getOverrides', source_type, source_id);
    },
    convertPatternToManualEntry: function(pattern_id)
    {
        return ipcRenderer.invoke('projection:convertPatternToManualEntry', pattern_id);
    },
    cleanupOrphanedOverrides: function()
    {
        return ipcRenderer.invoke('projection:cleanupOrphanedOverrides');
    },
    debugProjectionState: function()
    {
        return ipcRenderer.invoke('projection:debugState');
    },
    getDashboardSummary: function()
    {
        return ipcRenderer.invoke('dashboard:getSummary');
    },
    onUpdateReady: function(callback_fn)
    {
        ipcRenderer.on('app:updateReady', function() { callback_fn(); });
    },
    restartForUpdate: function()
    {
        return ipcRenderer.invoke('app:restartForUpdate');
    }
});
