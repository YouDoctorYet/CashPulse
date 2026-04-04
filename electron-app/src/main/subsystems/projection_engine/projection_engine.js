const recurring_detector = require('../../modules/recurring_detector/recurring_detector.js');
const fs = require('fs');
const path = require('path');

function advanceDateByDays(date_string, days)
{
    const date_obj = new Date(date_string + 'T12:00:00Z');
    date_obj.setUTCDate(date_obj.getUTCDate() + days);
    return date_obj.toISOString().slice(0, 10);
}

function getTodayString()
{
    return new Date().toISOString().slice(0, 10);
}

function buildDateString(year, month, day)
{
    return year + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
}

function clampDayToMonth(year, month, day_of_month)
{
    const last_day = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return Math.min(day_of_month, last_day);
}

function getAccountDisplayName(acct_row)
{
    if (acct_row['custom_display_name']) return acct_row['custom_display_name'];
    const inst = acct_row['institution_name'] || '';
    const name = acct_row['account_name'] || '';
    if (inst && name) return inst + ' \u2014 ' + name;
    return name || inst || 'Unknown';
}

function loadProjectionThreshold(database_module)
{
    const threshold_result = database_module.runDatabaseQuery(
        "SELECT setting_value FROM settings WHERE setting_key = 'projection_threshold'",
        []
    );
    if (threshold_result['result'] != 'SUCCESS' || threshold_result['data'].length == 0) return 500;
    return parseFloat(threshold_result['data'][0]['setting_value']) || 500;
}

function generateManualEntryEvents(entry, start_date, end_date)
{
    if (!entry || !entry['is_active']) return [];

    const frequency = entry['frequency'];
    const entry_start = entry['start_date'] || null;
    const entry_end = entry['end_date'] || null;

    const effective_start = start_date;
    const effective_end = entry_end && entry_end < end_date ? entry_end : end_date;

    if (entry_start && entry_start > effective_end) return [];

    if (frequency == 'one-time')
    {
        return generateOneTimeEvent(entry, effective_start, effective_end);
    }
    if (frequency == 'monthly')
    {
        return generateMonthlyEvents(entry, effective_start, effective_end);
    }
    if (frequency == 'bi-weekly')
    {
        return generateBiweeklyEvents(entry, effective_start, effective_end, 14);
    }
    if (frequency == 'weekly')
    {
        return generateBiweeklyEvents(entry, effective_start, effective_end, 7);
    }
    if (frequency == 'yearly')
    {
        return generateYearlyEvents(entry, effective_start, effective_end);
    }

    return [];
}

function buildEventObject(entry, event_date)
{
    const evt = {};
    evt['date'] = event_date;
    evt['entry_id'] = entry['id'];
    evt['account_id'] = entry['source_account_id'];
    evt['description'] = entry['description'];
    evt['entry_type'] = entry['entry_type'];
    evt['amount'] = entry['amount'];
    evt['amount_type'] = 'Actual';
    evt['source'] = 'manual';
    evt['linked_cc_account_id'] = entry['linked_cc_account_id'] || null;
    return evt;
}

function generateOneTimeEvent(entry, start_date, end_date)
{
    const anchor = entry['anchor_date'];
    if (!anchor) return [];
    if (anchor < start_date || anchor > end_date) return [];

    return [buildEventObject(entry, anchor)];
}

function generateMonthlyEvents(entry, start_date, end_date)
{
    const day_of_month = entry['day_of_month'] || 1;
    const events = [];

    const start_obj = new Date(start_date + 'T12:00:00Z');

    let current_year = start_obj.getUTCFullYear();
    let current_month = start_obj.getUTCMonth() + 1;

    let safety_counter = 0;
    while (safety_counter < 120)
    {
        const clamped_day = clampDayToMonth(current_year, current_month, day_of_month);
        const event_date = buildDateString(current_year, current_month, clamped_day);

        if (event_date > end_date) break;

        if (event_date >= start_date)
        {
            events.push(buildEventObject(entry, event_date));
        }

        current_month = current_month + 1;
        if (current_month > 12)
        {
            current_month = 1;
            current_year = current_year + 1;
        }
        safety_counter++;
    }

    return events;
}

function generateBiweeklyEvents(entry, start_date, end_date, interval_days)
{
    const events = [];
    let anchor = entry['anchor_date'] || null;
    if (!anchor) return [];

    let current_date = anchor;

    let safety_counter = 0;
    while (current_date <= start_date && safety_counter < 500)
    {
        current_date = advanceDateByDays(current_date, interval_days);
        safety_counter++;
    }
    if (safety_counter >= 500) return [];

    safety_counter = 0;
    while (current_date <= end_date && safety_counter < 500)
    {
        if (current_date >= start_date)
        {
            events.push(buildEventObject(entry, current_date));
        }
        current_date = advanceDateByDays(current_date, interval_days);
        safety_counter++;
    }

    return events;
}

function generateYearlyEvents(entry, start_date, end_date)
{
    const day_of_month = entry['day_of_month'] || 1;
    const anchor = entry['anchor_date'];
    const events = [];

    let anchor_month = 1;
    if (anchor)
    {
        const anchor_obj = new Date(anchor + 'T12:00:00Z');
        anchor_month = anchor_obj.getUTCMonth() + 1;
    }

    const start_obj = new Date(start_date + 'T12:00:00Z');
    const end_obj = new Date(end_date + 'T12:00:00Z');

    for (let year_val = start_obj.getUTCFullYear(); year_val <= end_obj.getUTCFullYear() + 1; year_val++)
    {
        const clamped_day = clampDayToMonth(year_val, anchor_month, day_of_month);
        const event_date = buildDateString(year_val, anchor_month, clamped_day);

        if (event_date > end_date) break;
        if (event_date < start_date) continue;

        events.push(buildEventObject(entry, event_date));
    }

    return events;
}

function determineCcPaymentAmount(entry, database_module, event_date)
{
    const cc_account_id = entry['linked_cc_account_id'];
    if (!cc_account_id) return { amount: entry['amount'], amount_type: 'Actual' };

    const acct_result = database_module.runDatabaseQuery(
        "SELECT last_statement_balance, next_payment_due_date FROM accounts WHERE id = ?",
        [cc_account_id]
    );

    let last_stmt_balance = null;
    let next_due_date = null;
    if (acct_result['result'] == 'SUCCESS' && acct_result['data'].length > 0)
    {
        last_stmt_balance = acct_result['data'][0]['last_statement_balance'];
        next_due_date = acct_result['data'][0]['next_payment_due_date'];
    }

    const is_current_cycle = next_due_date && event_date && event_date <= next_due_date;

    if (is_current_cycle && last_stmt_balance != null && last_stmt_balance > 0)
    {
        return { amount: last_stmt_balance, amount_type: 'Actual' };
    }

    const history_result = database_module.runDatabaseQuery(
        `SELECT statement_balance
           FROM statement_history
          WHERE account_id = ?
       ORDER BY statement_issue_date DESC
          LIMIT 3`,
        [cc_account_id]
    );

    if (history_result['result'] == 'SUCCESS' && history_result['data'].length > 0)
    {
        let history_total = 0;
        for (const row of history_result['data'])
        {
            history_total = history_total + row['statement_balance'];
        }
        const avg_stmt = Math.round((history_total / history_result['data'].length) * 100) / 100;
        return { amount: avg_stmt, amount_type: 'Projected' };
    }

    return { amount: entry['amount'], amount_type: 'Actual' };
}

function descriptionWordsOverlap(desc_a, desc_b)
{
    if (!desc_a || !desc_b) return false;
    const words_a = desc_a.toUpperCase().replace(/[^A-Z0-9 ]/g, '').split(/\s+/);
    const words_b = desc_b.toUpperCase().replace(/[^A-Z0-9 ]/g, '').split(/\s+/);
    const noise_words = { 'THE': 1, 'A': 1, 'AN': 1, 'OF': 1, 'FOR': 1, 'AND': 1, 'OR': 1, 'IN': 1, 'TO': 1, 'ON': 1, 'AT': 1, 'IS': 1, 'BY': 1, 'CRD': 1, 'CARD': 1, 'PAYMENT': 1, 'AUTOPAY': 1 };
    let match_count = 0;
    let significant_a = 0;
    for (const word of words_a)
    {
        if (word.length < 2 || noise_words[word]) continue;
        significant_a++;
        for (const word_b of words_b)
        {
            if (word == word_b || word.indexOf(word_b) >= 0 || word_b.indexOf(word) >= 0)
            {
                match_count++;
                break;
            }
        }
    }
    if (significant_a == 0) return false;
    return (match_count / significant_a) >= 0.4;
}

function patternMatchesManualEntry(pattern, manual_entries)
{
    const pattern_amount = pattern['override_amount'] || pattern['typical_amount'];
    const pattern_account_id = pattern['account_id'];
    const pattern_type = pattern['pattern_type'];
    const pattern_desc = pattern['description'] || '';

    for (const entry of manual_entries)
    {
        if (entry['source_account_id'] != pattern_account_id) continue;

        if (pattern_type == 'paycheck' && entry['entry_type'] != 'income') continue;
        if ((pattern_type == 'recurring_expense' || pattern_type == 'cc_payment') && entry['entry_type'] != 'expense') continue;

        const entry_amount = entry['amount'];
        const tolerance = 0.15;
        const lower = entry_amount * (1 - tolerance);
        const upper = entry_amount * (1 + tolerance);
        if (pattern_amount < lower || pattern_amount > upper) continue;

        if (!descriptionWordsOverlap(pattern_desc, entry['description'] || '')) continue;

        return true;
    }

    return false;
}

function generateDetectedPatternEvents(pattern, start_date, end_date)
{
    const events = [];
    const frequency_days = pattern['frequency_days'];
    const pattern_amount = pattern['override_amount'] || pattern['typical_amount'];

    if (frequency_days >= 25 && frequency_days <= 35)
    {
        const day_of_month = pattern['override_day_of_month'] || null;
        let target_dom = day_of_month;
        if (!target_dom && pattern['next_projected_date'])
        {
            const next_obj = new Date(pattern['next_projected_date'] + 'T12:00:00Z');
            target_dom = next_obj.getUTCDate();
        }
        if (!target_dom) target_dom = 15;

        const start_obj = new Date(start_date + 'T12:00:00Z');
        let current_year = start_obj.getUTCFullYear();
        let current_month = start_obj.getUTCMonth() + 1;
        let safety_counter = 0;

        while (safety_counter < 120)
        {
            const clamped_day = clampDayToMonth(current_year, current_month, target_dom);
            const event_date = buildDateString(current_year, current_month, clamped_day);

            if (event_date > end_date) break;

            if (event_date >= start_date)
            {
                const evt = {};
                evt['date'] = event_date;
                evt['entry_id'] = null;
                evt['pattern_id'] = pattern['id'] || null;
                evt['account_id'] = pattern['account_id'];
                evt['description'] = pattern['description'];
                evt['entry_type'] = pattern['pattern_type'] == 'paycheck' ? 'income' : 'expense';
                evt['amount'] = pattern_amount;
                evt['amount_type'] = 'Projected';
                evt['source'] = 'auto-detected';
                evt['linked_cc_account_id'] = null;
                events.push(evt);
            }

            current_month = current_month + 1;
            if (current_month > 12)
            {
                current_month = 1;
                current_year = current_year + 1;
            }
            safety_counter++;
        }
    }

    if (frequency_days >= 7 && frequency_days <= 21)
    {
        let anchor = pattern['next_projected_date'] || pattern['last_occurrence_date'];
        if (!anchor) return events;

        let current_date = anchor;
        let safety_counter = 0;

        while (current_date <= start_date && safety_counter < 500)
        {
            current_date = advanceDateByDays(current_date, frequency_days);
            safety_counter++;
        }
        if (safety_counter >= 500) return events;

        safety_counter = 0;
        while (current_date <= end_date && safety_counter < 500)
        {
            if (current_date >= start_date)
            {
                const evt = {};
                evt['date'] = current_date;
                evt['entry_id'] = null;
                evt['pattern_id'] = pattern['id'] || null;
                evt['account_id'] = pattern['account_id'];
                evt['description'] = pattern['description'];
                evt['entry_type'] = pattern['pattern_type'] == 'paycheck' ? 'income' : 'expense';
                evt['amount'] = pattern_amount;
                evt['amount_type'] = 'Projected';
                evt['source'] = 'auto-detected';
                evt['linked_cc_account_id'] = null;
                events.push(evt);
            }
            current_date = advanceDateByDays(current_date, frequency_days);
            safety_counter++;
        }
    }

    return events;
}

function compareEventsForSort(event_a, event_b)
{
    if (event_a['date'] < event_b['date']) return -1;
    if (event_a['date'] > event_b['date']) return 1;
    if (event_a['entry_type'] == 'income' && event_b['entry_type'] != 'income') return -1;
    if (event_a['entry_type'] != 'income' && event_b['entry_type'] == 'income') return 1;
    return 0;
}

function loadEventOverrides(database_module)
{
    const overrides_result = database_module.runDatabaseQuery(
        "SELECT * FROM event_overrides ORDER BY override_date ASC",
        []
    );
    if (overrides_result['result'] != 'SUCCESS') return [];
    return overrides_result['data'];
}

function applyOverridesToEvents(events, overrides)
{
    if (!overrides || overrides.length == 0) return events;

    const delete_all_set = {};
    const end_future_map = {};
    const skip_single_set = {};
    const edit_single_map = {};
    const edit_future_map = {};

    for (const ov of overrides)
    {
        const source_key = ov['source_type'] + ':' + ov['source_id'];

        if (ov['override_type'] == 'delete_all')
        {
            delete_all_set[source_key] = true;
        }
        if (ov['override_type'] == 'end_future')
        {
            if (!end_future_map[source_key] || ov['override_date'] < end_future_map[source_key])
            {
                end_future_map[source_key] = ov['override_date'];
            }
        }
        if (ov['override_type'] == 'skip_single')
        {
            skip_single_set[source_key + ':' + ov['override_date']] = true;
        }
        if (ov['override_type'] == 'edit_single')
        {
            edit_single_map[source_key + ':' + ov['override_date']] = ov['override_amount'];
        }
        if (ov['override_type'] == 'edit_future')
        {
            if (!edit_future_map[source_key] || ov['override_date'] < edit_future_map[source_key]['date'])
            {
                edit_future_map[source_key] = { date: ov['override_date'], amount: ov['override_amount'] };
            }
        }
    }

    const filtered_events = [];
    for (const evt of events)
    {
        const source_type = evt['entry_id'] ? 'manual_entry' : 'detected_pattern';
        const source_id = evt['entry_id'] || evt['pattern_id'] || 0;
        const source_key = source_type + ':' + source_id;
        const date_key = source_key + ':' + evt['date'];

        if (delete_all_set[source_key]) continue;

        if (end_future_map[source_key] && evt['date'] >= end_future_map[source_key]) continue;

        if (skip_single_set[date_key]) continue;

        if (edit_single_map[date_key] != null)
        {
            evt['amount'] = edit_single_map[date_key];
            evt['amount_type'] = 'Override';
        }

        if (edit_future_map[source_key] && evt['date'] >= edit_future_map[source_key]['date'])
        {
            evt['amount'] = edit_future_map[source_key]['amount'];
            evt['amount_type'] = 'Override';
        }

        filtered_events.push(evt);
    }

    return filtered_events;
}

function loadCheckingAccounts(database_module)
{
    return database_module.runDatabaseQuery(
        `SELECT id, institution_name, account_name, account_type, current_balance, custom_display_name
           FROM accounts
          WHERE account_type IN ('checking', 'depository', 'savings')`,
        []
    );
}

function buildAccountSummary(acct_row, projected_balance, worst_flag, worst_flag_date, worst_flag_message)
{
    const summary = {};
    summary['account_id'] = acct_row['id'];
    summary['display_name'] = getAccountDisplayName(acct_row);
    summary['starting_balance'] = acct_row['current_balance'] || 0;
    summary['ending_balance'] = projected_balance;
    summary['flag'] = worst_flag;
    summary['flag_date'] = worst_flag_date;
    summary['flag_message'] = worst_flag_message;
    return summary;
}

function markInterAccountTransfers(ledger_entries)
{
    const used_indices = {};

    for (let i = 0; i < ledger_entries.length; i++)
    {
        if (used_indices[i]) continue;
        const entry_a = ledger_entries[i];
        const abs_amount_a = Math.abs(entry_a['amount']);

        for (let j = i + 1; j < ledger_entries.length; j++)
        {
            if (used_indices[j]) continue;
            const entry_b = ledger_entries[j];

            if (entry_a['account_id'] == entry_b['account_id']) continue;
            if (entry_a['date'] != entry_b['date']) continue;

            const abs_amount_b = Math.abs(entry_b['amount']);
            if (Math.abs(abs_amount_a - abs_amount_b) > 0.01) continue;

            const a_is_income = entry_a['entry_type'] == 'income';
            const b_is_income = entry_b['entry_type'] == 'income';
            if (a_is_income == b_is_income) continue;

            entry_a['entry_type'] = 'transfer';
            entry_a['description'] = 'Transfer between accounts';
            entry_b['entry_type'] = 'transfer';
            entry_b['description'] = 'Transfer between accounts';
            used_indices[i] = true;
            used_indices[j] = true;
            break;
        }
    }

    return ledger_entries;
}

function matchesAnyManualEntry(transaction, manual_entries)
{
    const tx_account_id = transaction['account_id'];
    const tx_amount = Math.abs(transaction['amount']);
    const tx_is_income = transaction['amount'] < 0;

    for (const entry of manual_entries)
    {
        if (entry['source_account_id'] != tx_account_id) continue;

        const entry_is_income = entry['entry_type'] == 'income';
        if (tx_is_income != entry_is_income) continue;

        const entry_amount = entry['amount'];
        const tolerance = 0.20;
        const lower = entry_amount * (1 - tolerance);
        const upper = entry_amount * (1 + tolerance);
        if (tx_amount >= lower && tx_amount <= upper) return true;
    }

    return false;
}

function detectAllPatternsForPast(database_module)
{
    const all_patterns = [];
    const paycheck_patterns = recurring_detector.detectPaycheckDeposits(database_module);
    const expense_patterns = recurring_detector.detectRecurringExpenses(database_module);
    const cc_payment_patterns = recurring_detector.detectCreditCardPayments(database_module);
    const category_patterns = recurring_detector.detectCategoryBasedRecurring(database_module);
    const large_outflow_patterns = recurring_detector.detectLargeRecurringOutflows(database_module);
    for (const p of paycheck_patterns) all_patterns.push(p);
    for (const p of expense_patterns) all_patterns.push(p);
    for (const p of cc_payment_patterns) all_patterns.push(p);
    for (const p of category_patterns) all_patterns.push(p);
    for (const p of large_outflow_patterns) all_patterns.push(p);
    return all_patterns;
}

function calculateProjection(target_date_string, database_module, anchor_override)
{
    if (!target_date_string) return { result: 'ERROR', message: 'missing target_date_string parameter' };
    if (typeof target_date_string != 'string') return { result: 'ERROR', message: 'target_date_string must be a string' };
    if (!database_module) return { result: 'ERROR', message: 'missing database_module parameter' };

    const today_string = getTodayString();
    const projection_threshold = loadProjectionThreshold(database_module);

    const accounts_result = loadCheckingAccounts(database_module);
    if (accounts_result['result'] != 'SUCCESS') return accounts_result;

    if (target_date_string <= today_string)
    {
        const anchor_date = (anchor_override && typeof anchor_override == 'string' && anchor_override <= target_date_string)
            ? anchor_override
            : target_date_string.substring(0, 8) + '01';

        const all_detected_patterns = detectAllPatternsForPast(database_module);

        const manual_result = database_module.runDatabaseQuery(
            "SELECT * FROM manual_entries WHERE is_active = 1", []
        );
        const manual_entries = (manual_result['result'] == 'SUCCESS') ? manual_result['data'] : [];

        const anchor_balance_sql = `
             SELECT t.account_id, SUM(t.amount) as total_from_anchor
               FROM transactions t
               JOIN accounts a ON t.account_id = a.id
              WHERE t.date >= ?
                AND a.account_type IN ('checking', 'depository')
           GROUP BY t.account_id
        `;
        const anchor_balance_result = database_module.runDatabaseQuery(anchor_balance_sql, [anchor_date]);

        const anchor_amounts = {};
        if (anchor_balance_result['result'] == 'SUCCESS')
        {
            for (const row of anchor_balance_result['data'])
            {
                anchor_amounts[row['account_id']] = row['total_from_anchor'] || 0;
            }
        }

        const ending_balance_sql = `
             SELECT t.account_id, SUM(t.amount) as total_after
               FROM transactions t
               JOIN accounts a ON t.account_id = a.id
              WHERE t.date > ?
                AND a.account_type IN ('checking', 'depository')
           GROUP BY t.account_id
        `;
        const ending_balance_result = database_module.runDatabaseQuery(ending_balance_sql, [target_date_string]);

        const ending_amounts = {};
        if (ending_balance_result['result'] == 'SUCCESS')
        {
            for (const row of ending_balance_result['data'])
            {
                ending_amounts[row['account_id']] = row['total_after'] || 0;
            }
        }

        const period_tx_sql = `
             SELECT t.id, t.account_id, t.date, t.amount, t.normalized_merchant_name,
                    t.raw_merchant_name, t.category, t.subcategory,
                    a.account_name, a.institution_name, a.custom_display_name
               FROM transactions t
               JOIN accounts a ON t.account_id = a.id
              WHERE t.date >= ? AND t.date <= ?
                AND t.is_pending = 0
                AND a.account_type IN ('checking', 'depository')
           ORDER BY t.date ASC, t.amount ASC
        `;
        const period_tx_result = database_module.runDatabaseQuery(period_tx_sql, [anchor_date, target_date_string]);

        const recurring_entries = [];
        const other_entries_by_account = {};

        if (period_tx_result['result'] == 'SUCCESS')
        {
            for (const tx of period_tx_result['data'])
            {
                const acct_id = tx['account_id'];
                const display_amount = -tx['amount'];
                const tx_display_name = getAccountDisplayName(tx);

                const is_recurring = recurring_detector.isTransactionRecurring(tx, all_detected_patterns)
                    || matchesAnyManualEntry(tx, manual_entries);

                if (is_recurring)
                {
                    const entry = {};
                    entry['date'] = tx['date'];
                    entry['description'] = tx['normalized_merchant_name'] || tx['category'] || 'Transaction';
                    entry['amount'] = display_amount;
                    entry['account_id'] = acct_id;
                    entry['account_display_name'] = tx_display_name;
                    entry['running_balance'] = null;
                    entry['type'] = 'recurring';
                    entry['entry_type'] = tx['amount'] < 0 ? 'income' : 'expense';
                    entry['source'] = 'historical';
                    entry['amount_type'] = 'Actual';
                    entry['entry_id'] = null;
                    recurring_entries.push(entry);
                }
                else
                {
                    if (!other_entries_by_account[acct_id])
                    {
                        other_entries_by_account[acct_id] = {};
                        other_entries_by_account[acct_id]['total'] = 0;
                        other_entries_by_account[acct_id]['details'] = [];
                        other_entries_by_account[acct_id]['display_name'] = tx_display_name;
                    }
                    other_entries_by_account[acct_id]['total'] = other_entries_by_account[acct_id]['total'] + display_amount;
                    const detail_item = {};
                    detail_item['date'] = tx['date'];
                    detail_item['description'] = tx['normalized_merchant_name'] || tx['category'] || 'Transaction';
                    detail_item['amount'] = display_amount;
                    other_entries_by_account[acct_id]['details'].push(detail_item);
                }
            }
        }

        const account_starting_balances = {};
        const account_ending_balances = {};
        for (const acct of accounts_result['data'])
        {
            const acct_id = acct['id'];
            const current_bal = acct['current_balance'] || 0;
            account_starting_balances[acct_id] = Math.round((current_bal + (anchor_amounts[acct_id] || 0)) * 100) / 100;
            account_ending_balances[acct_id] = Math.round((current_bal + (ending_amounts[acct_id] || 0)) * 100) / 100;
        }

        markInterAccountTransfers(recurring_entries);

        const account_running = {};
        for (const acct of accounts_result['data'])
        {
            account_running[acct['id']] = account_starting_balances[acct['id']];
        }

        const past_ledger = [];

        for (const r_entry of recurring_entries)
        {
            if (r_entry['entry_type'] == 'transfer') continue;

            const acct_id = r_entry['account_id'];
            account_running[acct_id] = Math.round((account_running[acct_id] + r_entry['amount']) * 100) / 100;
            r_entry['running_balance'] = account_running[acct_id];
            past_ledger.push(r_entry);
        }

        for (const acct_id_str of Object.keys(other_entries_by_account))
        {
            const acct_id = parseInt(acct_id_str);
            const other_data = other_entries_by_account[acct_id];
            if (other_data['details'].length == 0) continue;

            const other_total = Math.round(other_data['total'] * 100) / 100;
            account_running[acct_id] = Math.round((account_running[acct_id] + other_total) * 100) / 100;

            const other_description = other_total >= 0 ? 'Other deposits' : 'Other spending';

            const other_entry = {};
            other_entry['date'] = anchor_date;
            other_entry['description'] = other_description;
            other_entry['amount'] = other_total;
            other_entry['account_id'] = acct_id;
            other_entry['account_display_name'] = other_data['display_name'];
            other_entry['running_balance'] = account_running[acct_id];
            other_entry['type'] = 'other';
            other_entry['entry_type'] = other_total >= 0 ? 'income' : 'expense';
            other_entry['source'] = 'aggregated';
            other_entry['amount_type'] = 'Actual';
            other_entry['entry_id'] = null;
            other_entry['other_details'] = other_data['details'];
            past_ledger.push(other_entry);
        }

        const past_accounts = [];
        for (const acct of accounts_result['data'])
        {
            const acct_id = acct['id'];
            const acct_summary = {};
            acct_summary['account_id'] = acct_id;
            acct_summary['display_name'] = getAccountDisplayName(acct);
            acct_summary['starting_balance'] = account_starting_balances[acct_id];
            acct_summary['ending_balance'] = account_ending_balances[acct_id];
            past_accounts.push(acct_summary);
        }

        const past_debug = [];
        past_debug.push('=== PAST MODE DEBUG ' + new Date().toISOString() + ' ===');
        past_debug.push('today=' + today_string + ' target=' + target_date_string + ' anchor=' + anchor_date);
        for (const acct of accounts_result['data'])
        {
            const aid = acct['id'];
            past_debug.push('Account ' + aid + ' (' + getAccountDisplayName(acct) + '):');
            past_debug.push('  current_balance=' + acct['current_balance']);
            past_debug.push('  anchor_amounts (SUM from ' + anchor_date + ')=' + (anchor_amounts[aid] || 0));
            past_debug.push('  ending_amounts (SUM after ' + target_date_string + ')=' + (ending_amounts[aid] || 0));
            past_debug.push('  starting_balance=' + account_starting_balances[aid]);
            past_debug.push('  ending_balance=' + account_ending_balances[aid]);
        }
        const detail_tx_sql = `
             SELECT t.id, t.account_id, t.date, t.amount, t.normalized_merchant_name,
                    t.raw_merchant_name, t.is_pending, t.plaid_transaction_id
               FROM transactions t
               JOIN accounts a ON t.account_id = a.id
              WHERE t.date > ?
                AND a.account_type IN ('checking', 'depository')
           ORDER BY t.date ASC, t.amount ASC
        `;
        const detail_tx_result = database_module.runDatabaseQuery(detail_tx_sql, [target_date_string]);
        past_debug.push('--- ALL transactions after ' + target_date_string + ' (including pending) ---');
        if (detail_tx_result['result'] == 'SUCCESS')
        {
            for (const dtx of detail_tx_result['data'])
            {
                past_debug.push('  id=' + dtx['id'] + ' acct=' + dtx['account_id'] + ' date=' + dtx['date'] + ' amt=' + dtx['amount'] + ' pending=' + dtx['is_pending'] + ' merchant=' + (dtx['normalized_merchant_name'] || dtx['raw_merchant_name']) + ' plaid_id=' + (dtx['plaid_transaction_id'] || '').substring(0, 20));
            }
        }
        const past_debug_path = path.join(__dirname, '..', '..', '..', '..', '..', 'temp', 'past_debug.txt');
        try { fs.writeFileSync(past_debug_path, past_debug.join('\n')); } catch (e) { }

        const past_result = {};
        past_result['result'] = 'SUCCESS';
        past_result['mode'] = 'past';
        past_result['anchor_date'] = anchor_date;
        past_result['target_date'] = target_date_string;
        past_result['accounts'] = past_accounts;
        past_result['ledger'] = past_ledger;
        past_result['warnings'] = [];
        past_result['projection_threshold'] = projection_threshold;
        past_result['is_past_date'] = true;
        return past_result;
    }

    const default_anchor = target_date_string.substring(0, 8) + '01';
    const anchor_date = (anchor_override && typeof anchor_override == 'string' && anchor_override >= default_anchor && anchor_override <= target_date_string)
        ? anchor_override
        : default_anchor;

    const needs_reconstruction = default_anchor < today_string;
    const event_start = needs_reconstruction ? default_anchor : today_string;

    const account_balance_map = {};
    const account_display_map = {};
    for (const acct of accounts_result['data'])
    {
        account_balance_map[acct['id']] = acct['current_balance'] || 0;
        account_display_map[acct['id']] = getAccountDisplayName(acct);
    }

    const effective_start_balances = {};
    for (const acct_id_key of Object.keys(account_balance_map))
    {
        effective_start_balances[parseInt(acct_id_key)] = account_balance_map[parseInt(acct_id_key)];
    }

    if (needs_reconstruction)
    {
        const reconstruct_sql = `
             SELECT t.account_id, SUM(t.amount) as total_since_start
               FROM transactions t
               JOIN accounts a ON t.account_id = a.id
              WHERE t.date >= ?
                AND a.account_type IN ('checking', 'depository')
           GROUP BY t.account_id
        `;
        const reconstruct_result = database_module.runDatabaseQuery(reconstruct_sql, [event_start]);

        if (reconstruct_result['result'] == 'SUCCESS')
        {
            for (const row of reconstruct_result['data'])
            {
                const recon_acct_id = row['account_id'];
                if (effective_start_balances.hasOwnProperty(recon_acct_id))
                {
                    effective_start_balances[recon_acct_id] = Math.round((account_balance_map[recon_acct_id] + row['total_since_start']) * 100) / 100;
                }
            }
        }
    }

    const entries_result = database_module.runDatabaseQuery(
        "SELECT * FROM manual_entries WHERE is_active = 1",
        []
    );
    if (entries_result['result'] != 'SUCCESS') return entries_result;

    const all_events = [];

    for (const entry of entries_result['data'])
    {
        if (!entry['source_account_id']) continue;
        if (!account_balance_map.hasOwnProperty(entry['source_account_id'])) continue;

        const entry_events = generateManualEntryEvents(entry, event_start, target_date_string);

        for (const evt of entry_events)
        {
            if (evt['linked_cc_account_id'])
            {
                const cc_info = determineCcPaymentAmount(entry, database_module, evt['date']);
                evt['amount'] = cc_info['amount'];
                evt['amount_type'] = cc_info['amount_type'];
                evt['source'] = 'manual_linked_cc';
            }
            all_events.push(evt);
        }
    }

    const patterns_result = database_module.runDatabaseQuery(
        "SELECT * FROM recurring_patterns",
        []
    );

    if (patterns_result['result'] == 'SUCCESS' && patterns_result['data'].length > 0)
    {
        for (const pattern of patterns_result['data'])
        {
            if (!pattern['account_id']) continue;
            if (!account_balance_map.hasOwnProperty(pattern['account_id'])) continue;

            if (patternMatchesManualEntry(pattern, entries_result['data'])) continue;

            const pattern_events = generateDetectedPatternEvents(pattern, event_start, target_date_string);
            for (const pevt of pattern_events)
            {
                all_events.push(pevt);
            }
        }
    }

    const event_overrides = loadEventOverrides(database_module);
    const filtered_events = applyOverridesToEvents(all_events, event_overrides);

    const deduped_events = [];
    const seen_event_keys = {};
    for (const evt of filtered_events)
    {
        const evt_key = evt['date'] + ':' + evt['account_id'] + ':' + (evt['description'] || '').toLowerCase().trim();
        if (seen_event_keys[evt_key]) continue;
        seen_event_keys[evt_key] = true;
        deduped_events.push(evt);
    }

    deduped_events.sort(compareEventsForSort);

    const running_balances = {};
    for (const acct_id_str of Object.keys(account_balance_map))
    {
        running_balances[parseInt(acct_id_str)] = effective_start_balances[parseInt(acct_id_str)];
    }

    const warnings = [];
    const account_worst_flag = {};
    const account_worst_flag_date = {};
    const account_worst_flag_message = {};

    for (const acct_id_str of Object.keys(account_balance_map))
    {
        account_worst_flag[parseInt(acct_id_str)] = 'none';
        account_worst_flag_date[parseInt(acct_id_str)] = null;
        account_worst_flag_message[parseInt(acct_id_str)] = null;
    }

    const ledger = [];
    const anchor_balances = {};

    for (const evt of deduped_events)
    {
        const acct_id = evt['account_id'];
        const current_balance = running_balances[acct_id] || 0;

        let new_balance = current_balance;
        if (evt['entry_type'] == 'income')
        {
            new_balance = current_balance + evt['amount'];
        }
        if (evt['entry_type'] == 'expense')
        {
            new_balance = current_balance - evt['amount'];
        }

        new_balance = Math.round(new_balance * 100) / 100;
        running_balances[acct_id] = new_balance;

        const is_before_anchor = evt['date'] < anchor_date;

        if (is_before_anchor)
        {
            anchor_balances[acct_id] = new_balance;
        }

        if (!is_before_anchor)
        {
            const ledger_source = evt['source'] || 'manual';

            const ledger_entry = {};
            ledger_entry['date'] = evt['date'];
            ledger_entry['description'] = evt['description'];
            ledger_entry['amount'] = evt['entry_type'] == 'income' ? evt['amount'] : -evt['amount'];
            ledger_entry['account_id'] = acct_id;
            ledger_entry['account_display_name'] = account_display_map[acct_id] || 'Unknown Account';
            ledger_entry['running_balance'] = new_balance;
            ledger_entry['amount_type'] = evt['amount_type'] || 'Actual';
            ledger_entry['entry_type'] = evt['entry_type'];
            ledger_entry['type'] = 'recurring';
            ledger_entry['source'] = ledger_source;
            ledger_entry['entry_id'] = evt['entry_id'] || null;
            ledger_entry['pattern_id'] = evt['pattern_id'] || null;
            ledger.push(ledger_entry);
        }

        if (new_balance < 0)
        {
            const warning_msg = 'Account will overdraw by $' + Math.abs(new_balance).toFixed(2) + ' after ' + evt['description'] + ' on ' + evt['date'];
            const warning = {};
            warning['type'] = 'red';
            warning['account'] = account_display_map[acct_id] || 'Unknown';
            warning['account_id'] = acct_id;
            warning['date'] = evt['date'];
            warning['balance'] = new_balance;
            warning['message'] = warning_msg;
            warnings.push(warning);

            if (account_worst_flag[acct_id] != 'red')
            {
                account_worst_flag[acct_id] = 'red';
                account_worst_flag_date[acct_id] = evt['date'];
                account_worst_flag_message[acct_id] = warning_msg;
            }
        }
        if (new_balance >= 0 && new_balance < projection_threshold)
        {
            const warning_msg = 'Balance drops to $' + new_balance.toFixed(2) + ' after ' + evt['description'] + ' on ' + evt['date'];
            const warning = {};
            warning['type'] = 'yellow';
            warning['account'] = account_display_map[acct_id] || 'Unknown';
            warning['account_id'] = acct_id;
            warning['date'] = evt['date'];
            warning['balance'] = new_balance;
            warning['message'] = warning_msg;
            warnings.push(warning);

            if (account_worst_flag[acct_id] == 'none')
            {
                account_worst_flag[acct_id] = 'yellow';
                account_worst_flag_date[acct_id] = evt['date'];
                account_worst_flag_message[acct_id] = warning_msg;
            }
        }
    }

    const accounts_summary = [];
    for (const acct of accounts_result['data'])
    {
        const acct_id = acct['id'];
        const starting_bal = anchor_balances.hasOwnProperty(acct_id)
            ? anchor_balances[acct_id]
            : effective_start_balances[acct_id] || 0;
        const ending_bal = running_balances[acct_id] !== undefined
            ? running_balances[acct_id]
            : acct['current_balance'] || 0;
        accounts_summary.push(buildAccountSummary(
            acct,
            ending_bal,
            account_worst_flag[acct_id] || 'none',
            account_worst_flag_date[acct_id] || null,
            account_worst_flag_message[acct_id] || null
        ));
        accounts_summary[accounts_summary.length - 1]['starting_balance'] = starting_bal;
    }

    const debug_lines = [];
    debug_lines.push('=== PROJECTION DEBUG ' + new Date().toISOString() + ' ===');
    debug_lines.push('today=' + today_string + ' target=' + target_date_string + ' anchor=' + anchor_date + ' default_anchor=' + default_anchor + ' event_start=' + event_start + ' needs_recon=' + needs_reconstruction);
    debug_lines.push('current_balances=' + JSON.stringify(account_balance_map));
    debug_lines.push('effective_start_balances=' + JSON.stringify(effective_start_balances));
    debug_lines.push('--- MANUAL ENTRIES (' + entries_result['data'].length + ') ---');
    for (const me of entries_result['data'])
    {
        debug_lines.push('  id=' + me['id'] + ' desc=' + me['description'] + ' type=' + me['entry_type'] + ' amt=' + me['amount'] + ' freq=' + me['frequency'] + ' acct=' + me['source_account_id'] + ' active=' + me['is_active'] + ' dom=' + me['day_of_month']);
    }
    debug_lines.push('--- PATTERNS (' + (patterns_result['result'] == 'SUCCESS' ? patterns_result['data'].length : 0) + ') ---');
    if (patterns_result['result'] == 'SUCCESS')
    {
        for (const pt of patterns_result['data'])
        {
            const was_skipped_acct = !account_balance_map.hasOwnProperty(pt['account_id']);
            const was_skipped_dedup = !was_skipped_acct && patternMatchesManualEntry(pt, entries_result['data']);
            debug_lines.push('  id=' + pt['id'] + ' desc=' + pt['description'] + ' type=' + pt['pattern_type'] + ' amt=' + pt['typical_amount'] + ' acct=' + pt['account_id'] + ' freq_days=' + pt['frequency_days'] + ' SKIP_ACCT=' + was_skipped_acct + ' SKIP_DEDUP=' + was_skipped_dedup);
        }
    }
    debug_lines.push('--- OVERRIDES (' + event_overrides.length + ') ---');
    for (const ov of event_overrides)
    {
        debug_lines.push('  id=' + ov['id'] + ' type=' + ov['override_type'] + ' source=' + ov['source_type'] + ':' + ov['source_id'] + ' date=' + ov['override_date'] + ' amt=' + ov['override_amount']);
    }
    debug_lines.push('--- EVENTS: all=' + all_events.length + ' filtered=' + filtered_events.length + ' deduped=' + deduped_events.length + ' ledger=' + ledger.length + ' ---');
    for (const le of ledger)
    {
        debug_lines.push('  ' + le['date'] + ' ' + le['description'] + ' ' + le['amount'] + ' acct=' + le['account_id'] + ' src=' + le['source']);
    }
    const debug_path = path.join(__dirname, '..', '..', '..', '..', '..', 'temp', 'projection_debug.txt');
    try { fs.writeFileSync(debug_path, debug_lines.join('\n')); } catch (e) { }

    const projection_result = {};
    projection_result['result'] = 'SUCCESS';
    projection_result['mode'] = 'future';
    projection_result['anchor_date'] = anchor_date;
    projection_result['target_date'] = target_date_string;
    projection_result['accounts'] = accounts_summary;
    projection_result['ledger'] = ledger;
    projection_result['warnings'] = warnings;
    projection_result['projection_threshold'] = projection_threshold;
    return projection_result;
}

function getCalendarFlags(year, month, database_module)
{
    if (!year || typeof year != 'number') return { result: 'ERROR', message: 'invalid year parameter' };
    if (!month || typeof month != 'number' || month < 1 || month > 12) return { result: 'ERROR', message: 'invalid month parameter' };
    if (!database_module) return { result: 'ERROR', message: 'missing database_module parameter' };

    const last_day_date = new Date(Date.UTC(year, month, 0));
    const target_date = last_day_date.toISOString().slice(0, 10);
    const days_in_month = last_day_date.getUTCDate();

    const projection = calculateProjection(target_date, database_module);
    if (projection['result'] != 'SUCCESS') return projection;

    const projection_threshold = projection['projection_threshold'];
    const today_string = getTodayString();

    const account_timelines = {};
    for (const acct_summary of projection['accounts'])
    {
        const acct_id = acct_summary['account_id'];
        account_timelines[acct_id] = [];
        account_timelines[acct_id].push({
            date: today_string,
            balance: acct_summary['starting_balance']
        });
    }

    for (const ledger_entry of projection['ledger'])
    {
        const acct_id = ledger_entry['account_id'];
        if (!account_timelines[acct_id]) continue;
        account_timelines[acct_id].push({
            date: ledger_entry['date'],
            balance: ledger_entry['running_balance']
        });
    }

    const month_prefix = year + '-' + String(month).padStart(2, '0');
    const acct_ids = Object.keys(account_timelines);
    const flags = {};

    const event_dates = {};
    for (const ledger_entry of projection['ledger'])
    {
        if (!event_dates[ledger_entry['date']])
        {
            event_dates[ledger_entry['date']] = [];
        }
        event_dates[ledger_entry['date']].push(ledger_entry['entry_type']);
    }

    const past_event_dates = {};
    const past_tx_sql = `
         SELECT t.account_id, t.date, t.amount, t.normalized_merchant_name,
                t.raw_merchant_name, t.category
           FROM transactions t
           JOIN accounts a ON t.account_id = a.id
          WHERE t.date >= ?
            AND t.date <= ?
            AND t.is_pending = 0
            AND a.account_type IN ('checking', 'depository')
    `;
    const first_day_string = month_prefix + '-01';
    const last_day_string = month_prefix + '-' + String(days_in_month).padStart(2, '0');
    const past_tx_result = database_module.runDatabaseQuery(past_tx_sql, [first_day_string, last_day_string]);

    const calendar_patterns = detectAllPatternsForPast(database_module);

    if (past_tx_result['result'] == 'SUCCESS')
    {
        const recurring_past_tx = [];
        for (const ptx of past_tx_result['data'])
        {
            if (!recurring_detector.isTransactionRecurring(ptx, calendar_patterns)) continue;
            const entry = {};
            entry['date'] = ptx['date'];
            entry['amount'] = -ptx['amount'];
            entry['account_id'] = ptx['account_id'];
            entry['entry_type'] = ptx['amount'] < 0 ? 'income' : 'expense';
            recurring_past_tx.push(entry);
        }

        markInterAccountTransfers(recurring_past_tx);

        for (const rtx of recurring_past_tx)
        {
            if (rtx['entry_type'] == 'transfer') continue;

            if (!past_event_dates[rtx['date']])
            {
                past_event_dates[rtx['date']] = [];
            }
            past_event_dates[rtx['date']].push(rtx['entry_type']);
        }
    }

    for (let day = 1; day <= days_in_month; day++)
    {
        const day_string = month_prefix + '-' + String(day).padStart(2, '0');

        if (day_string <= today_string)
        {
            if (past_event_dates[day_string])
            {
                let has_past_income = false;
                let has_past_expense = false;
                for (const ptype of past_event_dates[day_string])
                {
                    if (ptype == 'income') has_past_income = true;
                    if (ptype == 'expense') has_past_expense = true;
                }
                const past_flag = {};
                if (has_past_income) past_flag['has_income'] = true;
                if (has_past_expense) past_flag['has_expense'] = true;
                if (past_flag['has_income'] || past_flag['has_expense'])
                {
                    flags[day_string] = past_flag;
                }
            }
            continue;
        }

        let worst_balance = null;

        for (const acct_id_str of acct_ids)
        {
            const timeline = account_timelines[parseInt(acct_id_str)];
            let last_balance = null;
            for (const entry of timeline)
            {
                if (entry['date'] <= day_string)
                {
                    last_balance = entry['balance'];
                }
            }
            if (last_balance === null) continue;
            if (worst_balance === null || last_balance < worst_balance)
            {
                worst_balance = last_balance;
            }
        }

        const day_flag = {};

        if (worst_balance !== null && worst_balance < 0)
        {
            day_flag['warning'] = 'red';
        }
        if (worst_balance !== null && worst_balance >= 0 && worst_balance < projection_threshold)
        {
            day_flag['warning'] = 'yellow';
        }

        if (event_dates[day_string])
        {
            let has_income = false;
            let has_expense = false;
            for (const etype of event_dates[day_string])
            {
                if (etype == 'income') has_income = true;
                if (etype == 'expense') has_expense = true;
            }
            if (has_income) day_flag['has_income'] = true;
            if (has_expense) day_flag['has_expense'] = true;
        }

        if (day_flag['warning'] || day_flag['has_income'] || day_flag['has_expense'])
        {
            flags[day_string] = day_flag;
        }
    }

    const flags_result = {};
    flags_result['result'] = 'SUCCESS';
    flags_result['flags'] = flags;
    return flags_result;
}

function generateManualEntryEventsExported(entry, start_date, end_date)
{
    return generateManualEntryEvents(entry, start_date, end_date);
}

module.exports = {
    calculateProjection: calculateProjection,
    getCalendarFlags: getCalendarFlags,
    generateManualEntryEvents: generateManualEntryEventsExported,
    determineCcPaymentAmount: determineCcPaymentAmount,
    generateDetectedPatternEvents: generateDetectedPatternEvents,
    patternMatchesManualEntry: patternMatchesManualEntry,
    markInterAccountTransfers: markInterAccountTransfers,
    matchesAnyManualEntry: matchesAnyManualEntry,
    applyOverridesToEvents: applyOverridesToEvents
};
