import { useState, useEffect } from "react";

const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
];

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
    const [detectingPatterns, setDetectingPatterns] = useState(false);
    const [errorMessage, setErrorMessage] = useState(null);
    const [patternCount, setPatternCount] = useState(0);
    const [statusMessage, setStatusMessage] = useState(null);

    useEffect(function()
    {
        async function initCalendar()
        {
            setLoadingState(true);
            await loadPatternCount();
            await loadCalendarFlags(today.getFullYear(), today.getMonth() + 1);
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

    async function loadPatternCount()
    {
        const patterns_result = await window.api.getProjectionPatterns();
        if (patterns_result && patterns_result['result'] == 'SUCCESS')
        {
            setPatternCount(patterns_result['data'].length);
        }
    }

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

    async function handleDetectPatterns()
    {
        setDetectingPatterns(true);
        setStatusMessage(null);
        setErrorMessage(null);
        const detect_result = await window.api.detectProjectionPatterns();
        setDetectingPatterns(false);

        if (detect_result && detect_result['result'] == 'SUCCESS')
        {
            setStatusMessage('Detection complete: ' + detect_result['patterns_found'] + ' pattern(s) found.');
            await loadPatternCount();
            await loadCalendarFlags(calendarYear, calendarMonth);
        }
        else
        {
            setErrorMessage('Detection failed: ' + (detect_result ? detect_result['message'] : 'unknown error'));
        }
    }

    async function handleDateClick(date_string)
    {
        setSelectedDate(date_string);
        setProjectionLoading(true);
        setProjectionResult(null);
        setErrorMessage(null);

        const result = await window.api.calculateProjection(date_string);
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
        if (!date_string || date_string <= today_string) return;
        handleDateClick(date_string);
    }

    function handlePrevMonth()
    {
        if (calendarMonth == 1)
        {
            setCalendarYear(calendarYear - 1);
            setCalendarMonth(12);
        }
        else
        {
            setCalendarMonth(calendarMonth - 1);
        }
    }

    function handleNextMonth()
    {
        if (calendarMonth == 12)
        {
            setCalendarYear(calendarYear + 1);
            setCalendarMonth(1);
        }
        else
        {
            setCalendarMonth(calendarMonth + 1);
        }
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
            const flag = calendarFlags[day_string];

            const cell_class_parts = ['proj-cal-cell'];
            if (is_today) cell_class_parts.push('proj-cal-today');
            if (is_past) cell_class_parts.push('proj-cal-past');
            if (!is_past && !is_today) cell_class_parts.push('proj-cal-future');
            if (is_selected) cell_class_parts.push('proj-cal-selected');

            cells.push(
                <div
                    key={day_string}
                    className={cell_class_parts.join(' ')}
                    data-date={day_string}
                    onClick={(!is_past && !is_today) ? handleCalendarCellClick : undefined}
                >
                    <span className="proj-cal-day-num">{day_number}</span>
                    {flag == 'red' && <span className="proj-cal-dot proj-cal-dot-red" />}
                    {flag == 'yellow' && !flag != 'red' && <span className="proj-cal-dot proj-cal-dot-yellow" />}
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

    function buildProjectionPanel()
    {
        if (!selectedDate)
        {
            return (
                <div className="proj-panel-empty">
                    <p className="proj-panel-hint">Click a future date on the calendar to see projected balances.</p>
                    {patternCount == 0 && (
                        <p className="proj-panel-hint-sub">No recurring patterns detected. Click "Re-detect Patterns" after syncing transactions.</p>
                    )}
                </div>
            );
        }

        if (projectionLoading)
        {
            return (
                <div className="proj-panel-loading">
                    <p>Calculating projection...</p>
                </div>
            );
        }

        if (!projectionResult)
        {
            return (
                <div className="proj-panel-empty">
                    <p>No projection data available.</p>
                </div>
            );
        }

        const account_balance_rows = [];
        for (const acct_balance of projectionResult['account_balances'])
        {
            const delta = acct_balance['projected_balance'] - acct_balance['current_balance'];
            const delta_class = delta >= 0 ? 'proj-balance-delta-pos' : 'proj-balance-delta-neg';
            account_balance_rows.push(
                <div key={acct_balance['account_id']} className="proj-account-row">
                    <span className="proj-account-name">{acct_balance['account_name']}</span>
                    <div className="proj-account-balances">
                        <span className="proj-account-current">{formatCurrencyAmount(acct_balance['current_balance'])}</span>
                        <span className="proj-account-arrow">→</span>
                        <span className="proj-account-projected">{formatCurrencyAmount(acct_balance['projected_balance'])}</span>
                        <span className={'proj-balance-delta ' + delta_class}>
                            ({delta >= 0 ? '+' : ''}{formatCurrencyAmount(delta)})
                        </span>
                    </div>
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
                    {warning_label}: {warning['account_name']} drops to {formatCurrencyAmount(warning['projected_balance'])} on {formatShortDate(warning['date'])}
                </div>
            );
        }

        const event_rows = [];
        for (let i = 0; i < projectionResult['events'].length; i++)
        {
            const evt = projectionResult['events'][i];
            const is_paycheck = evt['pattern_type'] == 'paycheck';
            const amount_display = is_paycheck
                ? '+' + formatCurrencyAmount(evt['amount'])
                : '-' + formatCurrencyAmount(evt['amount']);
            const amount_class = is_paycheck ? 'proj-evt-amount-pos' : 'proj-evt-amount-neg';

            event_rows.push(
                <tr key={i} className="proj-ledger-row">
                    <td className="proj-ledger-date">{formatShortDate(evt['date'])}</td>
                    <td className="proj-ledger-desc">{evt['description']}</td>
                    <td className="proj-ledger-account">{evt['account_name']}</td>
                    <td className={'proj-ledger-amount ' + amount_class}>{amount_display}</td>
                    <td className="proj-ledger-balance">{formatCurrencyAmount(evt['running_balance'])}</td>
                    <td className="proj-ledger-label">{evt['label']}</td>
                </tr>
            );
        }

        return (
            <div className="proj-panel-content">
                <h3 className="proj-panel-title">Projection for {formatDateLabel(selectedDate)}</h3>

                {warning_rows.length > 0 && (
                    <div className="proj-warnings-section">
                        {warning_rows}
                    </div>
                )}

                <div className="proj-accounts-section">
                    <h4 className="proj-section-label">Projected Account Balances</h4>
                    {account_balance_rows.length == 0
                        ? <p className="proj-no-data">No checking accounts found.</p>
                        : account_balance_rows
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
                                        <th>Type</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {event_rows}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {event_rows.length == 0 && (
                    <div className="proj-no-data">
                        <p>No recurring events projected between today and {formatDateLabel(selectedDate)}.</p>
                    </div>
                )}
            </div>
        );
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
                <div className="proj-detect-section">
                    {patternCount > 0
                        ? <span className="proj-pattern-count">{patternCount} pattern(s) detected</span>
                        : <span className="proj-pattern-count proj-pattern-none">No patterns detected</span>
                    }
                    <button
                        className="proj-detect-btn"
                        onClick={handleDetectPatterns}
                        disabled={detectingPatterns}
                    >
                        {detectingPatterns ? 'Detecting...' : 'Re-detect Patterns'}
                    </button>
                </div>
            </div>

            {statusMessage && (
                <div className="proj-status-message">{statusMessage}</div>
            )}

            {errorMessage && (
                <div className="proj-error-message">{errorMessage}</div>
            )}

            <div className="proj-main-layout">
                <div className="proj-calendar-section">
                    <div className="proj-cal-nav">
                        <button className="proj-cal-nav-btn" onClick={handlePrevMonth}>&#8249;</button>
                        <span className="proj-cal-month-label">
                            {MONTH_NAMES[calendarMonth - 1]} {calendarYear}
                        </span>
                        <button className="proj-cal-nav-btn" onClick={handleNextMonth}>&#8250;</button>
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
                        <span className="proj-legend-item">
                            <span className="proj-cal-dot proj-cal-dot-yellow" />
                            Below threshold
                        </span>
                        <span className="proj-legend-item">
                            <span className="proj-cal-dot proj-cal-dot-red" />
                            Overdraft risk
                        </span>
                    </div>
                </div>

                <div className="proj-projection-panel">
                    {buildProjectionPanel()}
                </div>
            </div>
        </div>
    );
}

export default ProjectionCalendar;
