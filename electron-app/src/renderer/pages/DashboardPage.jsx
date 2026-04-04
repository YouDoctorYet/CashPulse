import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";

function formatDashboardCurrency(amount_value)
{
    if (amount_value == null || amount_value == undefined) return '$0.00';
    const numeric_val = Number(amount_value);
    if (isNaN(numeric_val)) return '$0.00';
    const abs_val = Math.abs(numeric_val);
    return (numeric_val < 0 ? '-$' : '$') + abs_val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatDashboardDate(date_string)
{
    if (!date_string) return '';
    const date_obj = new Date(date_string + 'T00:00:00');
    return date_obj.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

function formatRelativeDate(date_string)
{
    if (!date_string) return '';
    const today_obj = new Date();
    today_obj.setHours(0, 0, 0, 0);
    const target_obj = new Date(date_string + 'T00:00:00');
    const diff_days = Math.round((target_obj - today_obj) / (1000 * 60 * 60 * 24));

    if (diff_days == 0) return 'Today';
    if (diff_days == 1) return 'Tomorrow';
    if (diff_days < 7) return 'in ' + diff_days + ' days';
    return formatDashboardDate(date_string);
}

function getAccountDisplayName(acct_row)
{
    if (acct_row['custom_display_name']) return acct_row['custom_display_name'];
    const inst_name = acct_row['institution_name'] || '';
    const acct_name = acct_row['account_name'] || '';
    if (inst_name && acct_name) return inst_name + ' \u2014 ' + acct_name;
    return inst_name || acct_name || 'Unknown Account';
}

function AnimatedBalance(props)
{
    const [displayValue, setDisplayValue] = useState(0);
    const animation_ref = useRef(null);
    const target_amount = props['amount'] || 0;

    useEffect(function()
    {
        const start_time = performance.now();
        const duration_ms = 600;

        function updateFrame(current_time)
        {
            const elapsed = current_time - start_time;
            const progress = Math.min(elapsed / duration_ms, 1);
            const eased = 1 - Math.pow(1 - progress, 3);
            setDisplayValue(target_amount * eased);
            if (progress < 1)
            {
                animation_ref['current'] = requestAnimationFrame(updateFrame);
            }
        }

        animation_ref['current'] = requestAnimationFrame(updateFrame);

        return function()
        {
            if (animation_ref['current'])
            {
                cancelAnimationFrame(animation_ref['current']);
            }
        };
    }, [target_amount]);

    return <span>{formatDashboardCurrency(displayValue)}</span>;
}

function DashboardPage()
{
    const [summaryData, setSummaryData] = useState(null);
    const [loadingState, setLoadingState] = useState(true);
    const navigate_to = useNavigate();

    useEffect(function()
    {
        async function loadDashboardData()
        {
            setLoadingState(true);
            let summary_result = null;
            try { summary_result = await window.api.getDashboardSummary(); }
            catch (fetch_err) { summary_result = null; }
            if (summary_result && summary_result['result'] == 'SUCCESS')
            {
                setSummaryData(summary_result);
            }
            setLoadingState(false);
        }
        loadDashboardData();
    }, []);

    if (loadingState)
    {
        return (
            <div className="dashboard-home">
                <div className="dash-skeleton-row">
                    <div className="dash-skeleton-card"></div>
                    <div className="dash-skeleton-card"></div>
                    <div className="dash-skeleton-card"></div>
                </div>
                <div className="dash-skeleton-block"></div>
            </div>
        );
    }

    if (!summaryData)
    {
        return (
            <div className="dashboard-home">
                <div className="dash-empty-state">
                    <p className="dash-empty-title">Welcome to CashPulse</p>
                    <p className="dash-empty-subtitle">Link your first bank account to get started</p>
                </div>
            </div>
        );
    }

    const has_accounts = summaryData['accounts'] && summaryData['accounts'].length > 0;

    if (!has_accounts)
    {
        return (
            <div className="dashboard-home">
                <div className="dash-empty-state">
                    <p className="dash-empty-title">No accounts linked yet</p>
                    <p className="dash-empty-subtitle">Go to Accounts to connect your bank and start tracking your finances</p>
                    <button className="btn-primary" style={{ marginTop: '16px' }} onClick={function() { navigate_to('/accounts'); }}>
                        Link Account
                    </button>
                </div>
            </div>
        );
    }

    const checking_total = summaryData['checking_total'] || 0;
    const credit_total = summaryData['credit_total'] || 0;
    const net_position = summaryData['net_position'] || 0;
    const next_income = summaryData['next_income'];
    const next_expense = summaryData['next_expense'];
    const warnings_list = summaryData['warnings'] || [];
    const recent_txns = summaryData['recent_transactions'] || [];
    const account_list = summaryData['accounts'] || [];

    const net_class = net_position >= 0 ? 'dash-amount-positive' : 'dash-amount-negative';
    const net_accent = net_position >= 0 ? 'green' : 'red';

    const warning_elements = [];
    for (const warning_item of warnings_list)
    {
        const warning_class = 'dash-alert-item dash-alert-' + (warning_item['type'] || 'yellow');
        warning_elements.push(
            <div key={warning_item['account'] + '-' + warning_item['date']} className={warning_class}>
                <span className="dash-alert-icon">{warning_item['type'] == 'red' ? '⚠' : '●'}</span>
                <span className="dash-alert-text">
                    {warning_item['account']} drops to {formatDashboardCurrency(warning_item['balance'])} on {formatDashboardDate(warning_item['date'])}
                </span>
            </div>
        );
    }

    const txn_rows = [];
    for (const tx_item of recent_txns)
    {
        const tx_amount = tx_item['amount'] || 0;
        const amount_class = tx_amount < 0 ? 'dash-amount-positive' : 'dash-amount-negative';
        const display_amount = tx_amount < 0
            ? '+' + formatDashboardCurrency(Math.abs(tx_amount))
            : '-' + formatDashboardCurrency(Math.abs(tx_amount));

        txn_rows.push(
            <div key={tx_item['id']} className="dash-txn-row">
                <div className="dash-txn-info">
                    <span className="dash-txn-merchant">{tx_item['normalized_merchant_name'] || 'Unknown'}</span>
                    <span className="dash-txn-category">{tx_item['category'] || ''}</span>
                </div>
                <div className="dash-txn-right">
                    <span className={'dash-txn-amount ' + amount_class}>{display_amount}</span>
                    <span className="dash-txn-date">{formatDashboardDate(tx_item['date'])}</span>
                </div>
            </div>
        );
    }

    const checking_cards = [];
    const credit_cards = [];

    for (const acct_item of account_list)
    {
        const acct_type = acct_item['account_type'] || '';
        const display_name = getAccountDisplayName(acct_item);
        const balance_val = acct_item['current_balance'] || 0;

        const card_element = (
            <div key={acct_item['id']} className="dash-account-card">
                <div className="dash-account-type-indicator" data-type={acct_type}></div>
                <div className="dash-account-details">
                    <span className="dash-account-name">{display_name}</span>
                    <span className="dash-account-type-label">{acct_type}</span>
                </div>
                <span className="dash-account-balance">{formatDashboardCurrency(balance_val)}</span>
            </div>
        );

        if (acct_type == 'credit')
        {
            credit_cards.push(card_element);
        }
        else
        {
            checking_cards.push(card_element);
        }
    }

    return (
        <div className="dashboard-home">

            <div className="dash-summary-row">
                <div className="dash-summary-card" data-accent="green">
                    <div className="dash-summary-label">Checking &amp; Savings</div>
                    <div className="dash-summary-value dash-amount-positive">
                        <AnimatedBalance amount={checking_total} />
                    </div>
                </div>
                <div className="dash-summary-card" data-accent="red">
                    <div className="dash-summary-label">Credit Card Debt</div>
                    <div className="dash-summary-value dash-amount-negative">
                        <AnimatedBalance amount={credit_total} />
                    </div>
                </div>
                <div className="dash-summary-card dash-summary-card-highlight" data-accent={net_accent}>
                    <div className="dash-summary-label">Net Position</div>
                    <div className={'dash-summary-value ' + net_class}>
                        <AnimatedBalance amount={net_position} />
                    </div>
                </div>
            </div>

            <div className="dash-upcoming-row">
                {next_income
                    ? <div className="dash-upcoming-card dash-upcoming-income">
                        <div className="dash-upcoming-header">
                            <span className="dash-upcoming-icon dash-icon-income">+</span>
                            <span className="dash-upcoming-title">Next Income</span>
                        </div>
                        <div className="dash-upcoming-amount dash-amount-positive">{formatDashboardCurrency(Math.abs(next_income['amount']))}</div>
                        <div className="dash-upcoming-desc">{next_income['description']}</div>
                        <div className="dash-upcoming-when">{formatRelativeDate(next_income['date'])}</div>
                      </div>
                    : <div className="dash-upcoming-card dash-upcoming-empty">
                        <div className="dash-upcoming-header">
                            <span className="dash-upcoming-icon dash-icon-income">+</span>
                            <span className="dash-upcoming-title">Next Income</span>
                        </div>
                        <div className="dash-upcoming-none">No upcoming income</div>
                        <div className="dash-upcoming-hint">Add income entries in Projections</div>
                      </div>
                }
                {next_expense
                    ? <div className="dash-upcoming-card dash-upcoming-expense">
                        <div className="dash-upcoming-header">
                            <span className="dash-upcoming-icon dash-icon-expense">&minus;</span>
                            <span className="dash-upcoming-title">Next Payment</span>
                        </div>
                        <div className="dash-upcoming-amount dash-amount-negative">{formatDashboardCurrency(Math.abs(next_expense['amount']))}</div>
                        <div className="dash-upcoming-desc">{next_expense['description']}</div>
                        <div className="dash-upcoming-when">{formatRelativeDate(next_expense['date'])}</div>
                      </div>
                    : <div className="dash-upcoming-card dash-upcoming-empty">
                        <div className="dash-upcoming-header">
                            <span className="dash-upcoming-icon dash-icon-expense">&minus;</span>
                            <span className="dash-upcoming-title">Next Payment</span>
                        </div>
                        <div className="dash-upcoming-none">No upcoming payments</div>
                        <div className="dash-upcoming-hint">Add expense entries in Projections</div>
                      </div>
                }
            </div>

            {warnings_list.length > 0
                ? <div className="dash-alerts-section">
                    <h3 className="dash-section-title">
                        30-Day Alerts
                        <span className="dash-section-link" onClick={function() { navigate_to('/projection'); }}>View projections →</span>
                    </h3>
                    {warning_elements}
                  </div>
                : null
            }

            <div className="dash-two-col">
                <div className="dash-col-main">
                    <div className="dash-card">
                        <h3 className="dash-section-title">
                            Recent Transactions
                            <span className="dash-section-link" onClick={function() { navigate_to('/spending'); }}>View all →</span>
                        </h3>
                        {txn_rows.length > 0
                            ? <div className="dash-txn-list">{txn_rows}</div>
                            : <div className="dash-txn-empty">No recent transactions</div>
                        }
                    </div>
                </div>

                <div className="dash-col-side">
                    {checking_cards.length > 0
                        ? <div className="dash-card">
                            <h3 className="dash-section-title">Checking &amp; Savings</h3>
                            <div className="dash-accounts-list">{checking_cards}</div>
                          </div>
                        : null
                    }
                    {credit_cards.length > 0
                        ? <div className="dash-card">
                            <h3 className="dash-section-title">Credit Cards</h3>
                            <div className="dash-accounts-list">{credit_cards}</div>
                          </div>
                        : null
                    }
                </div>
            </div>
        </div>
    );
}

export default DashboardPage;
