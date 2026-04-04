import { useState, useEffect } from "react";

function SettingsPage()
{
    const [settingsData, setSettingsData] = useState(null);
    const [loadingState, setLoadingState] = useState(true);
    const [saveMessage, setSaveMessage] = useState('');
    const [merchantOverrides, setMerchantOverrides] = useState([]);
    const [categoryOverrides, setCategoryOverrides] = useState([]);
    const [overridesLoading, setOverridesLoading] = useState(true);
    const [patternList, setPatternList] = useState([]);
    const [patternsLoading, setPatternsLoading] = useState(true);
    const [editingPatternId, setEditingPatternId] = useState(null);
    const [editingPatternData, setEditingPatternData] = useState({});

    useEffect(function()
    {
        async function loadSettingsData()
        {
            setLoadingState(true);
            const fetch_result = await window.api.getSettings();
            if (fetch_result && fetch_result['result'] == 'SUCCESS')
            {
                setSettingsData(fetch_result['data']);
            }
            setLoadingState(false);
        }
        loadSettingsData();
    }, []);

    useEffect(function()
    {
        async function loadOverrideData()
        {
            setOverridesLoading(true);
            const merchant_result = await window.api.getMerchantOverrides();
            if (merchant_result && merchant_result['result'] == 'SUCCESS')
            {
                setMerchantOverrides(merchant_result['data'] || []);
            }
            const category_result = await window.api.getCategoryOverrides();
            if (category_result && category_result['result'] == 'SUCCESS')
            {
                setCategoryOverrides(category_result['data'] || []);
            }
            setOverridesLoading(false);
        }
        loadOverrideData();
    }, []);

    useEffect(function()
    {
        async function loadPatternData()
        {
            setPatternsLoading(true);
            const patterns_result = await window.api.getProjectionPatterns();
            if (patterns_result && patterns_result['result'] == 'SUCCESS')
            {
                setPatternList(patterns_result['data'] || []);
            }
            setPatternsLoading(false);
        }
        loadPatternData();
    }, []);

    async function handleTimeoutChange(change_event)
    {
        const new_value = change_event.target.value;
        const minutes_value = parseInt(new_value, 10);

        if (isNaN(minutes_value)) return;
        if (minutes_value < 1) return;
        if (minutes_value > 60) return;

        const ms_value = String(minutes_value * 60000);

        const update_result = await window.api.updateSetting('auto_lock_timeout', ms_value);
        if (update_result && update_result['result'] == 'SUCCESS')
        {
            const updated_settings = {};
            if (settingsData)
            {
                const setting_keys = Object.keys(settingsData);
                for (const key_name of setting_keys)
                {
                    updated_settings[key_name] = settingsData[key_name];
                }
            }
            updated_settings['auto_lock_timeout'] = ms_value;
            setSettingsData(updated_settings);
            showSaveConfirmation('Auto-lock timeout saved');
        }
    }

    async function handleThresholdChange(change_event)
    {
        const new_value = change_event.target.value;
        const threshold_value = parseInt(new_value, 10);

        if (isNaN(threshold_value)) return;
        if (threshold_value < 0) return;
        if (threshold_value > 100000) return;

        const threshold_string = String(threshold_value);

        const update_result = await window.api.updateSetting('projection_threshold', threshold_string);
        if (update_result && update_result['result'] == 'SUCCESS')
        {
            const updated_settings = {};
            if (settingsData)
            {
                const setting_keys = Object.keys(settingsData);
                for (const key_name of setting_keys)
                {
                    updated_settings[key_name] = settingsData[key_name];
                }
            }
            updated_settings['projection_threshold'] = threshold_string;
            setSettingsData(updated_settings);
            showSaveConfirmation('Projection threshold saved');
        }
    }

    async function handleDeleteMerchantOverride(override_id)
    {
        const delete_result = await window.api.deleteMerchantOverride(override_id);
        if (delete_result && delete_result['result'] == 'SUCCESS')
        {
            const merchant_result = await window.api.getMerchantOverrides();
            if (merchant_result && merchant_result['result'] == 'SUCCESS')
            {
                setMerchantOverrides(merchant_result['data'] || []);
            }
            showSaveConfirmation('Merchant override deleted');
        }
    }

    async function handleDeleteCategoryOverride(override_id)
    {
        const delete_result = await window.api.deleteCategoryOverride(override_id);
        if (delete_result && delete_result['result'] == 'SUCCESS')
        {
            const category_result = await window.api.getCategoryOverrides();
            if (category_result && category_result['result'] == 'SUCCESS')
            {
                setCategoryOverrides(category_result['data'] || []);
            }
            showSaveConfirmation('Category override deleted');
        }
    }

    function handleEditPatternStart(pattern_item)
    {
        setEditingPatternId(pattern_item['id']);
        const edit_data = {};
        edit_data['description'] = pattern_item['is_user_override'] && pattern_item['description']
            ? pattern_item['description']
            : pattern_item['description'] || '';
        edit_data['override_amount'] = pattern_item['override_amount'] != null
            ? String(pattern_item['override_amount'])
            : String(pattern_item['typical_amount']);
        edit_data['override_day_of_month'] = pattern_item['override_day_of_month'] != null
            ? String(pattern_item['override_day_of_month'])
            : '';
        setEditingPatternData(edit_data);
    }

    function handleEditPatternCancel()
    {
        setEditingPatternId(null);
        setEditingPatternData({});
    }

    async function handleEditPatternSave(pattern_id)
    {
        const update_data = {};
        update_data['description'] = editingPatternData['description'] || '';

        const amount_str = editingPatternData['override_amount'];
        const amount_val = amount_str ? parseFloat(amount_str) : null;
        update_data['override_amount'] = (!isNaN(amount_val) && amount_val > 0) ? amount_val : null;

        const dom_str = editingPatternData['override_day_of_month'];
        const dom_val = dom_str ? parseInt(dom_str, 10) : null;
        update_data['override_day_of_month'] = (!isNaN(dom_val) && dom_val >= 1 && dom_val <= 31) ? dom_val : null;

        const update_result = await window.api.updateProjectionPattern(pattern_id, update_data);
        if (update_result && update_result['result'] == 'SUCCESS')
        {
            const patterns_result = await window.api.getProjectionPatterns();
            if (patterns_result && patterns_result['result'] == 'SUCCESS')
            {
                setPatternList(patterns_result['data'] || []);
            }
            setEditingPatternId(null);
            setEditingPatternData({});
            showSaveConfirmation('Pattern updated');
        }
    }

    async function handleDeletePattern(pattern_id)
    {
        const delete_result = await window.api.deleteProjectionPattern(pattern_id);
        if (delete_result && delete_result['result'] == 'SUCCESS')
        {
            const patterns_result = await window.api.getProjectionPatterns();
            if (patterns_result && patterns_result['result'] == 'SUCCESS')
            {
                setPatternList(patterns_result['data'] || []);
            }
            showSaveConfirmation('Pattern deleted');
        }
    }

    function handleEditFieldChange(field_name, new_value)
    {
        const updated_data = {};
        const field_keys = Object.keys(editingPatternData);
        for (const fk of field_keys)
        {
            updated_data[fk] = editingPatternData[fk];
        }
        updated_data[field_name] = new_value;
        setEditingPatternData(updated_data);
    }

    function showSaveConfirmation(message_text)
    {
        setSaveMessage(message_text);
        window.dispatchEvent(new CustomEvent('show-toast', { detail: { type: 'success', message: message_text } }));
        setTimeout(function()
        {
            setSaveMessage('');
        }, 2000);
    }

    function buildMerchantOverrideRows()
    {
        const override_rows = [];
        for (const override_item of merchantOverrides)
        {
            const item_id = override_item['id'];
            override_rows.push(
                <div key={item_id} className="override-row">
                    <div className="override-pattern">{override_item['raw_pattern']}</div>
                    <div className="override-arrow">→</div>
                    <div className="override-display-name">{override_item['display_name']}</div>
                    <button
                        className="btn-danger btn-sm"
                        onClick={function() { handleDeleteMerchantOverride(item_id); }}
                    >
                        Delete
                    </button>
                </div>
            );
        }
        return override_rows;
    }

    function buildCategoryOverrideRows()
    {
        const override_rows = [];
        for (const override_item of categoryOverrides)
        {
            const item_id = override_item['id'];
            override_rows.push(
                <div key={item_id} className="override-row">
                    <div className="override-pattern">{override_item['original_category']}</div>
                    <div className="override-arrow">→</div>
                    <div className="override-display-name">{override_item['new_category']}</div>
                    <button
                        className="btn-danger btn-sm"
                        onClick={function() { handleDeleteCategoryOverride(item_id); }}
                    >
                        Delete
                    </button>
                </div>
            );
        }
        return override_rows;
    }

    function buildPatternRows()
    {
        const pattern_rows = [];
        for (const pattern_item of patternList)
        {
            const item_id = pattern_item['id'];
            const is_editing = editingPatternId == item_id;
            const frequency_label = pattern_item['frequency_days'] == 14 ? 'Bi-weekly' : 'Monthly';
            const type_label = pattern_item['pattern_type'] == 'paycheck' ? 'Paycheck' : 'Expense';

            if (is_editing)
            {
                pattern_rows.push(
                    <div key={item_id} className="pattern-row pattern-row-editing">
                        <div className="pattern-edit-form">
                            <div className="pattern-edit-field">
                                <label className="pattern-edit-label">Description</label>
                                <input
                                    className="settings-input"
                                    type="text"
                                    value={editingPatternData['description'] || ''}
                                    onChange={function(e) { handleEditFieldChange('description', e.target.value); }}
                                />
                            </div>
                            <div className="pattern-edit-field">
                                <label className="pattern-edit-label">Override Amount ($)</label>
                                <input
                                    className="settings-input"
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={editingPatternData['override_amount'] || ''}
                                    onChange={function(e) { handleEditFieldChange('override_amount', e.target.value); }}
                                />
                            </div>
                            {pattern_item['frequency_days'] != 14 && (
                                <div className="pattern-edit-field">
                                    <label className="pattern-edit-label">Day of Month (1-31)</label>
                                    <input
                                        className="settings-input"
                                        type="number"
                                        min="1"
                                        max="31"
                                        value={editingPatternData['override_day_of_month'] || ''}
                                        onChange={function(e) { handleEditFieldChange('override_day_of_month', e.target.value); }}
                                    />
                                </div>
                            )}
                        </div>
                        <div className="pattern-edit-actions">
                            <button
                                className="btn-primary btn-sm"
                                onClick={function() { handleEditPatternSave(item_id); }}
                            >
                                Save
                            </button>
                            <button
                                className="btn-secondary btn-sm"
                                onClick={handleEditPatternCancel}
                            >
                                Cancel
                            </button>
                        </div>
                    </div>
                );
            }
            else
            {
                const effective_amount = (pattern_item['is_user_override'] && pattern_item['override_amount'] != null)
                    ? pattern_item['override_amount']
                    : pattern_item['typical_amount'];

                pattern_rows.push(
                    <div key={item_id} className="pattern-row">
                        <div className="pattern-type-badge">{type_label}</div>
                        <div className="pattern-info">
                            <div className="pattern-description">{pattern_item['description']}</div>
                            <div className="pattern-meta">
                                {frequency_label} · ${effective_amount.toFixed(2)} · {pattern_item['account_name']}
                                {pattern_item['is_user_override'] == 1 && (
                                    <span className="pattern-override-badge"> (overridden)</span>
                                )}
                            </div>
                            {pattern_item['next_projected_date'] && (
                                <div className="pattern-next-date">Next: {pattern_item['next_projected_date']}</div>
                            )}
                        </div>
                        <div className="pattern-actions">
                            <button
                                className="btn-secondary btn-sm"
                                onClick={function() { handleEditPatternStart(pattern_item); }}
                            >
                                Edit
                            </button>
                            <button
                                className="btn-danger btn-sm"
                                onClick={function() { handleDeletePattern(item_id); }}
                            >
                                Delete
                            </button>
                        </div>
                    </div>
                );
            }
        }
        return pattern_rows;
    }

    if (loadingState) return <div className="loading-indicator">Loading settings...</div>;

    const current_timeout_ms = settingsData ? parseInt(settingsData['auto_lock_timeout'] || '300000', 10) : 300000;
    const current_timeout_minutes = Math.round(current_timeout_ms / 60000);
    const current_threshold = settingsData ? parseInt(settingsData['projection_threshold'] || '500', 10) : 500;

    return (
        <div className="settings-page">
            <h1 className="page-title">Settings</h1>

            {saveMessage && (
                <div className="settings-save-message">
                    {saveMessage}
                </div>
            )}

            <div className="settings-section">
                <h2 className="settings-section-title">Security</h2>
                <div className="settings-row">
                    <div>
                        <div className="settings-label">Auto-Lock Timeout</div>
                        <div className="settings-description">Lock the app after this many minutes of inactivity</div>
                    </div>
                    <div>
                        <input
                            className="settings-input"
                            type="number"
                            min="1"
                            max="60"
                            value={current_timeout_minutes}
                            onChange={handleTimeoutChange}
                        />
                        <span style={{ marginLeft: 'var(--spacing-sm)', color: 'var(--color-text-muted)' }}>min</span>
                    </div>
                </div>
            </div>

            <div className="settings-section">
                <h2 className="settings-section-title">Projections</h2>
                <div className="settings-row">
                    <div>
                        <div className="settings-label">Low Balance Threshold</div>
                        <div className="settings-description">Show a yellow warning when projected balance drops below this amount</div>
                    </div>
                    <div>
                        <span style={{ marginRight: 'var(--spacing-xs)', color: 'var(--color-text-muted)' }}>$</span>
                        <input
                            className="settings-input"
                            type="number"
                            min="0"
                            max="100000"
                            value={current_threshold}
                            onChange={handleThresholdChange}
                        />
                    </div>
                </div>
            </div>

            <div className="settings-section">
                <h2 className="settings-section-title">Recurring Patterns</h2>
                <p className="settings-description" style={{ marginBottom: 'var(--spacing-md)' }}>
                    Auto-detected recurring income and expenses used for cash projections. Use "Re-detect Patterns" on the Projection Calendar page to refresh.
                </p>
                {patternsLoading
                    ? <div className="settings-empty-card"><p className="settings-muted-text">Loading…</p></div>
                    : patternList.length == 0
                        ? <div className="settings-empty-card">
                            <p className="settings-muted-text">No patterns detected. Go to the Projection Calendar and click "Re-detect Patterns" after syncing transactions.</p>
                          </div>
                        : <div className="patterns-list">
                            {buildPatternRows()}
                          </div>
                }
            </div>

            <div className="settings-section">
                <h2 className="settings-section-title">Merchant Overrides</h2>
                <p className="settings-description" style={{ marginBottom: 'var(--spacing-md)' }}>
                    These rules rename merchants across all transactions. Edit a merchant name on the Spending Dashboard to add a rule.
                </p>
                {overridesLoading
                    ? <div className="settings-empty-card"><p className="settings-muted-text">Loading…</p></div>
                    : merchantOverrides.length == 0
                        ? <div className="settings-empty-card">
                            <p className="settings-muted-text">No merchant overrides set. Click any merchant name on the Spending Dashboard to rename it.</p>
                          </div>
                        : <div className="overrides-list">
                            {buildMerchantOverrideRows()}
                          </div>
                }
            </div>

            <div className="settings-section">
                <h2 className="settings-section-title">Category Overrides</h2>
                <p className="settings-description" style={{ marginBottom: 'var(--spacing-md)' }}>
                    These rules re-categorize transactions. Edit a category on the Spending Dashboard to add a rule.
                </p>
                {overridesLoading
                    ? <div className="settings-empty-card"><p className="settings-muted-text">Loading…</p></div>
                    : categoryOverrides.length == 0
                        ? <div className="settings-empty-card">
                            <p className="settings-muted-text">No category overrides set. Click any category on the Spending Dashboard to reassign it.</p>
                          </div>
                        : <div className="overrides-list">
                            {buildCategoryOverrideRows()}
                          </div>
                }
            </div>
        </div>
    );
}

export default SettingsPage;
