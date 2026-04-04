function advanceDateByDays(date_string, days)
{
    const date_obj = new Date(date_string + 'T12:00:00Z');
    date_obj.setUTCDate(date_obj.getUTCDate() + days);
    return date_obj.toISOString().slice(0, 10);
}

function daysBetweenDates(date_a, date_b)
{
    const d_a = new Date(date_a + 'T12:00:00Z');
    const d_b = new Date(date_b + 'T12:00:00Z');
    return Math.round(Math.abs(d_b - d_a) / (1000 * 60 * 60 * 24));
}

function computeRollingAverage(amount_list)
{
    if (amount_list.length == 0) return 0;
    const limit = Math.min(3, amount_list.length);
    let total = 0;
    for (let i = 0; i < limit; i++)
    {
        total += Math.abs(amount_list[i]);
    }
    return total / limit;
}

function computeMedianAmount(amount_list, max_count)
{
    if (amount_list.length == 0) return 0;
    const limit = Math.min(max_count || 5, amount_list.length);
    const abs_amounts = [];
    for (let i = 0; i < limit; i++)
    {
        abs_amounts.push(Math.abs(amount_list[i]));
    }
    abs_amounts.sort(function(a, b) { return a - b; });
    const mid_index = Math.floor(abs_amounts.length / 2);
    if (abs_amounts.length % 2 == 0)
    {
        return (abs_amounts[mid_index - 1] + abs_amounts[mid_index]) / 2;
    }
    return abs_amounts[mid_index];
}

function isPeerTransfer(raw_merchant, normalized_merchant)
{
    const raw_upper = (raw_merchant || '').toUpperCase();
    const norm_upper = (normalized_merchant || '').toUpperCase();
    const combined_text = raw_upper + ' ' + norm_upper;

    const peer_patterns = [
        'ZELLE', 'VENMO', 'CASHAPP', 'CASH APP',
        'SQUARE CASH', 'APPLE CASH', 'GOOGLE PAY TRANSFER'
    ];

    for (const peer_pattern of peer_patterns)
    {
        if (combined_text.indexOf(peer_pattern) >= 0) return true;
    }

    return false;
}

function groupByAmountSimilarity(transaction_list, tolerance)
{
    const amount_groups = [];

    for (const tx of transaction_list)
    {
        const abs_amt = Math.abs(tx['amount']);
        let placed = false;

        for (const group_item of amount_groups)
        {
            const group_median = Math.abs(group_item['reference_amount']);
            if (abs_amt >= group_median * (1 - tolerance) && abs_amt <= group_median * (1 + tolerance))
            {
                group_item['transactions'].push(tx);
                placed = true;
                break;
            }
        }

        if (!placed)
        {
            const new_group = {};
            new_group['reference_amount'] = tx['amount'];
            new_group['transactions'] = [tx];
            amount_groups.push(new_group);
        }
    }

    return amount_groups;
}

function groupTransactionsByKey(transaction_list, key_function)
{
    const groups = {};
    for (const tx of transaction_list)
    {
        const group_key = key_function(tx);
        if (!groups[group_key])
        {
            groups[group_key] = [];
        }
        groups[group_key].push(tx);
    }
    return groups;
}

function countIntervalMatches(sorted_date_list, min_days, max_days)
{
    let match_count = 0;
    for (let i = 0; i < sorted_date_list.length - 1; i++)
    {
        const diff = daysBetweenDates(sorted_date_list[i], sorted_date_list[i + 1]);
        if (diff >= min_days && diff <= max_days)
        {
            match_count++;
        }
    }
    return match_count;
}

function detectPaycheckDeposits(database_module)
{
    const query_sql = `
        SELECT t.account_id, t.date, t.amount, t.raw_merchant_name,
               t.normalized_merchant_name, a.account_name
          FROM transactions t
          JOIN accounts a ON t.account_id = a.id
         WHERE t.amount < 0
           AND t.is_pending = 0
           AND a.account_type IN ('checking', 'depository', 'savings')
         ORDER BY t.account_id ASC, t.date DESC
    `;
    const query_result = database_module.runDatabaseQuery(query_sql, []);
    if (query_result['result'] != 'SUCCESS') return [];

    const filtered_deposits = [];
    for (const tx of query_result['data'])
    {
        if (isPeerTransfer(tx['raw_merchant_name'], tx['normalized_merchant_name'])) continue;
        filtered_deposits.push(tx);
    }

    const account_groups = groupTransactionsByKey(
        filtered_deposits,
        function(tx) { return String(tx['account_id']); }
    );

    const detected_patterns = [];

    const group_keys = Object.keys(account_groups);
    for (const group_key of group_keys)
    {
        const tx_list = account_groups[group_key];
        if (tx_list.length < 3) continue;

        const account_id = tx_list[0]['account_id'];

        const amount_clusters = groupByAmountSimilarity(tx_list, 0.10);

        let best_cluster = null;
        let best_amount = 0;

        for (const cluster_item of amount_clusters)
        {
            const cluster_txns = cluster_item['transactions'];
            if (cluster_txns.length < 3) continue;

            const cluster_dates = [];
            for (const ctx of cluster_txns)
            {
                cluster_dates.push(ctx['date']);
            }

            const bi_weekly_hits = countIntervalMatches(cluster_dates, 9, 19);
            if (bi_weekly_hits < 2) continue;

            const cluster_amounts = [];
            for (const ctx of cluster_txns)
            {
                cluster_amounts.push(ctx['amount']);
            }
            const median_val = computeMedianAmount(cluster_amounts, 5);

            if (median_val > best_amount)
            {
                best_amount = median_val;
                best_cluster = cluster_item;
            }
        }

        if (!best_cluster) continue;

        const best_amounts = [];
        const best_dates = [];
        for (const ctx of best_cluster['transactions'])
        {
            best_amounts.push(ctx['amount']);
            best_dates.push(ctx['date']);
        }

        const typical_amount = computeMedianAmount(best_amounts, 5);
        const last_date = best_dates[0];
        const next_date = advanceDateByDays(last_date, 14);

        const pattern = {};
        pattern['pattern_type'] = 'paycheck';
        pattern['account_id'] = account_id;
        pattern['description'] = 'Paycheck';
        pattern['typical_amount'] = typical_amount;
        pattern['frequency_days'] = 14;
        pattern['last_occurrence_date'] = last_date;
        pattern['next_projected_date'] = next_date;
        detected_patterns.push(pattern);
    }

    return detected_patterns;
}

function detectRecurringExpenses(database_module)
{
    const query_sql = `
        SELECT t.account_id, t.date, t.amount, t.normalized_merchant_name,
               t.raw_merchant_name, a.account_name, a.account_type
          FROM transactions t
          JOIN accounts a ON t.account_id = a.id
         WHERE t.amount > 0
           AND t.is_pending = 0
           AND a.account_type IN ('checking', 'depository')
         ORDER BY t.account_id ASC, t.normalized_merchant_name ASC, t.date DESC
    `;
    const query_result = database_module.runDatabaseQuery(query_sql, []);
    if (query_result['result'] != 'SUCCESS') return [];

    const filtered_expenses = [];
    for (const tx of query_result['data'])
    {
        if (isPeerTransfer(tx['raw_merchant_name'], tx['normalized_merchant_name'])) continue;
        filtered_expenses.push(tx);
    }

    const merchant_groups = groupTransactionsByKey(
        filtered_expenses,
        function(tx)
        {
            const rent_key = extractRentGroupKey(
                tx['raw_merchant_name'],
                tx['normalized_merchant_name'],
                tx['category']
            );
            if (rent_key) return String(tx['account_id']) + '::RENT::' + rent_key;
            return String(tx['account_id']) + '::' + tx['normalized_merchant_name'];
        }
    );

    const detected_patterns = [];

    const group_keys = Object.keys(merchant_groups);
    for (const group_key of group_keys)
    {
        const tx_list = merchant_groups[group_key];
        const is_rent_group = group_key.indexOf('::RENT::') >= 0;
        const min_count = is_rent_group ? 2 : 3;
        if (tx_list.length < min_count) continue;

        const account_id = tx_list[0]['account_id'];
        const merchant_name = tx_list[0]['normalized_merchant_name'];

        const date_list = [];
        const amount_list = [];
        for (const tx of tx_list)
        {
            date_list.push(tx['date']);
            amount_list.push(tx['amount']);
        }

        const interval_min = is_rent_group ? 20 : 25;
        const interval_max = is_rent_group ? 65 : 35;
        const monthly_matches = countIntervalMatches(date_list, interval_min, interval_max);
        const min_matches = is_rent_group ? 1 : 2;
        if (monthly_matches < min_matches) continue;

        const base_amount = amount_list[0];
        let consistent_count = 0;
        for (const amt of amount_list)
        {
            if (amt >= base_amount * 0.8 && amt <= base_amount * 1.2)
            {
                consistent_count++;
            }
        }
        if (consistent_count < min_count) continue;

        const typical_amount = computeMedianAmount(amount_list, 5);
        const last_date = date_list[0];
        const next_date = advanceDateByDays(last_date, 30);

        const pattern = {};
        pattern['pattern_type'] = 'recurring_expense';
        pattern['account_id'] = account_id;
        pattern['description'] = merchant_name || 'Recurring Expense';
        pattern['typical_amount'] = typical_amount;
        pattern['frequency_days'] = 30;
        pattern['last_occurrence_date'] = last_date;
        pattern['next_projected_date'] = next_date;
        detected_patterns.push(pattern);
    }

    return detected_patterns;
}

function detectLargeRecurringOutflows(database_module)
{
    const query_sql = `
        SELECT t.account_id, t.date, t.amount, t.normalized_merchant_name,
               t.raw_merchant_name, t.category, a.account_name
          FROM transactions t
          JOIN accounts a ON t.account_id = a.id
         WHERE t.amount >= 100
           AND t.is_pending = 0
           AND a.account_type IN ('checking', 'depository')
         ORDER BY t.account_id ASC, t.date DESC
    `;
    const query_result = database_module.runDatabaseQuery(query_sql, []);
    if (query_result['result'] != 'SUCCESS') return [];

    const filtered_tx = [];
    for (const tx of query_result['data'])
    {
        if (isPeerTransfer(tx['raw_merchant_name'], tx['normalized_merchant_name'])) continue;
        filtered_tx.push(tx);
    }

    const account_groups = {};
    for (const tx of filtered_tx)
    {
        const acct_key = String(tx['account_id']);
        if (!account_groups[acct_key])
        {
            account_groups[acct_key] = [];
        }
        account_groups[acct_key].push(tx);
    }

    const detected_patterns = [];
    const acct_keys = Object.keys(account_groups);

    for (const acct_key of acct_keys)
    {
        const all_tx = account_groups[acct_key];
        const amount_clusters = [];

        for (const tx of all_tx)
        {
            let found_cluster = false;
            for (const cluster of amount_clusters)
            {
                const cluster_median = cluster['representative_amount'];
                if (tx['amount'] >= cluster_median * 0.90 && tx['amount'] <= cluster_median * 1.10)
                {
                    cluster['transactions'].push(tx);
                    found_cluster = true;
                    break;
                }
            }
            if (!found_cluster)
            {
                const new_cluster = {};
                new_cluster['representative_amount'] = tx['amount'];
                new_cluster['transactions'] = [tx];
                amount_clusters.push(new_cluster);
            }
        }

        for (const cluster of amount_clusters)
        {
            const cluster_tx = cluster['transactions'];
            if (cluster_tx.length < 3) continue;

            const cluster_dates = [];
            const cluster_amounts = [];
            for (const ctx of cluster_tx)
            {
                cluster_dates.push(ctx['date']);
                cluster_amounts.push(ctx['amount']);
            }

            const monthly_matches = countIntervalMatches(cluster_dates, 25, 35);
            if (monthly_matches < 2) continue;

            const account_id = parseInt(acct_key);
            const typical_amount = computeMedianAmount(cluster_amounts, 5);
            const last_date = cluster_dates[0];
            const next_date = advanceDateByDays(last_date, 30);

            const best_description = cluster_tx[0]['normalized_merchant_name']
                || cluster_tx[0]['raw_merchant_name']
                || 'Recurring Payment';

            const pattern = {};
            pattern['pattern_type'] = 'recurring_expense';
            pattern['account_id'] = account_id;
            pattern['description'] = best_description;
            pattern['typical_amount'] = typical_amount;
            pattern['frequency_days'] = 30;
            pattern['last_occurrence_date'] = last_date;
            pattern['next_projected_date'] = next_date;
            detected_patterns.push(pattern);
        }
    }

    return detected_patterns;
}

function isRecurringCategory(category_value, subcategory_value)
{
    const upper_cat = (category_value || '').toUpperCase();
    const upper_sub = (subcategory_value || '').toUpperCase();
    const combined = upper_cat + ' ' + upper_sub;

    if (combined.indexOf('LOAN_PAYMENTS') >= 0) return 'loan_payment';
    if (combined.indexOf('LOAN PAYMENTS') >= 0) return 'loan_payment';
    if (combined.indexOf('CREDIT_CARD') >= 0) return 'cc_payment';
    if (combined.indexOf('CREDIT CARD') >= 0) return 'cc_payment';
    if (combined.indexOf('RENT') >= 0) return 'rent';
    if (combined.indexOf('UTILITIES') >= 0) return 'utility';
    if (combined.indexOf('INSURANCE') >= 0) return 'insurance';
    if (combined.indexOf('MORTGAGE') >= 0) return 'mortgage';
    if (combined.indexOf('INTERNET') >= 0 && combined.indexOf('TELECOMMUNICATION') >= 0) return 'utility';
    if (combined.indexOf('PHONE') >= 0 && combined.indexOf('TELECOMMUNICATION') >= 0) return 'utility';

    return null;
}

function isCreditCardPaymentCategory(category_value)
{
    if (!category_value) return false;
    const upper_category = category_value.toUpperCase();
    if (upper_category.indexOf('CREDIT_CARD') >= 0) return true;
    if (upper_category.indexOf('CREDIT CARD') >= 0) return true;
    if (upper_category.indexOf('LOAN_PAYMENTS') >= 0) return true;
    if (upper_category.indexOf('LOAN PAYMENTS') >= 0) return true;
    if (upper_category.indexOf('TRANSFER') >= 0 && upper_category.indexOf('DEBIT') >= 0) return true;
    if (upper_category.indexOf('TRANSFER') >= 0 && upper_category.indexOf('ACCOUNT') >= 0) return true;
    return false;
}

function isCreditCardPaymentMerchant(raw_merchant, normalized_merchant)
{
    const combined_text = ((raw_merchant || '') + ' ' + (normalized_merchant || '')).toUpperCase();
    const cc_patterns = [
        'CREDIT CARD', 'CC PAYMENT', 'CARD PAYMENT',
        'AUTOPAY', 'AUTO PAY', 'MINIMUM PAYMENT',
        'STATEMENT PAYMENT', 'BILL PAYMENT',
        'CHASE CREDIT', 'CHASE CARD', 'CHASE CRD',
        'CAPITAL ONE', 'CPTL ONE', 'CAP ONE',
        'CITI CARD', 'CITIBANK', 'CITI CREDIT',
        'DISCOVER', 'AMEX', 'AMERICAN EXPRESS',
        'WELLS FARGO CARD', 'BARCLAYS', 'BARCLAY',
        'SYNCHRONY', 'NAVY FEDERAL',
        'US BANK CARD', 'USAA CREDIT',
        'APPLE CARD', 'GOLDMAN SACHS',
        'BANK OF AMERICA CC', 'BOA CC',
        'BILT', 'BILT RENT', 'BILT REWARDS',
        'PAYMENT THANK YOU', 'ONLINE PAYMENT',
        'CREDIT CRD', 'CARD SVC', 'CARD SERVICES'
    ];
    for (const cc_pattern of cc_patterns)
    {
        if (combined_text.indexOf(cc_pattern) >= 0) return true;
    }
    return false;
}

function buildCcPaymentDescription(raw_merchant, normalized_merchant)
{
    const display_name = normalized_merchant || raw_merchant || '';
    if (display_name.length > 0) return display_name;
    return 'Credit Card Payment';
}

function extractCcGroupKey(raw_merchant, normalized_merchant, category)
{
    const combined_upper = ((raw_merchant || '') + ' ' + (normalized_merchant || '')).toUpperCase();

    const cc_key_patterns = [
        { pattern: 'CHASE CREDIT', key: 'CHASE_CC' },
        { pattern: 'CHASE CRD', key: 'CHASE_CC' },
        { pattern: 'CHASE CARD', key: 'CHASE_CC' },
        { pattern: 'CAPITAL ONE', key: 'CAPITAL_ONE_CC' },
        { pattern: 'CPTL ONE', key: 'CAPITAL_ONE_CC' },
        { pattern: 'CAP ONE', key: 'CAPITAL_ONE_CC' },
        { pattern: 'WELLS FARGO CARD', key: 'WF_CC' },
        { pattern: 'WF CREDIT CARD', key: 'WF_CC' },
        { pattern: 'CITI CARD', key: 'CITI_CC' },
        { pattern: 'CITIBANK', key: 'CITI_CC' },
        { pattern: 'CITI CREDIT', key: 'CITI_CC' },
        { pattern: 'AMEX', key: 'AMEX_CC' },
        { pattern: 'AMERICAN EXPRESS', key: 'AMEX_CC' },
        { pattern: 'DISCOVER', key: 'DISCOVER_CC' },
        { pattern: 'BILT', key: 'BILT_CC' },
        { pattern: 'BARCLAYS', key: 'BARCLAYS_CC' },
        { pattern: 'BARCLAY', key: 'BARCLAYS_CC' },
        { pattern: 'SYNCHRONY', key: 'SYNCHRONY_CC' },
        { pattern: 'APPLE CARD', key: 'APPLE_CC' },
        { pattern: 'GOLDMAN SACHS', key: 'APPLE_CC' },
        { pattern: 'BANK OF AMERICA CC', key: 'BOA_CC' },
        { pattern: 'BOA CC', key: 'BOA_CC' },
        { pattern: 'US BANK CARD', key: 'USBANK_CC' },
        { pattern: 'USAA CREDIT', key: 'USAA_CC' },
        { pattern: 'NAVY FEDERAL', key: 'NAVYFED_CC' }
    ];

    for (const entry of cc_key_patterns)
    {
        if (combined_upper.indexOf(entry['pattern']) >= 0) return entry['key'];
    }

    return (normalized_merchant || raw_merchant || category || 'UNKNOWN_CC').toUpperCase().substring(0, 30);
}

function extractRentGroupKey(raw_merchant, normalized_merchant, category)
{
    const combined_upper = ((raw_merchant || '') + ' ' + (normalized_merchant || '')).toUpperCase();

    const rent_patterns = [
        { pattern: 'BILT', key: 'BILT_RENT' },
        { pattern: 'RENT', key: 'RENT' },
        { pattern: 'MORTGAGE', key: 'MORTGAGE' },
        { pattern: 'HOUSING', key: 'HOUSING' }
    ];

    for (const entry of rent_patterns)
    {
        if (combined_upper.indexOf(entry['pattern']) >= 0) return entry['key'];
    }

    return null;
}

function detectCreditCardPayments(database_module)
{
    const query_sql = `
        SELECT t.account_id, t.date, t.amount, t.raw_merchant_name,
               t.normalized_merchant_name, t.category, t.subcategory,
               a.account_name
          FROM transactions t
          JOIN accounts a ON t.account_id = a.id
         WHERE t.amount > 0
           AND t.is_pending = 0
           AND a.account_type IN ('checking', 'depository')
         ORDER BY t.account_id ASC, t.date DESC
    `;
    const query_result = database_module.runDatabaseQuery(query_sql, []);
    if (query_result['result'] != 'SUCCESS') return [];

    const cc_transactions = [];
    for (const tx of query_result['data'])
    {
        const is_cc_category = isCreditCardPaymentCategory(tx['category'])
            || isCreditCardPaymentCategory(tx['subcategory']);
        const is_cc_merchant = isCreditCardPaymentMerchant(
            tx['raw_merchant_name'], tx['normalized_merchant_name']
        );
        if (!is_cc_category && !is_cc_merchant) continue;
        cc_transactions.push(tx);
    }

    if (cc_transactions.length == 0) return [];

    const payment_groups = groupTransactionsByKey(
        cc_transactions,
        function(tx)
        {
            const stable_key = extractCcGroupKey(
                tx['raw_merchant_name'],
                tx['normalized_merchant_name'],
                tx['category']
            );
            return String(tx['account_id']) + '::' + stable_key;
        }
    );

    const detected_patterns = [];

    const group_keys = Object.keys(payment_groups);
    for (const group_key of group_keys)
    {
        const tx_list = payment_groups[group_key];
        if (tx_list.length < 2) continue;

        const account_id = tx_list[0]['account_id'];

        const date_list = [];
        const amount_list = [];
        for (const tx of tx_list)
        {
            date_list.push(tx['date']);
            amount_list.push(tx['amount']);
        }

        const monthly_matches = countIntervalMatches(date_list, 20, 45);
        if (tx_list.length >= 3 && monthly_matches < 1) continue;
        if (tx_list.length == 2 && monthly_matches < 1)
        {
            const gap_days = daysBetweenDates(date_list[0], date_list[1]);
            if (gap_days > 65) continue;
        }

        const typical_amount = computeMedianAmount(amount_list, 5);
        const last_date = date_list[0];
        const next_date = advanceDateByDays(last_date, 30);

        const payment_description = buildCcPaymentDescription(
            tx_list[0]['raw_merchant_name'],
            tx_list[0]['normalized_merchant_name']
        );

        const pattern = {};
        pattern['pattern_type'] = 'cc_payment';
        pattern['account_id'] = account_id;
        pattern['description'] = payment_description;
        pattern['typical_amount'] = typical_amount;
        pattern['frequency_days'] = 30;
        pattern['last_occurrence_date'] = last_date;
        pattern['next_projected_date'] = next_date;
        detected_patterns.push(pattern);
    }

    return detected_patterns;
}

function detectCategoryBasedRecurring(database_module)
{
    const query_sql = `
        SELECT t.account_id, t.date, t.amount, t.raw_merchant_name,
               t.normalized_merchant_name, t.category, t.subcategory,
               a.account_name
          FROM transactions t
          JOIN accounts a ON t.account_id = a.id
         WHERE t.amount > 0
           AND t.is_pending = 0
           AND a.account_type IN ('checking', 'depository')
         ORDER BY t.account_id ASC, t.date DESC
    `;
    const query_result = database_module.runDatabaseQuery(query_sql, []);
    if (query_result['result'] != 'SUCCESS') return [];

    const category_transactions = [];
    for (const tx of query_result['data'])
    {
        const recurring_type = isRecurringCategory(tx['category'], tx['subcategory']);
        if (!recurring_type) continue;
        if (isPeerTransfer(tx['raw_merchant_name'], tx['normalized_merchant_name'])) continue;

        const tx_copy = {};
        tx_copy['account_id'] = tx['account_id'];
        tx_copy['date'] = tx['date'];
        tx_copy['amount'] = tx['amount'];
        tx_copy['raw_merchant_name'] = tx['raw_merchant_name'];
        tx_copy['normalized_merchant_name'] = tx['normalized_merchant_name'];
        tx_copy['category'] = tx['category'];
        tx_copy['subcategory'] = tx['subcategory'];
        tx_copy['recurring_type'] = recurring_type;
        category_transactions.push(tx_copy);
    }

    if (category_transactions.length == 0) return [];

    const category_groups = groupTransactionsByKey(
        category_transactions,
        function(tx) { return String(tx['account_id']) + '::' + tx['recurring_type']; }
    );

    const detected_patterns = [];

    const group_keys = Object.keys(category_groups);
    for (const group_key of group_keys)
    {
        const tx_list = category_groups[group_key];
        if (tx_list.length < 2) continue;

        const account_id = tx_list[0]['account_id'];
        const recurring_type = tx_list[0]['recurring_type'];

        const amount_clusters = groupByAmountSimilarity(tx_list, 0.20);

        for (const cluster of amount_clusters)
        {
            const cluster_tx = cluster['transactions'];
            if (cluster_tx.length < 2) continue;

            const date_list = [];
            const amount_list = [];
            for (const tx of cluster_tx)
            {
                date_list.push(tx['date']);
                amount_list.push(tx['amount']);
            }

            const monthly_matches = countIntervalMatches(date_list, 23, 37);
            if (monthly_matches < 1) continue;

            const typical_amount = computeMedianAmount(amount_list, 5);
            const last_date = date_list[0];
            const next_date = advanceDateByDays(last_date, 30);

            const type_labels = {};
            type_labels['loan_payment'] = 'Loan/CC Payment';
            type_labels['cc_payment'] = 'Credit Card Payment';
            type_labels['rent'] = 'Rent';
            type_labels['utility'] = 'Utilities';
            type_labels['insurance'] = 'Insurance';
            type_labels['mortgage'] = 'Mortgage';

            const best_merchant = cluster_tx[0]['normalized_merchant_name']
                || cluster_tx[0]['raw_merchant_name']
                || '';
            const category_label = type_labels[recurring_type] || 'Recurring Payment';
            const description = best_merchant
                ? best_merchant + ' (' + category_label + ')'
                : category_label;

            let pattern_type = 'recurring_expense';
            if (recurring_type == 'cc_payment' || recurring_type == 'loan_payment')
            {
                pattern_type = 'cc_payment';
            }

            const pattern = {};
            pattern['pattern_type'] = pattern_type;
            pattern['account_id'] = account_id;
            pattern['description'] = description;
            pattern['typical_amount'] = typical_amount;
            pattern['frequency_days'] = 30;
            pattern['last_occurrence_date'] = last_date;
            pattern['next_projected_date'] = next_date;
            detected_patterns.push(pattern);
        }
    }

    return detected_patterns;
}

function isDuplicatePattern(pattern, existing_patterns)
{
    for (const existing of existing_patterns)
    {
        if (existing['account_id'] != pattern['account_id']) continue;
        if (existing['pattern_type'] != pattern['pattern_type']) continue;
        const existing_amount = existing['typical_amount'];
        const new_amount = pattern['typical_amount'];
        if (new_amount >= existing_amount * 0.85 && new_amount <= existing_amount * 1.15)
        {
            return true;
        }
    }
    return false;
}

function mergePatterns(primary_patterns, secondary_patterns)
{
    const merged = [];
    for (const p of primary_patterns) merged.push(p);
    for (const p of secondary_patterns)
    {
        if (!isDuplicatePattern(p, merged))
        {
            merged.push(p);
        }
    }
    return merged;
}

function detectRecurringPatterns(database_module)
{
    if (!database_module) return { result: 'ERROR', message: 'missing database_module parameter' };

    const paycheck_patterns = detectPaycheckDeposits(database_module);
    const expense_patterns = detectRecurringExpenses(database_module);
    const cc_payment_patterns = detectCreditCardPayments(database_module);
    const category_patterns = detectCategoryBasedRecurring(database_module);
    const large_outflow_patterns = detectLargeRecurringOutflows(database_module);

    const all_patterns = [];
    for (const p of paycheck_patterns) all_patterns.push(p);
    for (const p of expense_patterns) all_patterns.push(p);
    for (const p of cc_payment_patterns) all_patterns.push(p);
    const with_category = mergePatterns(all_patterns, category_patterns);
    const combined_patterns = mergePatterns(with_category, large_outflow_patterns);

    const upsert_sql = `
        INSERT INTO recurring_patterns
               (pattern_type, account_id, description, typical_amount, frequency_days,
                last_occurrence_date, next_projected_date)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(pattern_type, account_id, description)
        DO UPDATE SET typical_amount = excluded.typical_amount,
                      last_occurrence_date = excluded.last_occurrence_date,
                      next_projected_date = excluded.next_projected_date,
                      updated_at = datetime('now')
              WHERE is_user_override = 0
    `;

    let saved_count = 0;
    for (const pattern of combined_patterns)
    {
        const upsert_params = [
            pattern['pattern_type'],
            pattern['account_id'],
            pattern['description'],
            pattern['typical_amount'],
            pattern['frequency_days'],
            pattern['last_occurrence_date'],
            pattern['next_projected_date']
        ];
        const upsert_result = database_module.runDatabaseExecute(upsert_sql, upsert_params);
        if (upsert_result['result'] == 'SUCCESS')
        {
            saved_count++;
        }
    }

    const existing_result = database_module.runDatabaseQuery(
        "SELECT id, pattern_type, account_id, description, is_user_override FROM recurring_patterns",
        []
    );
    if (existing_result['result'] == 'SUCCESS')
    {
        for (const existing of existing_result['data'])
        {
            if (existing['is_user_override'] == 1) continue;

            let still_detected = false;
            for (const detected of combined_patterns)
            {
                if (detected['pattern_type'] == existing['pattern_type']
                    && detected['account_id'] == existing['account_id']
                    && detected['description'] == existing['description'])
                {
                    still_detected = true;
                    break;
                }
            }

            if (!still_detected)
            {
                database_module.runDatabaseExecute(
                    "DELETE FROM recurring_patterns WHERE id = ?",
                    [existing['id']]
                );
            }
        }
    }

    const detect_result = {};
    detect_result['result'] = 'SUCCESS';
    detect_result['patterns_found'] = combined_patterns.length;
    detect_result['patterns_saved'] = saved_count;
    return detect_result;
}

function detectAllPatterns(database_module)
{
    if (!database_module) return { result: 'ERROR', message: 'missing database_module parameter' };

    const paycheck_patterns = detectPaycheckDeposits(database_module);
    const expense_patterns = detectRecurringExpenses(database_module);
    const cc_payment_patterns = detectCreditCardPayments(database_module);
    const category_patterns = detectCategoryBasedRecurring(database_module);
    const large_outflow_patterns = detectLargeRecurringOutflows(database_module);

    const all_patterns = [];
    for (const p of paycheck_patterns) all_patterns.push(p);
    for (const p of expense_patterns) all_patterns.push(p);
    for (const p of cc_payment_patterns) all_patterns.push(p);
    const with_category = mergePatterns(all_patterns, category_patterns);
    const combined_patterns = mergePatterns(with_category, large_outflow_patterns);

    const detect_result = {};
    detect_result['result'] = 'SUCCESS';
    detect_result['patterns'] = combined_patterns;
    detect_result['patterns_found'] = combined_patterns.length;
    return detect_result;
}

function saveDetectedPattern(database_module, pattern)
{
    if (!database_module) return { result: 'ERROR', message: 'missing database_module parameter' };
    if (!pattern) return { result: 'ERROR', message: 'missing pattern parameter' };

    const upsert_sql = `
        INSERT INTO recurring_patterns
               (pattern_type, account_id, description, typical_amount, frequency_days,
                last_occurrence_date, next_projected_date)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(pattern_type, account_id, description)
        DO UPDATE SET typical_amount = excluded.typical_amount,
                      last_occurrence_date = excluded.last_occurrence_date,
                      next_projected_date = excluded.next_projected_date,
                      updated_at = datetime('now')
              WHERE is_user_override = 0
    `;

    const upsert_params = [
        pattern['pattern_type'],
        pattern['account_id'],
        pattern['description'],
        pattern['typical_amount'],
        pattern['frequency_days'],
        pattern['last_occurrence_date'],
        pattern['next_projected_date']
    ];

    return database_module.runDatabaseExecute(upsert_sql, upsert_params);
}

function isTransactionRecurring(transaction, patterns_list)
{
    const tx_account_id = transaction['account_id'];
    const tx_amount = Math.abs(transaction['amount']);
    const tx_is_income = transaction['amount'] < 0;

    const tx_category = isRecurringCategory(
        transaction['category'] || '',
        transaction['subcategory'] || ''
    );

    for (const pattern of patterns_list)
    {
        if (pattern['account_id'] != tx_account_id) continue;

        const is_income_pattern = pattern['pattern_type'] == 'paycheck';
        if (tx_is_income != is_income_pattern) continue;

        const pattern_amount = pattern['typical_amount'];
        if (tx_amount >= pattern_amount * 0.70 && tx_amount <= pattern_amount * 1.30)
        {
            if (pattern['pattern_type'] == 'cc_payment')
            {
                if (isCreditCardPaymentCategory(transaction['category'])
                    || isCreditCardPaymentMerchant(transaction['raw_merchant_name'], transaction['normalized_merchant_name']))
                {
                    return true;
                }
                if (tx_category == 'loan_payment' || tx_category == 'cc_payment')
                {
                    return true;
                }
                continue;
            }

            if (pattern['pattern_type'] == 'paycheck')
            {
                return true;
            }

            if (tx_category)
            {
                return true;
            }

            const tx_merchant = (transaction['normalized_merchant_name'] || transaction['raw_merchant_name'] || '').toUpperCase();
            const pattern_desc = (pattern['description'] || '').toUpperCase();

            if (tx_merchant && pattern_desc && tx_merchant.indexOf(pattern_desc) >= 0)
            {
                return true;
            }
            if (tx_merchant && pattern_desc && pattern_desc.indexOf(tx_merchant) >= 0)
            {
                return true;
            }

            if (!tx_merchant || !pattern_desc)
            {
                return true;
            }
        }
    }

    if (tx_category && !tx_is_income)
    {
        return true;
    }

    return false;
}

module.exports = {
    detectRecurringPatterns: detectRecurringPatterns,
    detectAllPatterns: detectAllPatterns,
    saveDetectedPattern: saveDetectedPattern,
    detectPaycheckDeposits: detectPaycheckDeposits,
    detectRecurringExpenses: detectRecurringExpenses,
    detectCreditCardPayments: detectCreditCardPayments,
    detectCategoryBasedRecurring: detectCategoryBasedRecurring,
    detectLargeRecurringOutflows: detectLargeRecurringOutflows,
    isPeerTransfer: isPeerTransfer,
    computeMedianAmount: computeMedianAmount,
    isTransactionRecurring: isTransactionRecurring,
    isRecurringCategory: isRecurringCategory,
    isCreditCardPaymentCategory: isCreditCardPaymentCategory,
    isCreditCardPaymentMerchant: isCreditCardPaymentMerchant
};
