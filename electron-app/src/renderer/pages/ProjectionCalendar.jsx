import { useState, useEffect } from "react";

const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
];

const DAY_OF_WEEK_LABELS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function getTodayString()
{
    return new Date().toISOString().slice(0, 10);
}

function getDaysInMonth(year, month)
{
    return new Date(year, month, 0).getDate();
}

function getFirstDayOfWeek(year, month)
{
    return new Date(year, month - 1, 1).getDay();
}

function formatCurrencyAmount(amount)
{
    if (amount === null || amount === undefined) return '$0.00';
    const prefix = amount < 0 ? '-$' : '$';
    return prefix + Math.abs(amount).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

function formatDateLabel(date_string)
{
    if (!date_string) return '';
    const date_obj = new Date(date_string + 'T12:00:00Z');
    return date_obj.toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC'
    });
}

function formatShortDate(date_string)
{
    if (!date_string) return '';
    const date_obj = new Date(date_string + 'T12:00:00Z');
    return date_obj.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC'
    });
}

function getAccountDisplayName(item)
{
    if (item['source_custom_name']) return item['source_custom_name'];
    const inst = item['source_institution_name'] || '';
    const acct = item['source_account_name'] || '';
    if (inst && acct) return inst + ' \u2014 ' + acct;
    return acct || inst || 'Unknown';
}

function ProjectionCalendar()
{
    const today = new Date();
    const [calendarYear, setCalendarYear] = useState(today.getFullYear());
    const [calendarMonth, setCalendarMonth] = useState(today.getMonth() + 1);
    const [selectedDate, setSelectedDate] = useState(null);
    const [projectionResult, setProjectionResult] = useState(null);
    const [calendarFlags, setCalendarFlags] = useState({});
    const [loadingState, setLoadingState] = useState(true);
    const [projectionLoading, setProjectionLoading] = useState(false);
    const [errorMessage, setErrorMessage] = useState(null);
    const [statusMessage, setStatusMessage] = useState(null);

    const [activeTab, setActiveTab] = useState('calendar');
    const [entryList, setEntryList] = useState([]);
    const [accountOptions, setAccountOptions] = useState([]);
    const [suggestions, setSuggestions] = useState([]);
    const [loadingSuggestions, setLoadingSuggestions] = useState(false);
    const [detectingPatterns, setDetectingPatterns] = useState(false);
    const [detectedPatternSuggestions, setDetectedPatternSuggestions] = useState([]);

    const [otherExpandedMap, setOtherExpandedMap] = useState({});
    const [anchorOverride, setAnchorOverride] = useState(null);

    const [showEntryForm, setShowEntryForm] = useState(false);
    const [editingEntryId, setEditingEntryId] = useState(null);
    const [formEntryType, setFormEntryType] = useState('income');
    const [formDescription, setFormDescription] = useState('');
    const [formAmount, setFormAmount] = useState('');
    const [formFrequency, setFormFrequency] = useState('monthly');
    const [formDayOfMonth, setFormDayOfMonth] = useState('');
    const [formDayOfWeek, setFormDayOfWeek] = useState('5');
    const [formAnchorDate, setFormAnchorDate] = useState('');
    const [formStartDate, setFormStartDate] = useState('');
    const [formEndDate, setFormEndDate] = useState('');
    const [formSourceAccountId, setFormSourceAccountId] = useState('');
    const [formLinkedCcId, setFormLinkedCcId] = useState('');
    const [formError, setFormError] = useState('');

    const [contextMenu, setContextMenu] = useState(null);
    const [editMode, setEditMode] = useState('series');
    const [editSingleDate, setEditSingleDate] = useState(null);
    const [editOriginalEntryId, setEditOriginalEntryId] = useState(null);



    useEffect(function()
    {
        async function initCalendar()
        {
            setLoadingState(true);
            await window.api.cleanupOrphanedOverrides();
            await loadCalendarFlags(today.getFullYear(), today.getMonth() + 1);
            await loadEntries();
            await loadAccountOptions();
            setLoadingState(false);
        }
        initCalendar();
    }, []);

    useEffect(function()
    {
        async function reloadFlags()
        {
            await loadCalendarFlags(calendarYear, calendarMonth);
        }
        reloadFlags();
    }, [calendarYear, calendarMonth]);

    async function loadCalendarFlags(year, month)
    {
        const flags_result = await window.api.getCalendarFlags(year, month);
        if (flags_result && flags_result['result'] == 'SUCCESS')
        {
            setCalendarFlags(flags_result['flags']);
        }
        else
        {
            setCalendarFlags({});
        }
    }

    async function loadEntries()
    {
        const entries_result = await window.api.getManualEntries();
        if (entries_result && entries_result['result'] == 'SUCCESS')
        {
            setEntryList(entries_result['data'] || []);
        }
    }

    async function loadAccountOptions()
    {
        const accounts_result = await window.api.getLinkedAccounts();
        if (accounts_result && accounts_result['result'] == 'SUCCESS')
        {
            setAccountOptions(accounts_result['data'] || []);
        }
    }

    async function loadSuggestions()
    {
        setLoadingSuggestions(true);
        const suggestions_result = await window.api.getEntrySuggestions();
        if (suggestions_result && suggestions_result['result'] == 'SUCCESS')
        {
            setSuggestions(suggestions_result['data'] || []);
        }
        setLoadingSuggestions(false);
    }

    async function handleRedetectPatterns()
    {
        setDetectingPatterns(true);
        setStatusMessage('Scanning transaction history for patterns...');
        const detect_result = await window.api.detectProjectionPatterns();
        if (detect_result && detect_result['result'] == 'SUCCESS')
        {
            const new_suggestions = detect_result['suggestions'] || [];
            setDetectedPatternSuggestions(new_suggestions);
            if (new_suggestions.length > 0)
            {
                setStatusMessage('Found ' + new_suggestions.length + ' new pattern(s). Click Add to save.');
            }
            if (new_suggestions.length == 0)
            {
                setStatusMessage('No new patterns found. All detected patterns are already saved.');
            }
        }
        if (detect_result && detect_result['result'] != 'SUCCESS')
        {
            setStatusMessage('Pattern detection failed: ' + (detect_result['message'] || 'unknown error'));
        }
        setDetectingPatterns(false);
    }

    async function handleAddDetectedPattern(pattern)
    {
        const save_result = await window.api.saveDetectedPattern(pattern);
        if (save_result && save_result['result'] == 'SUCCESS')
        {
            const remaining = [];
            for (const p of detectedPatternSuggestions)
            {
                if (p['pattern_type'] == pattern['pattern_type']
                    && p['account_id'] == pattern['account_id']
                    && p['description'] == pattern['description']) continue;
                remaining.push(p);
            }
            setDetectedPatternSuggestions(remaining);
            setStatusMessage('Pattern saved: ' + (pattern['description'] || 'Unknown'));
            await loadCalendarFlags();
        }
    }

    function handleDismissDetectedPattern(pattern)
    {
        const remaining = [];
        for (const p of detectedPatternSuggestions)
        {
            if (p['pattern_type'] == pattern['pattern_type']
                && p['account_id'] == pattern['account_id']
                && p['description'] == pattern['description']) continue;
            remaining.push(p);
        }
        setDetectedPatternSuggestions(remaining);
    }

    function resetForm()
    {
        setShowEntryForm(false);
        setEditingEntryId(null);
        setFormEntryType('income');
        setFormDescription('');
        setFormAmount('');
        setFormFrequency('monthly');
        setFormDayOfMonth('');
        setFormDayOfWeek('5');
        setFormAnchorDate('');
        setFormStartDate('');
        setFormEndDate('');
        setFormSourceAccountId('');
        setFormLinkedCcId('');
        setFormError('');
        setEditMode('series');
        setEditSingleDate(null);
        setEditOriginalEntryId(null);
    }

    function handleNewEntry(entry_type)
    {
        resetForm();
        setFormEntryType(entry_type);
        setShowEntryForm(true);
    }

    function handleEditEntry(entry)
    {
        setEditingEntryId(entry['id']);
        setFormEntryType(entry['entry_type']);
        setFormDescription(entry['description'] || '');
        setFormAmount(String(entry['amount'] || ''));
        setFormFrequency(entry['frequency'] || 'monthly');
        setFormDayOfMonth(entry['day_of_month'] != null ? String(entry['day_of_month']) : '');
        setFormDayOfWeek(entry['day_of_week'] != null ? String(entry['day_of_week']) : '5');
        setFormAnchorDate(entry['anchor_date'] || '');
        setFormStartDate(entry['start_date'] || '');
        setFormEndDate(entry['end_date'] || '');
        setFormSourceAccountId(entry['source_account_id'] ? String(entry['source_account_id']) : '');
        setFormLinkedCcId(entry['linked_cc_account_id'] ? String(entry['linked_cc_account_id']) : '');
        setFormError('');
        setShowEntryForm(true);
    }

    function handleAcceptSuggestion(suggestion)
    {
        resetForm();
        setFormEntryType(suggestion['entry_type']);
        setFormDescription(suggestion['description'] || '');
        setFormAmount(String(suggestion['amount'] || ''));
        setFormFrequency(suggestion['frequency'] || 'monthly');
        setFormAnchorDate(suggestion['anchor_date'] || '');
        if (suggestion['account_id']) setFormSourceAccountId(String(suggestion['account_id']));
        setShowEntryForm(true);
    }

    async function handleSaveEntry()
    {
        setFormError('');

        const parsed_amount = parseFloat(formAmount);
        if (!formDescription.trim()) { setFormError('Description is required.'); return; }
        if (isNaN(parsed_amount) || parsed_amount <= 0) { setFormError('Amount must be a positive number.'); return; }

        const entry_data = {};
        entry_data['entry_type'] = formEntryType;
        entry_data['description'] = formDescription.trim();
        entry_data['amount'] = parsed_amount;
        entry_data['frequency'] = formFrequency;
        entry_data['day_of_month'] = formDayOfMonth ? parseInt(formDayOfMonth, 10) : null;
        entry_data['day_of_week'] = (formFrequency == 'bi-weekly' || formFrequency == 'weekly') && formDayOfWeek ? parseInt(formDayOfWeek, 10) : null;
        entry_data['anchor_date'] = formAnchorDate || null;
        entry_data['start_date'] = formStartDate || null;
        entry_data['end_date'] = formEndDate || null;
        entry_data['source_account_id'] = formSourceAccountId ? parseInt(formSourceAccountId, 10) : null;
        entry_data['linked_cc_account_id'] = formLinkedCcId ? parseInt(formLinkedCcId, 10) : null;

        if (formFrequency == 'one-time' && !formAnchorDate)
        {
            setFormError('One-time entries require a date.');
            return;
        }

        let save_result = null;
        if (editMode == 'single' && editSingleDate)
        {
            const single_data = {};
            single_data['entry_type'] = entry_data['entry_type'];
            single_data['description'] = entry_data['description'];
            single_data['amount'] = entry_data['amount'];
            single_data['frequency'] = 'one-time';
            single_data['day_of_month'] = null;
            single_data['day_of_week'] = null;
            single_data['anchor_date'] = editSingleDate;
            single_data['start_date'] = null;
            single_data['end_date'] = null;
            single_data['source_account_id'] = entry_data['source_account_id'];
            single_data['linked_cc_account_id'] = entry_data['linked_cc_account_id'];

            save_result = await window.api.createManualEntry(single_data);

            if (save_result && save_result['result'] == 'SUCCESS' && editOriginalEntryId)
            {
                const skip_data = {};
                skip_data['source_type'] = 'manual_entry';
                skip_data['source_id'] = editOriginalEntryId;
                skip_data['override_type'] = 'skip_single';
                skip_data['override_date'] = editSingleDate;
                await window.api.createEventOverride(skip_data);
            }
        }
        else if (editingEntryId)
        {
            save_result = await window.api.updateManualEntry(editingEntryId, entry_data);
        }
        else
        {
            save_result = await window.api.createManualEntry(entry_data);
        }

        if (!save_result || save_result['result'] != 'SUCCESS')
        {
            setFormError('Save failed: ' + (save_result ? save_result['message'] : 'unknown error'));
            return;
        }

        resetForm();
        await loadEntries();
        await loadCalendarFlags(calendarYear, calendarMonth);

        if (selectedDate)
        {
            await handleDateClick(selectedDate);
        }
    }

    function handleEditFromLedger(entry_id)
    {
        let found_entry = null;
        for (const entry of entryList)
        {
            if (entry['id'] == entry_id)
            {
                found_entry = entry;
                break;
            }
        }
        if (!found_entry) return;
        handleEditEntry(found_entry);
    }

    async function handleDeleteEntry(entry_id)
    {
        const confirmed = window.confirm('Delete this entry?');
        if (!confirmed) return;

        await window.api.deleteManualEntry(entry_id);
        await loadEntries();
        await loadCalendarFlags(calendarYear, calendarMonth);
    }

    async function handleToggleEntry(entry_id)
    {
        await window.api.toggleManualEntry(entry_id);
        await loadEntries();
        await loadCalendarFlags(calendarYear, calendarMonth);
    }

    function handleEventContextMenu(evt, click_event)
    {
        click_event.stopPropagation();

        const is_manual = evt['source'] == 'manual' || evt['source'] == 'manual_linked_cc';
        const is_detected = evt['source'] == 'auto-detected';
        const source_type = is_manual ? 'manual_entry' : 'detected_pattern';
        const source_id = is_manual ? evt['entry_id'] : evt['pattern_id'];

        if (!source_id) return;

        const menu_rect = click_event.currentTarget.getBoundingClientRect();

        const menu_data = {};
        menu_data['evt'] = evt;
        menu_data['source_type'] = source_type;
        menu_data['source_id'] = source_id;
        menu_data['is_manual'] = is_manual;
        menu_data['is_detected'] = is_detected;
        menu_data['top'] = menu_rect.bottom;
        menu_data['left'] = menu_rect.left;
        setContextMenu(menu_data);
    }

    function closeContextMenu()
    {
        setContextMenu(null);
    }

    async function handleOpenEditForm(entry_id, evt, mode)
    {
        let target_entry = null;
        for (const entry of entryList)
        {
            if (entry['id'] == entry_id) { target_entry = entry; break; }
        }
        if (!target_entry) return;

        handleEditEntry(target_entry);

        if (mode == 'single')
        {
            setEditMode('single');
            setEditSingleDate(evt['date']);
            setEditOriginalEntryId(entry_id);
        }
        if (mode == 'series')
        {
            setEditMode('series');
        }
    }

    async function handleOverrideAction(action_type)
    {
        if (!contextMenu) return;
        const source_type = contextMenu['source_type'];
        const source_id = contextMenu['source_id'];
        const evt = contextMenu['evt'];

        if ((action_type == 'edit_single' || action_type == 'edit_series') && contextMenu['is_detected'])
        {
            resetForm();
            setFormEntryType(evt['entry_type'] == 'income' ? 'income' : 'expense');
            setFormDescription(evt['description'] || '');
            setFormAmount(String(Math.abs(evt['amount']) || ''));
            setFormFrequency('monthly');
            setFormSourceAccountId(evt['account_id'] ? String(evt['account_id']) : '');
            setEditMode(action_type == 'edit_single' ? 'single' : 'series');
            setEditSingleDate(action_type == 'edit_single' ? evt['date'] : null);
            setEditOriginalEntryId(null);
            setShowEntryForm(true);
            closeContextMenu();
            return;
        }

        if (action_type == 'edit_single' && contextMenu['is_manual'])
        {
            handleOpenEditForm(source_id, evt, 'single');
            closeContextMenu();
            return;
        }

        if (action_type == 'edit_series' && contextMenu['is_manual'])
        {
            handleOpenEditForm(source_id, evt, 'series');
            closeContextMenu();
            return;
        }

        if (action_type == 'skip_single')
        {
            const override_data = {};
            override_data['source_type'] = source_type;
            override_data['source_id'] = source_id;
            override_data['override_type'] = 'skip_single';
            override_data['override_date'] = evt['date'];
            await window.api.createEventOverride(override_data);
            closeContextMenu();
            await refreshAfterOverride();
            return;
        }

        if (action_type == 'end_future')
        {
            const override_data = {};
            override_data['source_type'] = source_type;
            override_data['source_id'] = source_id;
            override_data['override_type'] = 'end_future';
            override_data['override_date'] = evt['date'];
            await window.api.createEventOverride(override_data);
            closeContextMenu();
            await refreshAfterOverride();
            return;
        }

        if (action_type == 'delete_all')
        {
            const confirmed = window.confirm('Delete all occurrences of "' + evt['description'] + '"?');
            if (!confirmed) { closeContextMenu(); return; }

            const override_data = {};
            override_data['source_type'] = source_type;
            override_data['source_id'] = source_id;
            override_data['override_type'] = 'delete_all';
            override_data['override_date'] = evt['date'];
            await window.api.createEventOverride(override_data);
            closeContextMenu();
            await loadEntries();
            await refreshAfterOverride();
            return;
        }

        if (action_type == 'convert_to_manual')
        {
            const convert_result = await window.api.convertPatternToManualEntry(source_id);
            if (convert_result && convert_result['result'] == 'SUCCESS')
            {
                setStatusMessage('Converted "' + evt['description'] + '" to manual entry.');
            }
            closeContextMenu();
            await loadEntries();
            await refreshAfterOverride();
            return;
        }

        closeContextMenu();
    }




    async function refreshAfterOverride()
    {
        await loadCalendarFlags(calendarYear, calendarMonth);
        if (selectedDate)
        {
            await handleDateClick(selectedDate, anchorOverride);
        }
    }

    function handleAddEventFromCalendar()
    {
        resetForm();
        setFormFrequency('one-time');
        setFormAnchorDate(selectedDate);
        setShowEntryForm(true);
    }

    async function handleDateClick(date_string, custom_anchor)
    {
        setSelectedDate(date_string);
        setProjectionLoading(true);
        setProjectionResult(null);
        setErrorMessage(null);
        setOtherExpandedMap({});

        if (!custom_anchor) setAnchorOverride(null);

        const result = await window.api.calculateProjection(date_string, custom_anchor || null);
        setProjectionLoading(false);

        if (result && result['result'] == 'SUCCESS')
        {
            setProjectionResult(result);
        }
        else
        {
            setErrorMessage('Failed to calculate projection: ' + (result ? result['message'] : 'unknown error'));
        }
    }

    function handleCalendarCellClick(event)
    {
        const date_string = event.currentTarget.dataset['date'];
        const today_string = getTodayString();
        if (!date_string) return;
        handleDateClick(date_string);
    }

    function handlePrevMonth()
    {
        if (calendarMonth == 1) { setCalendarYear(calendarYear - 1); setCalendarMonth(12); }
        else { setCalendarMonth(calendarMonth - 1); }
    }

    function handleNextMonth()
    {
        if (calendarMonth == 12) { setCalendarYear(calendarYear + 1); setCalendarMonth(1); }
        else { setCalendarMonth(calendarMonth + 1); }
    }

    function buildCalendarCells()
    {
        const today_string = getTodayString();
        const start_day_of_week = getFirstDayOfWeek(calendarYear, calendarMonth);
        const days_in_month = getDaysInMonth(calendarYear, calendarMonth);
        const total_cells = Math.ceil((start_day_of_week + days_in_month) / 7) * 7;

        const cells = [];

        for (let cell_index = 0; cell_index < total_cells; cell_index++)
        {
            const day_number = cell_index - start_day_of_week + 1;
            const is_valid_day = day_number >= 1 && day_number <= days_in_month;

            if (!is_valid_day)
            {
                cells.push(<div key={'empty-' + cell_index} className="proj-cal-cell proj-cal-empty" />);
                continue;
            }

            const day_string = calendarYear + '-' +
                String(calendarMonth).padStart(2, '0') + '-' +
                String(day_number).padStart(2, '0');

            const is_today = day_string == today_string;
            const is_past = day_string < today_string;
            const is_selected = day_string == selectedDate;
            const flag_obj = calendarFlags[day_string];
            const warning_flag = flag_obj ? flag_obj['warning'] : null;
            const has_income_flag = flag_obj ? flag_obj['has_income'] : false;
            const has_expense_flag = flag_obj ? flag_obj['has_expense'] : false;

            const cell_class_parts = ['proj-cal-cell'];
            if (is_today) cell_class_parts.push('proj-cal-today');
            if (is_past) cell_class_parts.push('proj-cal-past');
            if (!is_past && !is_today) cell_class_parts.push('proj-cal-future');
            if (is_selected) cell_class_parts.push('proj-cal-selected');
            if (warning_flag == 'red') cell_class_parts.push('proj-cal-warning-red');
            if (warning_flag == 'yellow') cell_class_parts.push('proj-cal-warning-yellow');

            cells.push(
                <div
                    key={day_string}
                    className={cell_class_parts.join(' ')}
                    data-date={day_string}
                    onClick={handleCalendarCellClick}
                >
                    <span className="proj-cal-day-num">{day_number}</span>
                    <div className="proj-cal-markers">
                        {has_income_flag && <span className="proj-cal-dot proj-cal-dot-green" />}
                        {has_expense_flag && <span className="proj-cal-dot proj-cal-dot-red" />}
                        {warning_flag == 'red' && !has_expense_flag && <span className="proj-cal-dot proj-cal-dot-red" />}
                        {warning_flag == 'yellow' && !warning_flag != 'red' && <span className="proj-cal-dot proj-cal-dot-yellow" />}
                    </div>
                </div>
            );
        }

        const rows = [];
        const total_rows = total_cells / 7;
        for (let row_index = 0; row_index < total_rows; row_index++)
        {
            const row_cells = [];
            for (let col = 0; col < 7; col++)
            {
                row_cells.push(cells[row_index * 7 + col]);
            }
            rows.push(
                <div key={'row-' + row_index} className="proj-cal-row">
                    {row_cells}
                </div>
            );
        }

        return rows;
    }

    function handleToggleOtherExpanded(key)
    {
        const updated = {};
        for (const k of Object.keys(otherExpandedMap)) updated[k] = otherExpandedMap[k];
        updated[key] = !otherExpandedMap[key];
        setOtherExpandedMap(updated);
    }

    function handleAnchorChange(new_anchor)
    {
        setAnchorOverride(new_anchor);
        handleDateClick(selectedDate, new_anchor);
    }

    function buildProjectionPanel()
    {
        if (!selectedDate)
        {
            return (
                <div className="proj-panel-empty">
                    <p className="proj-panel-hint">Click any date to see actual or projected balances.</p>
                </div>
            );
        }

        if (projectionLoading)
        {
            return <div className="proj-panel-loading"><p>Calculating projection...</p></div>;
        }

        if (!projectionResult)
        {
            return <div className="proj-panel-empty"><p>No projection data available.</p></div>;
        }

        const is_past_mode = projectionResult['mode'] == 'past';
        const is_future_mode = projectionResult['mode'] == 'future';

        if (is_past_mode) return buildPastPanel();
        return buildFuturePanel();
    }

    function buildPastPanel()
    {
        const anchor_date = projectionResult['anchor_date'];

        const account_cards = [];
        for (const acct of projectionResult['accounts'])
        {
            const net_change = Math.round((acct['ending_balance'] - acct['starting_balance']) * 100) / 100;
            const net_class = net_change >= 0 ? 'proj-net-positive' : 'proj-net-negative';
            account_cards.push(
                <div key={acct['account_id']} className="proj-account-card">
                    <span className="proj-account-name">{acct['display_name']}</span>
                    <div className="proj-account-balance-grid">
                        <div className="proj-balance-line">
                            <span className="proj-balance-label">Starting ({formatShortDate(anchor_date)})</span>
                            <span className="proj-balance-value">{formatCurrencyAmount(acct['starting_balance'])}</span>
                        </div>
                        <div className="proj-balance-line">
                            <span className="proj-balance-label">Ending ({formatShortDate(selectedDate)})</span>
                            <span className="proj-balance-value">{formatCurrencyAmount(acct['ending_balance'])}</span>
                        </div>
                        <div className="proj-balance-line">
                            <span className="proj-balance-label">Net change</span>
                            <span className={'proj-balance-value ' + net_class}>
                                {net_change >= 0 ? '+' : ''}{formatCurrencyAmount(net_change)}
                            </span>
                        </div>
                    </div>
                </div>
            );
        }

        const recurring_rows = [];
        const other_rows = [];

        for (let i = 0; i < projectionResult['ledger'].length; i++)
        {
            const evt = projectionResult['ledger'][i];
            if (evt['type'] == 'recurring') recurring_rows.push(evt);
            if (evt['type'] == 'other') other_rows.push(evt);
        }

        const ledger_elements = [];
        for (let i = 0; i < recurring_rows.length; i++)
        {
            const evt = recurring_rows[i];
            const is_income = evt['entry_type'] == 'income';
            const amount_class = is_income ? 'proj-evt-amount-pos' : 'proj-evt-amount-neg';

            ledger_elements.push(
                <tr key={'r-' + i} className="proj-ledger-row">
                    <td className="proj-ledger-date">{formatShortDate(evt['date'])}</td>
                    <td className="proj-ledger-desc">{evt['description']}</td>
                    <td className="proj-ledger-account">{evt['account_display_name']}</td>
                    <td className={'proj-ledger-amount ' + amount_class}>{formatCurrencyAmount(evt['amount'])}</td>
                    <td className="proj-ledger-balance">{formatCurrencyAmount(evt['running_balance'])}</td>
                </tr>
            );
        }

        for (let i = 0; i < other_rows.length; i++)
        {
            const evt = other_rows[i];
            const other_key = 'other-' + evt['account_id'];
            const is_expanded = otherExpandedMap[other_key] == true;
            const is_income = evt['amount'] >= 0;
            const amount_class = is_income ? 'proj-evt-amount-pos' : 'proj-evt-amount-neg';

            ledger_elements.push(
                <tr key={other_key} className="proj-ledger-row proj-other-row" onClick={function() { handleToggleOtherExpanded(other_key); }}>
                    <td className="proj-ledger-date">{'\u2014'}</td>
                    <td className="proj-ledger-desc">
                        <span className="proj-other-toggle">{is_expanded ? '\u25BC' : '\u25B6'}</span>
                        {' '}{evt['description']}
                    </td>
                    <td className="proj-ledger-account">{evt['account_display_name']}</td>
                    <td className={'proj-ledger-amount ' + amount_class}>{formatCurrencyAmount(evt['amount'])}</td>
                    <td className="proj-ledger-balance">{formatCurrencyAmount(evt['running_balance'])}</td>
                </tr>
            );

            if (is_expanded && evt['other_details'])
            {
                for (let j = 0; j < evt['other_details'].length; j++)
                {
                    const detail = evt['other_details'][j];
                    const detail_income = detail['amount'] < 0;
                    const detail_class = detail_income ? 'proj-evt-amount-pos' : 'proj-evt-amount-neg';
                    const display_amount = detail['amount'] < 0 ? -detail['amount'] : -detail['amount'];

                    ledger_elements.push(
                        <tr key={other_key + '-d-' + j} className="proj-ledger-row proj-other-detail-row">
                            <td className="proj-ledger-date">{formatShortDate(detail['date'])}</td>
                            <td className="proj-ledger-desc proj-other-detail-desc">{detail['description']}</td>
                            <td className="proj-ledger-account">{evt['account_display_name']}</td>
                            <td className={'proj-ledger-amount ' + detail_class}>{formatCurrencyAmount(detail['display_amount'] != null ? detail['display_amount'] : -detail['amount'])}</td>
                            <td className="proj-ledger-balance">{'\u2014'}</td>
                        </tr>
                    );
                }
            }
        }

        return (
            <div className="proj-panel-content">
                <div className="proj-panel-header">
                    <h3 className="proj-panel-title">{formatDateLabel(selectedDate)}</h3>
                    <span className="proj-mode-badge proj-mode-actual">Actual</span>
                </div>

                <div className="proj-accounts-section">
                    <h4 className="proj-section-label">Account Balances</h4>
                    {account_cards.length == 0
                        ? <p className="proj-no-data">No checking accounts found.</p>
                        : account_cards
                    }
                </div>

                {ledger_elements.length > 0 && (
                    <div className="proj-ledger-section">
                        <h4 className="proj-section-label">Transaction Ledger</h4>
                        <div className="proj-ledger-wrapper">
                            <table className="proj-ledger-table">
                                <thead>
                                    <tr>
                                        <th>Date</th>
                                        <th>Description</th>
                                        <th>Account</th>
                                        <th>Amount</th>
                                        <th>Balance</th>
                                    </tr>
                                </thead>
                                <tbody>{ledger_elements}</tbody>
                            </table>
                        </div>
                    </div>
                )}

                {ledger_elements.length == 0 && (
                    <div className="proj-no-data">
                        <p>No transactions found for this period.</p>
                    </div>
                )}

                <div className="proj-anchor-control">
                    <label className="proj-anchor-label">Anchor date:</label>
                    <input
                        className="proj-anchor-input"
                        type="date"
                        value={anchorOverride || anchor_date}
                        max={selectedDate}
                        onChange={function(e) { handleAnchorChange(e.target.value); }}
                    />
                </div>
            </div>
        );
    }

    function buildFuturePanel()
    {
        const account_cards = [];
        for (const acct of projectionResult['accounts'])
        {
            const net_change = Math.round((acct['ending_balance'] - acct['starting_balance']) * 100) / 100;
            const net_class = net_change >= 0 ? 'proj-net-positive' : 'proj-net-negative';
            const flag_class = acct['flag'] == 'red' ? ' proj-account-flag-red' : (acct['flag'] == 'yellow' ? ' proj-account-flag-yellow' : '');

            account_cards.push(
                <div key={acct['account_id']} className={'proj-account-card' + flag_class}>
                    <span className="proj-account-name">{acct['display_name']}</span>
                    <div className="proj-account-balance-grid">
                        <div className="proj-balance-line">
                            <span className="proj-balance-label">Current</span>
                            <span className="proj-balance-value">{formatCurrencyAmount(acct['starting_balance'])}</span>
                        </div>
                        <div className="proj-balance-line">
                            <span className="proj-balance-label">Projected ({formatShortDate(selectedDate)})</span>
                            <span className="proj-balance-value">{formatCurrencyAmount(acct['ending_balance'])}</span>
                        </div>
                        <div className="proj-balance-line">
                            <span className="proj-balance-label">Net change</span>
                            <span className={'proj-balance-value ' + net_class}>
                                {net_change >= 0 ? '+' : ''}{formatCurrencyAmount(net_change)}
                            </span>
                        </div>
                    </div>
                    {acct['flag'] != 'none' && acct['flag_message'] && (
                        <div className={'proj-account-flag-msg proj-account-flag-msg-' + acct['flag']}>
                            {acct['flag_message']}
                        </div>
                    )}
                </div>
            );
        }

        const warning_rows = [];
        const seen_warning_keys = {};
        for (const warning of projectionResult['warnings'])
        {
            const warning_key = warning['type'] + '|' + warning['account_id'] + '|' + warning['date'];
            if (seen_warning_keys[warning_key]) continue;
            seen_warning_keys[warning_key] = true;

            const warning_class = warning['type'] == 'red' ? 'proj-warning-red' : 'proj-warning-yellow';
            const warning_label = warning['type'] == 'red' ? 'Overdraft risk' : 'Low balance';
            warning_rows.push(
                <div key={warning_key} className={'proj-warning-item ' + warning_class}>
                    {warning_label}: {warning['account']} drops to {formatCurrencyAmount(warning['balance'])} on {formatShortDate(warning['date'])}
                </div>
            );
        }

        const event_rows = [];
        for (let i = 0; i < projectionResult['ledger'].length; i++)
        {
            const evt = projectionResult['ledger'][i];
            const is_income = evt['entry_type'] == 'income';
            const amount_class = is_income ? 'proj-evt-amount-pos' : 'proj-evt-amount-neg';

            let source_text = 'Manual';
            let source_badge_class = 'proj-source-badge proj-source-manual';
            if (evt['source'] == 'auto-detected')
            {
                source_text = 'Estimated';
                source_badge_class = 'proj-source-badge proj-source-auto';
            }
            if (evt['source'] == 'manual_linked_cc')
            {
                source_text = 'Manual';
                source_badge_class = 'proj-source-badge proj-source-manual';
            }

            const has_source_id = (evt['entry_id'] != null || evt['pattern_id'] != null);
            const is_clickable = has_source_id;
            const row_class = 'proj-ledger-row' + (is_clickable ? ' proj-ledger-row-editable' : '');

            const is_warning_row = evt['running_balance'] != null && evt['running_balance'] < 0;
            const is_low_row = evt['running_balance'] != null && evt['running_balance'] >= 0 && evt['running_balance'] < (projectionResult['projection_threshold'] || 500);
            const row_warning_class = is_warning_row ? ' proj-ledger-row-red' : (is_low_row ? ' proj-ledger-row-yellow' : '');

            const row_index = i;
            event_rows.push(
                <tr
                    key={i}
                    className={row_class + row_warning_class}
                    onClick={is_clickable ? function(e) { handleEventContextMenu(evt, e); } : undefined}
                    title={is_clickable ? 'Click for options' : undefined}
                >
                    <td className="proj-ledger-date">{formatShortDate(evt['date'])}</td>
                    <td className="proj-ledger-desc">{evt['description']}{is_clickable && <span className="proj-ledger-edit-hint"> {'\u2699'}</span>}</td>
                    <td className="proj-ledger-account">{evt['account_display_name']}</td>
                    <td className={'proj-ledger-amount ' + amount_class}>{formatCurrencyAmount(evt['amount'])}</td>
                    <td className="proj-ledger-balance">{formatCurrencyAmount(evt['running_balance'])}</td>
                    <td><span className={source_badge_class}>{source_text}</span></td>
                </tr>
            );
        }

        return (
            <div className="proj-panel-content">
                <div className="proj-panel-header">
                    <h3 className="proj-panel-title">{formatDateLabel(selectedDate)}</h3>
                    <span className="proj-mode-badge proj-mode-projected">Projected</span>
                </div>

                {warning_rows.length > 0 && <div className="proj-warnings-section">{warning_rows}</div>}

                <div className="proj-accounts-section">
                    <h4 className="proj-section-label">Projected Account Balances</h4>
                    {account_cards.length == 0
                        ? <p className="proj-no-data">No checking accounts found.</p>
                        : account_cards
                    }
                </div>

                {event_rows.length > 0 && (
                    <div className="proj-ledger-section">
                        <h4 className="proj-section-label">Event Ledger</h4>
                        <div className="proj-ledger-wrapper">
                            <table className="proj-ledger-table">
                                <thead>
                                    <tr>
                                        <th>Date</th>
                                        <th>Description</th>
                                        <th>Account</th>
                                        <th>Amount</th>
                                        <th>Balance</th>
                                        <th>Source</th>
                                    </tr>
                                </thead>
                                <tbody>{event_rows}</tbody>
                            </table>
                        </div>
                    </div>
                )}

                {event_rows.length == 0 && (
                    <div className="proj-no-data">
                        <p>No events projected for this period.</p>
                        <button className="btn-primary proj-add-event-btn" onClick={handleAddEventFromCalendar}>+ Add Event on {formatShortDate(selectedDate)}</button>
                    </div>
                )}

                {event_rows.length > 0 && (
                    <div className="proj-add-event-row">
                        <button className="btn-sm btn-secondary" onClick={handleAddEventFromCalendar}>+ Add Event</button>
                    </div>
                )}

                <div className="proj-anchor-control">
                    <label className="proj-anchor-label">Start from:</label>
                    <input
                        className="proj-anchor-input"
                        type="date"
                        value={anchorOverride || (projectionResult['anchor_date'] || '')}
                        min={getTodayString()}
                        max={selectedDate}
                        onChange={function(e) { handleAnchorChange(e.target.value); }}
                    />
                </div>
            </div>
        );
    }

    function buildEntryForm()
    {
        const checking_options = [];
        const cc_options = [];
        for (const acct of accountOptions)
        {
            const acct_type = acct['account_type'] || '';
            const display = (acct['custom_display_name'] || (acct['institution_name'] + ' \u2014 ' + acct['account_name']));
            if (acct_type == 'checking' || acct_type == 'depository' || acct_type == 'savings')
            {
                checking_options.push(<option key={acct['id']} value={acct['id']}>{display}</option>);
            }
            if (acct_type == 'credit card' || acct_type == 'credit')
            {
                cc_options.push(<option key={acct['id']} value={acct['id']}>{display}</option>);
            }
        }

        const is_biweekly_or_weekly = formFrequency == 'bi-weekly' || formFrequency == 'weekly';
        const is_monthly_or_yearly = formFrequency == 'monthly' || formFrequency == 'yearly';
        const is_one_time = formFrequency == 'one-time';

        return (
            <div className="me-form-overlay">
                <div className="me-form-card">
                    <h3 className="me-form-title">{editMode == 'single' ? 'Edit This Occurrence' : (editingEntryId ? 'Edit Series' : 'New ' + formEntryType.charAt(0).toUpperCase() + formEntryType.slice(1) + ' Entry')}</h3>
                    {editMode == 'single' && editSingleDate && (
                        <p className="me-form-hint" style={{marginBottom: '12px'}}>Changes apply only to {formatShortDate(editSingleDate)}. The rest of the series stays unchanged.</p>
                    )}

                    {formError && <div className="me-form-error">{formError}</div>}

                    <div className="me-form-row">
                        <label className="me-form-label">Type</label>
                        <select className="me-form-select" value={formEntryType} onChange={function(e) { setFormEntryType(e.target.value); }}>
                            <option value="income">Income</option>
                            <option value="expense">Expense</option>
                        </select>
                    </div>

                    <div className="me-form-row">
                        <label className="me-form-label">Description</label>
                        <input className="me-form-input" type="text" value={formDescription} placeholder="e.g. Paycheck, Rent, Netflix" onChange={function(e) { setFormDescription(e.target.value); }} />
                    </div>

                    <div className="me-form-row">
                        <label className="me-form-label">Amount ($)</label>
                        <input className="me-form-input" type="number" step="0.01" min="0" value={formAmount} placeholder="0.00" onChange={function(e) { setFormAmount(e.target.value); }} />
                    </div>

                    <div className="me-form-row">
                        <label className="me-form-label">Frequency</label>
                        <select className="me-form-select" value={formFrequency} onChange={function(e) { setFormFrequency(e.target.value); }}>
                            <option value="one-time">One-time</option>
                            <option value="weekly">Weekly</option>
                            <option value="bi-weekly">Bi-weekly</option>
                            <option value="monthly">Monthly</option>
                            <option value="yearly">Yearly</option>
                        </select>
                    </div>

                    {is_biweekly_or_weekly && (
                        <div className="me-form-row">
                            <label className="me-form-label">Day of Week</label>
                            <select className="me-form-select" value={formDayOfWeek} onChange={function(e) { setFormDayOfWeek(e.target.value); }}>
                                <option value="0">Sunday</option>
                                <option value="1">Monday</option>
                                <option value="2">Tuesday</option>
                                <option value="3">Wednesday</option>
                                <option value="4">Thursday</option>
                                <option value="5">Friday</option>
                                <option value="6">Saturday</option>
                            </select>
                        </div>
                    )}

                    {is_biweekly_or_weekly && (
                        <div className="me-form-row">
                            <label className="me-form-label">Next Occurrence</label>
                            <input className="me-form-input" type="date" value={formAnchorDate} onChange={function(e) { setFormAnchorDate(e.target.value); }} />
                        </div>
                    )}

                    {is_monthly_or_yearly && (
                        <div className="me-form-row">
                            <label className="me-form-label">Day of Month</label>
                            <input className="me-form-input" type="number" min="1" max="31" value={formDayOfMonth} placeholder="1-31" onChange={function(e) { setFormDayOfMonth(e.target.value); }} />
                        </div>
                    )}

                    {is_one_time && (
                        <div className="me-form-row">
                            <label className="me-form-label">Date</label>
                            <input className="me-form-input" type="date" value={formAnchorDate} onChange={function(e) { setFormAnchorDate(e.target.value); }} />
                        </div>
                    )}

                    <div className="me-form-row">
                        <label className="me-form-label">Checking Account</label>
                        <select className="me-form-select" value={formSourceAccountId} onChange={function(e) { setFormSourceAccountId(e.target.value); }}>
                            <option value="">-- Select Account --</option>
                            {checking_options}
                        </select>
                    </div>

                    {formEntryType == 'expense' && (
                        <div className="me-form-row">
                            <label className="me-form-label">Linked Credit Card (optional)</label>
                            <select className="me-form-select" value={formLinkedCcId} onChange={function(e) { setFormLinkedCcId(e.target.value); }}>
                                <option value="">-- None (fixed amount) --</option>
                                {cc_options}
                            </select>
                            <span className="me-form-hint">If linked, projection will use actual/avg statement balance instead of the fixed amount above.</span>
                        </div>
                    )}

                    <div className="me-form-row">
                        <label className="me-form-label">End Date (optional)</label>
                        <input className="me-form-input" type="date" value={formEndDate} onChange={function(e) { setFormEndDate(e.target.value); }} />
                        <span className="me-form-hint">Leave blank for ongoing entries.</span>
                    </div>

                    <div className="me-form-actions">
                        <button className="btn-primary" onClick={handleSaveEntry}>{editingEntryId ? 'Update' : 'Add Entry'}</button>
                        <button className="btn-secondary" onClick={resetForm}>Cancel</button>
                    </div>
                </div>
            </div>
        );
    }

    function buildEntriesTab()
    {
        const income_entries = [];
        const expense_entries = [];

        for (const entry of entryList)
        {
            if (entry['entry_type'] == 'income') income_entries.push(entry);
            if (entry['entry_type'] == 'expense') expense_entries.push(entry);
        }

        function buildEntryRow(entry)
        {
            const freq_label = entry['frequency'] || '';
            const is_active = entry['is_active'] == 1;
            const row_class = 'me-entry-row' + (is_active ? '' : ' me-entry-inactive');

            let schedule_info = freq_label;
            if (entry['frequency'] == 'monthly' && entry['day_of_month'])
            {
                schedule_info = 'Monthly on the ' + entry['day_of_month'] + ordinalSuffix(entry['day_of_month']);
            }
            if ((entry['frequency'] == 'bi-weekly' || entry['frequency'] == 'weekly') && entry['day_of_week'] != null)
            {
                schedule_info = (entry['frequency'] == 'bi-weekly' ? 'Every other ' : 'Every ') + DAY_OF_WEEK_LABELS[entry['day_of_week']];
            }
            if (entry['frequency'] == 'one-time')
            {
                schedule_info = 'One-time' + (entry['anchor_date'] ? ' on ' + formatShortDate(entry['anchor_date']) : '');
            }

            const source_display = getAccountDisplayName(entry);

            return (
                <div key={entry['id']} className={row_class}>
                    <div className="me-entry-main">
                        <span className="me-entry-desc">{entry['description']}</span>
                        <span className="me-entry-amount">{formatCurrencyAmount(entry['amount'])}</span>
                    </div>
                    <div className="me-entry-meta">
                        <span className="me-entry-schedule">{schedule_info}</span>
                        <span className="me-entry-account">{source_display}</span>
                        {entry['linked_cc_account_id'] && <span className="me-entry-cc-linked">CC-linked</span>}
                        {!is_active && <span className="me-entry-paused">Paused</span>}
                    </div>
                    <div className="me-entry-actions">
                        <button className="btn-sm btn-secondary" onClick={function() { handleEditEntry(entry); }}>Edit</button>
                        <button className="btn-sm btn-secondary" onClick={function() { handleToggleEntry(entry['id']); }}>{is_active ? 'Pause' : 'Resume'}</button>
                        <button className="btn-sm btn-danger" onClick={function() { handleDeleteEntry(entry['id']); }}>Delete</button>
                    </div>
                </div>
            );
        }

        const income_row_elements = [];
        for (const entry of income_entries) { income_row_elements.push(buildEntryRow(entry)); }

        const expense_row_elements = [];
        for (const entry of expense_entries) { expense_row_elements.push(buildEntryRow(entry)); }

        const suggestion_elements = [];
        for (let i = 0; i < suggestions.length; i++)
        {
            const sug = suggestions[i];
            suggestion_elements.push(
                <div key={i} className="me-suggestion-row">
                    <span className="me-suggestion-type">{sug['entry_type']}</span>
                    <span className="me-suggestion-desc">{sug['description']}</span>
                    <span className="me-suggestion-amount">{formatCurrencyAmount(sug['amount'])}</span>
                    <span className="me-suggestion-freq">{sug['frequency']}</span>
                    <button className="btn-sm btn-primary" onClick={function() { handleAcceptSuggestion(sug); }}>Add</button>
                </div>
            );
        }

        function buildDetectedPatternRows()
        {
            const pattern_row_elements = [];
            for (let i = 0; i < detectedPatternSuggestions.length; i++)
            {
                const pat = detectedPatternSuggestions[i];
                const type_label = pat['pattern_type'] == 'paycheck' ? 'Income' : 'Expense';
                const freq_label = pat['frequency_days'] == 14 ? 'Bi-weekly' : 'Monthly';
                pattern_row_elements.push(
                    <div key={'dp-' + i} className="me-suggestion-row">
                        <span className="me-suggestion-type">{type_label}</span>
                        <span className="me-suggestion-desc">{pat['description']}</span>
                        <span className="me-suggestion-amount">{formatCurrencyAmount(pat['typical_amount'])}</span>
                        <span className="me-suggestion-freq">{freq_label}</span>
                        <button className="btn-sm btn-primary" onClick={function() { handleAddDetectedPattern(pat); }}>Add</button>
                        <button className="btn-sm btn-secondary" onClick={function() { handleDismissDetectedPattern(pat); }}>Dismiss</button>
                    </div>
                );
            }
            return pattern_row_elements;
        }

        return (
            <div className="me-entries-section">
                <div className="me-toolbar">
                    <button className="btn-primary" onClick={function() { handleNewEntry('income'); }}>+ Add Income</button>
                    <button className="btn-primary" onClick={function() { handleNewEntry('expense'); }}>+ Add Expense</button>
                    <button className="btn-secondary" onClick={loadSuggestions} disabled={loadingSuggestions}>
                        {loadingSuggestions ? 'Loading...' : 'Show Suggestions'}
                    </button>
                    <button className="btn-secondary" onClick={handleRedetectPatterns} disabled={detectingPatterns}>
                        {detectingPatterns ? 'Detecting...' : 'Re-detect Patterns'}
                    </button>
                </div>

                {suggestion_elements.length > 0 && (
                    <div className="me-suggestions-panel">
                        <h4 className="me-section-title">Suggested Entries (auto-detected from transaction history)</h4>
                        {suggestion_elements}
                    </div>
                )}

                {detectedPatternSuggestions.length > 0 && (
                    <div className="me-suggestions-panel">
                        <h4 className="me-section-title">Detected Patterns (click Add to save to Settings)</h4>
                        {buildDetectedPatternRows()}
                    </div>
                )}

                <div className="me-entries-list">
                    <h4 className="me-section-title">Income ({income_entries.length})</h4>
                    {income_row_elements.length == 0
                        ? <p className="me-empty-text">No income entries yet. Add your paycheck or other income sources.</p>
                        : income_row_elements
                    }
                </div>

                <div className="me-entries-list">
                    <h4 className="me-section-title">Expenses ({expense_entries.length})</h4>
                    {expense_row_elements.length == 0
                        ? <p className="me-empty-text">No expense entries yet. Add recurring bills, CC payments, or one-time expenses.</p>
                        : expense_row_elements
                    }
                </div>

            </div>
        );
    }

    function ordinalSuffix(n)
    {
        const s = ['th', 'st', 'nd', 'rd'];
        const v = n % 100;
        return (s[(v - 20) % 10] || s[v] || s[0]);
    }

    if (loadingState)
    {
        return <div className="projection-calendar"><div className="loading-indicator">Loading...</div></div>;
    }

    const calendar_rows = buildCalendarCells();

    return (
        <div className="projection-calendar">
            <div className="proj-header-row">
                <h2 className="proj-page-title">Cash Projection</h2>
                <div className="proj-tab-bar">
                    <button className={'proj-tab-btn' + (activeTab == 'calendar' ? ' proj-tab-active' : '')} onClick={function() { setActiveTab('calendar'); }}>Calendar</button>
                    <button className={'proj-tab-btn' + (activeTab == 'entries' ? ' proj-tab-active' : '')} onClick={function() { setActiveTab('entries'); }}>Manage Entries</button>
                </div>
            </div>

            {statusMessage && <div className="proj-status-message">{statusMessage}</div>}
            {errorMessage && <div className="proj-error-message">{errorMessage}</div>}

            {showEntryForm && buildEntryForm()}

            {contextMenu && (
                <div className="proj-ctx-overlay" onClick={closeContextMenu}>
                    <div className="proj-ctx-menu" style={{top: contextMenu['top'] + 'px', left: contextMenu['left'] + 'px'}} onClick={function(e) { e.stopPropagation(); }}>
                        <div className="proj-ctx-header">{contextMenu['evt']['description']}</div>
                        <div className="proj-ctx-subheader">{formatShortDate(contextMenu['evt']['date'])} &middot; {formatCurrencyAmount(contextMenu['evt']['amount'])}</div>
                        <button className="proj-ctx-item" onClick={function() { handleOverrideAction('edit_single'); }}>Edit this occurrence</button>
                        <button className="proj-ctx-item" onClick={function() { handleOverrideAction('edit_series'); }}>Edit series</button>
                        <div className="proj-ctx-divider" />
                        <button className="proj-ctx-item proj-ctx-danger" onClick={function() { handleOverrideAction('skip_single'); }}>Skip this occurrence</button>
                        <button className="proj-ctx-item proj-ctx-danger" onClick={function() { handleOverrideAction('end_future'); }}>Stop after this date</button>
                        <button className="proj-ctx-item proj-ctx-danger" onClick={function() { handleOverrideAction('delete_all'); }}>Delete all occurrences</button>
                    </div>
                </div>
            )}




            {activeTab == 'calendar' && (
                <div className="proj-main-layout">
                    <div className="proj-calendar-section">
                        <div className="proj-cal-nav">
                            <button className="proj-cal-nav-btn" onClick={handlePrevMonth}>{'\u2039'}</button>
                            <span className="proj-cal-month-label">{MONTH_NAMES[calendarMonth - 1]} {calendarYear}</span>
                            <button className="proj-cal-nav-btn" onClick={handleNextMonth}>{'\u203A'}</button>
                        </div>

                        <div className="proj-cal-grid">
                            <div className="proj-cal-row proj-cal-header-row">
                                <div className="proj-cal-header-cell">Sun</div>
                                <div className="proj-cal-header-cell">Mon</div>
                                <div className="proj-cal-header-cell">Tue</div>
                                <div className="proj-cal-header-cell">Wed</div>
                                <div className="proj-cal-header-cell">Thu</div>
                                <div className="proj-cal-header-cell">Fri</div>
                                <div className="proj-cal-header-cell">Sat</div>
                            </div>
                            {calendar_rows}
                        </div>

                        <div className="proj-cal-legend">
                            <span className="proj-legend-item"><span className="proj-cal-dot proj-cal-dot-green" /> Income</span>
                            <span className="proj-legend-item"><span className="proj-cal-dot proj-cal-dot-red" /> Expense</span>
                            <span className="proj-legend-item"><span className="proj-cal-dot proj-cal-dot-yellow" /> Low balance</span>
                        </div>
                    </div>

                    <div className="proj-projection-panel">
                        {buildProjectionPanel()}
                    </div>
                </div>
            )}

            {activeTab == 'entries' && buildEntriesTab()}
        </div>
    );
}

export default ProjectionCalendar;
