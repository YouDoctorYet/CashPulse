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
        SELECT t.account_id, t.date, t.amount, t.normalized_merchant_name,
               a.account_name
          FROM transactions t
          JOIN accounts a ON t.account_id = a.id
         WHERE t.amount < 0
           AND t.is_pending = 0
           AND a.account_type IN ('checking', 'depository', 'savings')
         ORDER BY t.account_id ASC, t.date DESC
    `;
    const query_result = database_module.runDatabaseQuery(query_sql, []);
    if (query_result['result'] != 'SUCCESS') return [];

    const account_groups = groupTransactionsByKey(
        query_result['data'],
        function(tx) { return String(tx['account_id']); }
    );

    const detected_patterns = [];

    const group_keys = Object.keys(account_groups);
    for (const group_key of group_keys)
    {
        const tx_list = account_groups[group_key];
        if (tx_list.length < 2) continue;

        const account_id = tx_list[0]['account_id'];
        const account_name = tx_list[0]['account_name'];

        const date_list = [];
        const amount_list = [];
        for (const tx of tx_list)
        {
            date_list.push(tx['date']);
            amount_list.push(tx['amount']);
        }

        const bi_weekly_matches = countIntervalMatches(date_list, 9, 19);
        if (bi_weekly_matches < 2) continue;

        const base_amount = Math.abs(amount_list[0]);
        let consistent_count = 0;
        for (const amt of amount_list)
        {
            const abs_amt = Math.abs(amt);
            if (abs_amt >= base_amount * 0.7 && abs_amt <= base_amount * 1.3)
            {
                consistent_count++;
            }
        }
        if (consistent_count < 2) continue;

        const typical_amount = computeRollingAverage(amount_list);
        const last_date = date_list[0];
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
               a.account_name
          FROM transactions t
          JOIN accounts a ON t.account_id = a.id
         WHERE t.amount > 0
           AND t.is_pending = 0
           AND a.account_type IN ('checking', 'depository')
         ORDER BY t.account_id ASC, t.normalized_merchant_name ASC, t.date DESC
    `;
    const query_result = database_module.runDatabaseQuery(query_sql, []);
    if (query_result['result'] != 'SUCCESS') return [];

    const merchant_groups = groupTransactionsByKey(
        query_result['data'],
        function(tx) { return String(tx['account_id']) + '::' + tx['normalized_merchant_name']; }
    );

    const detected_patterns = [];

    const group_keys = Object.keys(merchant_groups);
    for (const group_key of group_keys)
    {
        const tx_list = merchant_groups[group_key];
        if (tx_list.length < 2) continue;

        const account_id = tx_list[0]['account_id'];
        const merchant_name = tx_list[0]['normalized_merchant_name'];

        const date_list = [];
        const amount_list = [];
        for (const tx of tx_list)
        {
            date_list.push(tx['date']);
            amount_list.push(tx['amount']);
        }

        const monthly_matches = countIntervalMatches(date_list, 23, 37);
        if (monthly_matches < 1) continue;

        const base_amount = amount_list[0];
        let consistent_count = 0;
        for (const amt of amount_list)
        {
            if (amt >= base_amount * 0.6 && amt <= base_amount * 1.4)
            {
                consistent_count++;
            }
        }
        if (consistent_count < 2) continue;

        const typical_amount = computeRollingAverage(amount_list);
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

function detectRecurringPatterns(database_module)
{
    if (!database_module) return { result: 'ERROR', message: 'missing database_module parameter' };

    const paycheck_patterns = detectPaycheckDeposits(database_module);
    const expense_patterns = detectRecurringExpenses(database_module);

    const all_patterns = [];
    for (const p of paycheck_patterns) all_patterns.push(p);
    for (const p of expense_patterns) all_patterns.push(p);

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
    for (const pattern of all_patterns)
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

    const detect_result = {};
    detect_result['result'] = 'SUCCESS';
    detect_result['patterns_found'] = all_patterns.length;
    detect_result['patterns_saved'] = saved_count;
    return detect_result;
}

module.exports = {
    detectRecurringPatterns: detectRecurringPatterns,
    detectPaycheckDeposits: detectPaycheckDeposits,
    detectRecurringExpenses: detectRecurringExpenses
};
