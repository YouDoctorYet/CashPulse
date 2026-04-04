import { useState, useEffect } from "react";
import {
    PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis,
    CartesianGrid, Tooltip, ResponsiveContainer
} from "recharts";

const CHART_COLORS = [
    '#6366f1', '#22c55e', '#f59e0b', '#ec4899', '#06b6d4',
    '#a78bfa', '#fb923c', '#14b8a6', '#f43f5e', '#84cc16',
    '#3b82f6', '#e879f9'
];

const CHART_TOOLTIP_STYLE = {
    backgroundColor: '#1a1b23',
    border: '1px solid #35364a',
    color: '#f0f0f4',
    borderRadius: '10px',
    fontSize: '13px',
    boxShadow: '0 4px 12px rgba(0,0,0,0.45)'
};

function buildDefaultDateRange()
{
    const end_date_obj = new Date();
    const start_date_obj = new Date();
    start_date_obj.setFullYear(start_date_obj.getFullYear() - 1);

    const range = {};
    range['start_date'] = start_date_obj.toISOString().slice(0, 10);
    range['end_date'] = end_date_obj.toISOString().slice(0, 10);
    return range;
}

function formatCurrencyAmount(amount_value)
{
    if (amount_value == null || amount_value == undefined) return '$0.00';
    const numeric_value = Number(amount_value);
    if (isNaN(numeric_value)) return '$0.00';
    return '$' + numeric_value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatMonthLabel(year_month_string)
{
    if (!year_month_string) return '';
    const parts = year_month_string.split('-');
    if (parts.length < 2) return year_month_string;
    const month_names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                         'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const month_index = parseInt(parts[1], 10) - 1;
    return month_names[month_index] + ' ' + parts[0];
}

function formatDateDisplay(date_string)
{
    if (!date_string) return '';
    const date_obj = new Date(date_string + 'T00:00:00');
    return date_obj.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function computeLastDayOfMonth(year_month_string)
{
    if (!year_month_string) return year_month_string;
    const parts = year_month_string.split('-');
    const year_num = parseInt(parts[0], 10);
    const month_num = parseInt(parts[1], 10);
    const last_day_obj = new Date(year_num, month_num, 0);
    const day_string = String(last_day_obj.getDate()).padStart(2, '0');
    return year_month_string + '-' + day_string;
}

function getTransactionSortValue(tx_item, column_name)
{
    if (column_name == 'merchant') return tx_item['normalized_merchant_name'] || '';
    if (column_name == 'account') return (tx_item['institution_name'] || '') + (tx_item['account_name'] || '');
    return tx_item[column_name] || '';
}

function SpendingDashboard()
{
    const [loadingState, setLoadingState] = useState(true);
    const [dateRange, setDateRange] = useState(buildDefaultDateRange());
    const [selectedAccountId, setSelectedAccountId] = useState('');
    const [accountList, setAccountList] = useState([]);
    const [categoryBreakdown, setCategoryBreakdown] = useState([]);
    const [merchantBreakdown, setMerchantBreakdown] = useState([]);
    const [monthlyTotals, setMonthlyTotals] = useState([]);
    const [transactionList, setTransactionList] = useState([]);
    const [totalSpending, setTotalSpending] = useState(0);
    const [drillFilter, setDrillFilter] = useState(null);
    const [sortColumn, setSortColumn] = useState('date');
    const [sortDirection, setSortDirection] = useState('desc');
    const [editingCell, setEditingCell] = useState(null);
    const [editingValue, setEditingValue] = useState('');
    const [statusMessage, setStatusMessage] = useState('');

    useEffect(function()
    {
        async function initializeDashboard()
        {
            setLoadingState(true);
            const accounts_result = await window.api.getLinkedAccounts();
            if (accounts_result && accounts_result['result'] == 'SUCCESS')
            {
                setAccountList(accounts_result['data'] || []);
            }
            setLoadingState(false);
        }
        initializeDashboard();
    }, []);

    useEffect(function()
    {
        async function refreshChartAndTableData()
        {
            await loadChartData();
            await loadTransactionData();
        }
        refreshChartAndTableData();
    }, [dateRange, selectedAccountId]);

    useEffect(function()
    {
        async function refreshTableForDrillDown()
        {
            await loadTransactionData();
        }
        refreshTableForDrillDown();
    }, [drillFilter]);

    async function loadChartData()
    {
        const filter_params = buildBaseFilterParams();

        const category_result = await window.api.getSpendingByCategory(filter_params);
        const merchant_result = await window.api.getSpendingByMerchant(filter_params);
        const monthly_result = await window.api.getMonthlySpendingTotals(filter_params);

        if (category_result && category_result['result'] == 'SUCCESS')
        {
            const category_data = category_result['data'] || [];
            setCategoryBreakdown(category_data);

            let spending_sum = 0;
            for (const cat_item of category_data)
            {
                spending_sum += cat_item['total_amount'] || 0;
            }
            setTotalSpending(spending_sum);
        }

        if (merchant_result && merchant_result['result'] == 'SUCCESS')
        {
            setMerchantBreakdown(merchant_result['data'] || []);
        }

        if (monthly_result && monthly_result['result'] == 'SUCCESS')
        {
            setMonthlyTotals(monthly_result['data'] || []);
        }
    }

    async function loadTransactionData()
    {
        const filter_params = buildTransactionFilterParams();
        const tx_result = await window.api.getTransactions(filter_params);
        if (tx_result && tx_result['result'] == 'SUCCESS')
        {
            setTransactionList(tx_result['data'] || []);
        }
    }

    function buildBaseFilterParams()
    {
        const filter_params = {};
        filter_params['start_date'] = dateRange['start_date'];
        filter_params['end_date'] = dateRange['end_date'];
        if (selectedAccountId) filter_params['account_id'] = parseInt(selectedAccountId, 10);
        return filter_params;
    }

    function buildTransactionFilterParams()
    {
        const filter_params = buildBaseFilterParams();
        if (!drillFilter) return filter_params;

        if (drillFilter['type'] == 'category') filter_params['category'] = drillFilter['value'];
        if (drillFilter['type'] == 'merchant') filter_params['merchant'] = drillFilter['value'];
        if (drillFilter['type'] == 'month')
        {
            filter_params['start_date'] = drillFilter['value'] + '-01';
            filter_params['end_date'] = computeLastDayOfMonth(drillFilter['value']);
        }
        return filter_params;
    }

    function handleStartDateChange(change_event)
    {
        const new_start = change_event.target.value;
        if (!new_start) return;
        const updated_range = {};
        updated_range['start_date'] = new_start;
        updated_range['end_date'] = dateRange['end_date'];
        setDrillFilter(null);
        setDateRange(updated_range);
    }

    function handleEndDateChange(change_event)
    {
        const new_end = change_event.target.value;
        if (!new_end) return;
        const updated_range = {};
        updated_range['start_date'] = dateRange['start_date'];
        updated_range['end_date'] = new_end;
        setDrillFilter(null);
        setDateRange(updated_range);
    }

    function handleAccountFilterChange(change_event)
    {
        setDrillFilter(null);
        setSelectedAccountId(change_event.target.value);
    }

    function handleCategorySliceClick(slice_data)
    {
        if (!slice_data || !slice_data['name']) return;
        setDrillFilter({ type: 'category', value: slice_data['name'] });
    }

    function handleMerchantSliceClick(slice_data)
    {
        if (!slice_data || !slice_data['name']) return;
        setDrillFilter({ type: 'merchant', value: slice_data['name'] });
    }

    function handleMonthBarClick(bar_entry)
    {
        if (!bar_entry || !bar_entry['year_month']) return;
        setDrillFilter({ type: 'month', value: bar_entry['year_month'] });
    }

    function handleClearDrillFilter()
    {
        setDrillFilter(null);
    }

    function handleTableSortChange(column_name)
    {
        if (sortColumn == column_name)
        {
            setSortDirection(sortDirection == 'asc' ? 'desc' : 'asc');
            return;
        }
        setSortColumn(column_name);
        setSortDirection(column_name == 'amount' ? 'desc' : 'asc');
    }

    function handleEditCellStart(transaction_id, field_name, current_value)
    {
        const cell_key = {};
        cell_key['transaction_id'] = transaction_id;
        cell_key['field'] = field_name;
        setEditingCell(cell_key);
        setEditingValue(current_value || '');
    }

    async function handleEditCellSave(transaction_id, field_name, value_to_save)
    {
        const trimmed_value = value_to_save.trim();
        setEditingCell(null);

        if (!trimmed_value) return;

        let save_result = null;
        if (field_name == 'category')
        {
            save_result = await window.api.updateTransactionCategory(transaction_id, trimmed_value);
        }
        if (field_name == 'merchant')
        {
            save_result = await window.api.updateTransactionMerchant(transaction_id, trimmed_value);
        }

        if (save_result && save_result['result'] == 'SUCCESS')
        {
            showStatusBanner('Override saved');
            await loadChartData();
            await loadTransactionData();
        }
    }

    function handleEditKeyDown(key_event, transaction_id, field_name)
    {
        if (key_event.key == 'Enter') handleEditCellSave(transaction_id, field_name, editingValue);
        if (key_event.key == 'Escape') setEditingCell(null);
    }

    function showStatusBanner(message_text)
    {
        setStatusMessage(message_text);
        setTimeout(function()
        {
            setStatusMessage('');
        }, 2500);
    }

    function buildSortedTransactionList()
    {
        const sorted_list = transactionList.slice();
        sorted_list.sort(function(a_item, b_item)
        {
            let a_val = getTransactionSortValue(a_item, sortColumn);
            let b_val = getTransactionSortValue(b_item, sortColumn);

            if (typeof a_val == 'string') a_val = a_val.toLowerCase();
            if (typeof b_val == 'string') b_val = b_val.toLowerCase();

            if (a_val < b_val) return sortDirection == 'asc' ? -1 : 1;
            if (a_val > b_val) return sortDirection == 'asc' ? 1 : -1;
            return 0;
        });
        return sorted_list;
    }

    function getSortIndicator(column_name)
    {
        if (sortColumn != column_name) return '';
        return sortDirection == 'asc' ? ' ▲' : ' ▼';
    }

    if (loadingState)
    {
        return (
            <div>
                <h1 className="page-title">Spending Dashboard</h1>
                <div className="loading-indicator">Loading...</div>
            </div>
        );
    }

    if (accountList.length == 0)
    {
        return (
            <div>
                <h1 className="page-title">Spending Dashboard</h1>
                <div className="card-container spending-empty-state">
                    <p style={{ textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 'var(--font-size-lg)' }}>
                        No accounts linked yet
                    </p>
                    <p style={{ textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 'var(--font-size-sm)', marginTop: 'var(--spacing-sm)' }}>
                        Go to Accounts to connect your bank and start tracking spending
                    </p>
                </div>
            </div>
        );
    }

    const category_chart_data = [];
    for (let ci = 0; ci < Math.min(categoryBreakdown.length, 10); ci++)
    {
        const cat_item = categoryBreakdown[ci];
        const chart_entry = {};
        chart_entry['name'] = cat_item['category'] || 'Unknown';
        chart_entry['value'] = Math.round((cat_item['total_amount'] || 0) * 100) / 100;
        category_chart_data.push(chart_entry);
    }

    const merchant_chart_data = [];
    for (let mi = 0; mi < Math.min(merchantBreakdown.length, 10); mi++)
    {
        const merch_item = merchantBreakdown[mi];
        const chart_entry = {};
        chart_entry['name'] = merch_item['merchant_name'] || 'Unknown';
        chart_entry['value'] = Math.round((merch_item['total_amount'] || 0) * 100) / 100;
        merchant_chart_data.push(chart_entry);
    }

    const monthly_chart_data = [];
    for (const month_item of monthlyTotals)
    {
        const chart_entry = {};
        chart_entry['month'] = formatMonthLabel(month_item['year_month']);
        chart_entry['year_month'] = month_item['year_month'];
        chart_entry['total_amount'] = Math.round((month_item['total_amount'] || 0) * 100) / 100;
        monthly_chart_data.push(chart_entry);
    }

    const category_cells = [];
    for (let ci = 0; ci < category_chart_data.length; ci++)
    {
        category_cells.push(
            <Cell key={'cat-cell-' + ci} fill={CHART_COLORS[ci % CHART_COLORS.length]} />
        );
    }

    const merchant_cells = [];
    for (let mi = 0; mi < merchant_chart_data.length; mi++)
    {
        merchant_cells.push(
            <Cell key={'merch-cell-' + mi} fill={CHART_COLORS[mi % CHART_COLORS.length]} />
        );
    }

    let category_total_val = 0;
    for (const cat_entry of category_chart_data)
    {
        category_total_val += cat_entry['value'];
    }

    let merchant_total_val = 0;
    for (const merch_entry of merchant_chart_data)
    {
        merchant_total_val += merch_entry['value'];
    }

    const category_legend_items = [];
    for (let li = 0; li < Math.min(category_chart_data.length, 6); li++)
    {
        const legend_entry = category_chart_data[li];
        const legend_color = CHART_COLORS[li % CHART_COLORS.length];
        const pct_value = category_total_val > 0 ? Math.round((legend_entry['value'] / category_total_val) * 100) : 0;
        category_legend_items.push(
            <div key={'cat-legend-' + li} className="legend-item" onClick={function() { handleCategorySliceClick(legend_entry); }}>
                <span className="legend-dot" style={{ backgroundColor: legend_color }}></span>
                <span className="legend-name">{legend_entry['name']}</span>
                <span className="legend-pct">{pct_value}%</span>
                <span className="legend-amount">{formatCurrencyAmount(legend_entry['value'])}</span>
            </div>
        );
    }

    const merchant_legend_items = [];
    for (let li = 0; li < Math.min(merchant_chart_data.length, 6); li++)
    {
        const legend_entry = merchant_chart_data[li];
        const legend_color = CHART_COLORS[li % CHART_COLORS.length];
        const pct_value = merchant_total_val > 0 ? Math.round((legend_entry['value'] / merchant_total_val) * 100) : 0;
        merchant_legend_items.push(
            <div key={'merch-legend-' + li} className="legend-item" onClick={function() { handleMerchantSliceClick(legend_entry); }}>
                <span className="legend-dot" style={{ backgroundColor: legend_color }}></span>
                <span className="legend-name">{legend_entry['name']}</span>
                <span className="legend-pct">{pct_value}%</span>
                <span className="legend-amount">{formatCurrencyAmount(legend_entry['value'])}</span>
            </div>
        );
    }

    const account_options = [];
    account_options.push(<option key="all" value="">All Accounts</option>);
    for (const acct_item of accountList)
    {
        account_options.push(
            <option key={acct_item['id']} value={String(acct_item['id'])}>
                {acct_item['institution_name']} — {acct_item['account_name']}
            </option>
        );
    }

    const sorted_transactions = buildSortedTransactionList();

    const transaction_rows = [];
    for (const tx_item of sorted_transactions)
    {
        const is_editing_merchant = editingCell
            && editingCell['transaction_id'] == tx_item['id']
            && editingCell['field'] == 'merchant';

        const is_editing_category = editingCell
            && editingCell['transaction_id'] == tx_item['id']
            && editingCell['field'] == 'category';

        const tx_id = tx_item['id'];
        const tx_merchant = tx_item['normalized_merchant_name'] || '—';
        const tx_category = tx_item['category'] || '—';

        const merchant_cell = is_editing_merchant
            ? <input
                className="inline-edit-input"
                type="text"
                value={editingValue}
                onChange={function(change_event) { setEditingValue(change_event.target.value); }}
                onBlur={function() { handleEditCellSave(tx_id, 'merchant', editingValue); }}
                onKeyDown={function(key_event) { handleEditKeyDown(key_event, tx_id, 'merchant'); }}
                autoFocus
              />
            : <span
                className="editable-cell"
                onClick={function() { handleEditCellStart(tx_id, 'merchant', tx_item['normalized_merchant_name']); }}
                title="Click to edit"
              >
                {tx_merchant}
              </span>;

        const category_cell = is_editing_category
            ? <input
                className="inline-edit-input"
                type="text"
                value={editingValue}
                onChange={function(change_event) { setEditingValue(change_event.target.value); }}
                onBlur={function() { handleEditCellSave(tx_id, 'category', editingValue); }}
                onKeyDown={function(key_event) { handleEditKeyDown(key_event, tx_id, 'category'); }}
                autoFocus
              />
            : <span
                className="editable-cell"
                onClick={function() { handleEditCellStart(tx_id, 'category', tx_item['category']); }}
                title="Click to edit"
              >
                {tx_category}
              </span>;

        transaction_rows.push(
            <tr key={tx_id} className="tx-row">
                <td className="tx-col-date">{formatDateDisplay(tx_item['date'])}</td>
                <td className="tx-col-merchant">{merchant_cell}</td>
                <td className="tx-col-category">{category_cell}</td>
                <td className={'tx-col-amount ' + (tx_item['amount'] < 0 ? 'tx-amount-credit' : 'tx-amount-debit')}>{formatCurrencyAmount(tx_item['amount'])}</td>
                <td className="tx-col-account">{tx_item['institution_name']} — {tx_item['account_name']}</td>
            </tr>
        );
    }

    const no_data = categoryBreakdown.length == 0 && merchantBreakdown.length == 0;

    return (
        <div className="spending-dashboard">
            <h1 className="page-title">Spending Dashboard</h1>

            {statusMessage
                ? <div className="dashboard-status-banner">{statusMessage}</div>
                : null
            }

            <div className="dashboard-filter-bar">
                <div className="filter-group">
                    <label className="filter-label">From</label>
                    <input
                        type="date"
                        className="filter-date-input"
                        value={dateRange['start_date']}
                        onChange={handleStartDateChange}
                    />
                </div>
                <div className="filter-group">
                    <label className="filter-label">To</label>
                    <input
                        type="date"
                        className="filter-date-input"
                        value={dateRange['end_date']}
                        onChange={handleEndDateChange}
                    />
                </div>
                <div className="filter-group">
                    <label className="filter-label">Account</label>
                    <select
                        className="filter-select"
                        value={selectedAccountId}
                        onChange={handleAccountFilterChange}
                    >
                        {account_options}
                    </select>
                </div>
            </div>

            <div className="summary-cards-row">
                <div className="summary-card">
                    <div className="summary-card-label">Total Spending</div>
                    <div className="summary-card-value">{formatCurrencyAmount(totalSpending)}</div>
                </div>
                <div className="summary-card">
                    <div className="summary-card-label">Transactions Shown</div>
                    <div className="summary-card-value">{transactionList.length.toLocaleString()}</div>
                </div>
            </div>

            {drillFilter
                ? <div className="drill-filter-banner">
                    <span className="drill-filter-label">
                        Filtered by: <strong>
                            {drillFilter['type'] == 'month'
                                ? formatMonthLabel(drillFilter['value'])
                                : drillFilter['value']
                            }
                        </strong>
                    </span>
                    <button className="btn-secondary btn-sm" onClick={handleClearDrillFilter}>
                        Clear Filter
                    </button>
                  </div>
                : null
            }

            {no_data
                ? <div className="card-container spending-empty-state" style={{ marginTop: 'var(--spacing-lg)' }}>
                    <p style={{ textAlign: 'center', color: 'var(--color-text-muted)' }}>
                        No spending data found for the selected date range.
                    </p>
                    <p style={{ textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 'var(--font-size-sm)', marginTop: 'var(--spacing-sm)' }}>
                        Try expanding the date range or syncing your accounts.
                    </p>
                  </div>
                : null
            }

            {!no_data
                ? <div className="charts-row">
                    <div className="chart-card">
                        <h3 className="chart-title">Spending by Category</h3>
                        {category_chart_data.length > 0
                            ? <ResponsiveContainer width="100%" height={260}>
                                <PieChart>
                                    <Pie
                                        data={category_chart_data}
                                        cx="50%"
                                        cy="50%"
                                        innerRadius={65}
                                        outerRadius={105}
                                        paddingAngle={2}
                                        dataKey="value"
                                        onClick={handleCategorySliceClick}
                                        style={{ cursor: 'pointer' }}
                                    >
                                        {category_cells}
                                    </Pie>
                                    <Tooltip
                                        contentStyle={CHART_TOOLTIP_STYLE}
                                        formatter={function(value_amount, name_label, entry_props)
                                        {
                                            const pct = category_total_val > 0 ? ((value_amount / category_total_val) * 100).toFixed(1) : '0.0';
                                            return [formatCurrencyAmount(value_amount) + ' (' + pct + '%)', 'Spending'];
                                        }}
                                    />
                                </PieChart>
                              </ResponsiveContainer>
                            : <div className="chart-empty">No category data</div>
                        }
                        <div className="chart-legend">{category_legend_items}</div>
                    </div>

                    <div className="chart-card">
                        <h3 className="chart-title">Top Merchants</h3>
                        {merchant_chart_data.length > 0
                            ? <ResponsiveContainer width="100%" height={260}>
                                <PieChart>
                                    <Pie
                                        data={merchant_chart_data}
                                        cx="50%"
                                        cy="50%"
                                        innerRadius={65}
                                        outerRadius={105}
                                        paddingAngle={2}
                                        dataKey="value"
                                        onClick={handleMerchantSliceClick}
                                        style={{ cursor: 'pointer' }}
                                    >
                                        {merchant_cells}
                                    </Pie>
                                    <Tooltip
                                        contentStyle={CHART_TOOLTIP_STYLE}
                                        formatter={function(value_amount, name_label, entry_props)
                                        {
                                            const pct = merchant_total_val > 0 ? ((value_amount / merchant_total_val) * 100).toFixed(1) : '0.0';
                                            return [formatCurrencyAmount(value_amount) + ' (' + pct + '%)', 'Spending'];
                                        }}
                                    />
                                </PieChart>
                              </ResponsiveContainer>
                            : <div className="chart-empty">No merchant data</div>
                        }
                        <div className="chart-legend">{merchant_legend_items}</div>
                    </div>
                  </div>
                : null
            }

            {monthlyTotals.length > 0
                ? <div className="card-container monthly-chart-card">
                    <h3 className="chart-title">Monthly Spending Trend</h3>
                    <p className="chart-subtitle">Click a bar to filter transactions by month</p>
                    <ResponsiveContainer width="100%" height={230}>
                        <BarChart data={monthly_chart_data} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#2a3050" vertical={false} />
                            <XAxis
                                dataKey="month"
                                stroke="#6b6b80"
                                tick={{ fill: '#a0a0b8', fontSize: 12 }}
                            />
                            <YAxis
                                stroke="#6b6b80"
                                tick={{ fill: '#a0a0b8', fontSize: 12 }}
                                tickFormatter={function(tick_value) { return '$' + Math.round(tick_value / 1000) + 'k'; }}
                                width={50}
                            />
                            <Tooltip
                                contentStyle={CHART_TOOLTIP_STYLE}
                                formatter={function(value_amount) { return [formatCurrencyAmount(value_amount), 'Spending']; }}
                                cursor={{ fill: 'rgba(78, 140, 255, 0.1)' }}
                            />
                            <Bar
                                dataKey="total_amount"
                                fill="#4e8cff"
                                radius={[4, 4, 0, 0]}
                                onClick={handleMonthBarClick}
                                style={{ cursor: 'pointer' }}
                            />
                        </BarChart>
                    </ResponsiveContainer>
                  </div>
                : null
            }

            <div className="card-container transaction-table-section">
                <div className="table-section-header">
                    <h3 className="chart-title" style={{ marginBottom: 0 }}>
                        Transactions
                        {drillFilter
                            ? <span className="table-drill-label">
                                {' '}— {drillFilter['type'] == 'month'
                                    ? formatMonthLabel(drillFilter['value'])
                                    : drillFilter['value']
                                }
                              </span>
                            : null
                        }
                    </h3>
                    <span className="table-row-count">{sorted_transactions.length} rows</span>
                </div>
                <p className="table-edit-hint">Click a merchant or category to rename it</p>
                {sorted_transactions.length == 0
                    ? <div className="table-empty-message">No transactions match the current filters.</div>
                    : <div className="transaction-table-wrapper">
                        <table className="transaction-table">
                            <thead>
                                <tr>
                                    <th className="sortable-header" onClick={function() { handleTableSortChange('date'); }}>
                                        Date{getSortIndicator('date')}
                                    </th>
                                    <th className="sortable-header" onClick={function() { handleTableSortChange('merchant'); }}>
                                        Merchant{getSortIndicator('merchant')}
                                    </th>
                                    <th className="sortable-header" onClick={function() { handleTableSortChange('category'); }}>
                                        Category{getSortIndicator('category')}
                                    </th>
                                    <th className="sortable-header tx-amount-header" onClick={function() { handleTableSortChange('amount'); }}>
                                        Amount{getSortIndicator('amount')}
                                    </th>
                                    <th className="sortable-header" onClick={function() { handleTableSortChange('account'); }}>
                                        Account{getSortIndicator('account')}
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {transaction_rows}
                            </tbody>
                        </table>
                      </div>
                }
            </div>
        </div>
    );
}

export default SpendingDashboard;
