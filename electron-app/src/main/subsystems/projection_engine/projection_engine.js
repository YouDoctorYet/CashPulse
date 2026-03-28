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

function adjustDateToDayOfMonth(date_string, day_of_month)
{
    const date_obj = new Date(date_string + 'T12:00:00Z');
    const year = date_obj.getUTCFullYear();
    const month = date_obj.getUTCMonth();
    const last_day_of_month = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const adjusted_day = Math.min(day_of_month, last_day_of_month);
    return new Date(Date.UTC(year, month, adjusted_day)).toISOString().slice(0, 10);
}

function generatePatternEvents(pattern, start_date, end_date)
{
    const frequency_days = pattern['frequency_days'];
    if (!frequency_days || frequency_days <= 0) return [];

    const effective_amount = (pattern['is_user_override'] && pattern['override_amount'])
        ? pattern['override_amount']
        : pattern['typical_amount'];

    const override_dom = (pattern['is_user_override'] && pattern['override_day_of_month'])
        ? pattern['override_day_of_month']
        : null;

    let current_date = pattern['next_projected_date'] || null;

    if (!current_date && pattern['last_occurrence_date'])
    {
        current_date = advanceDateByDays(pattern['last_occurrence_date'], frequency_days);
    }
    if (!current_date) return [];

    let safety_counter = 0;
    while (current_date <= start_date && safety_counter < 500)
    {
        current_date = advanceDateByDays(current_date, frequency_days);
        safety_counter++;
    }
    if (safety_counter >= 500) return [];

    const events = [];
    safety_counter = 0;

    while (current_date <= end_date && safety_counter < 500)
    {
        let event_date = current_date;

        if (override_dom)
        {
            event_date = adjustDateToDayOfMonth(current_date, override_dom);
        }

        if (event_date > start_date && event_date <= end_date)
        {
            const event = {};
            event['date'] = event_date;
            event['pattern_id'] = pattern['id'];
            event['account_id'] = pattern['account_id'];
            event['description'] = pattern['description'];
            event['pattern_type'] = pattern['pattern_type'];
            event['amount'] = effective_amount;
            event['label'] = 'Projected';
            events.push(event);
        }

        current_date = advanceDateByDays(current_date, frequency_days);
        safety_counter++;
    }

    return events;
}

function compareEventDates(event_a, event_b)
{
    if (event_a['date'] < event_b['date']) return -1;
    if (event_a['date'] > event_b['date']) return 1;
    return 0;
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

function calculateProjection(target_date_string, database_module)
{
    if (!target_date_string) return { result: 'ERROR', message: 'missing target_date_string parameter' };
    if (typeof target_date_string != 'string') return { result: 'ERROR', message: 'target_date_string must be a string' };
    if (!database_module) return { result: 'ERROR', message: 'missing database_module parameter' };

    const today_string = getTodayString();

    if (target_date_string <= today_string)
    {
        const empty_result = {};
        empty_result['result'] = 'SUCCESS';
        empty_result['target_date'] = target_date_string;
        empty_result['account_balances'] = [];
        empty_result['events'] = [];
        empty_result['warnings'] = [];
        empty_result['has_red_warning'] = false;
        empty_result['has_yellow_warning'] = false;
        empty_result['projection_threshold'] = loadProjectionThreshold(database_module);
        return empty_result;
    }

    const accounts_result = database_module.runDatabaseQuery(
        `SELECT id, account_name, account_type, current_balance
           FROM accounts
          WHERE account_type IN ('checking', 'depository', 'savings')`,
        []
    );
    if (accounts_result['result'] != 'SUCCESS') return accounts_result;

    const projection_threshold = loadProjectionThreshold(database_module);

    const account_balance_map = {};
    const account_name_map = {};
    for (const acct of accounts_result['data'])
    {
        account_balance_map[acct['id']] = acct['current_balance'] || 0;
        account_name_map[acct['id']] = acct['account_name'];
    }

    const patterns_result = database_module.runDatabaseQuery(
        'SELECT * FROM recurring_patterns ORDER BY pattern_type, account_id',
        []
    );
    if (patterns_result['result'] != 'SUCCESS') return patterns_result;

    const all_events = [];
    for (const pattern of patterns_result['data'])
    {
        if (!account_balance_map.hasOwnProperty(pattern['account_id'])) continue;

        const pattern_events = generatePatternEvents(pattern, today_string, target_date_string);
        for (const evt of pattern_events)
        {
            all_events.push(evt);
        }
    }

    all_events.sort(compareEventDates);

    const running_balances = {};
    const account_id_list = Object.keys(account_balance_map);
    for (const acct_id_str of account_id_list)
    {
        running_balances[parseInt(acct_id_str)] = account_balance_map[parseInt(acct_id_str)];
    }

    const warnings = [];
    let has_red = false;
    let has_yellow = false;

    for (const evt of all_events)
    {
        const acct_id = evt['account_id'];
        const current_balance = running_balances[acct_id] || 0;

        let new_balance = current_balance;
        if (evt['pattern_type'] == 'paycheck')
        {
            new_balance = current_balance + evt['amount'];
        }
        else
        {
            new_balance = current_balance - evt['amount'];
        }

        running_balances[acct_id] = new_balance;
        evt['running_balance'] = new_balance;
        evt['account_name'] = account_name_map[acct_id] || 'Unknown Account';

        if (new_balance < 0)
        {
            const warning = {};
            warning['type'] = 'red';
            warning['account_id'] = acct_id;
            warning['account_name'] = account_name_map[acct_id] || 'Unknown';
            warning['date'] = evt['date'];
            warning['projected_balance'] = new_balance;
            warnings.push(warning);
            has_red = true;
        }
        else if (new_balance < projection_threshold)
        {
            const warning = {};
            warning['type'] = 'yellow';
            warning['account_id'] = acct_id;
            warning['account_name'] = account_name_map[acct_id] || 'Unknown';
            warning['date'] = evt['date'];
            warning['projected_balance'] = new_balance;
            warnings.push(warning);
            has_yellow = true;
        }
    }

    const account_balances = [];
    for (const acct of accounts_result['data'])
    {
        const summary = {};
        summary['account_id'] = acct['id'];
        summary['account_name'] = acct['account_name'];
        summary['current_balance'] = acct['current_balance'] || 0;
        summary['projected_balance'] = running_balances[acct['id']] !== undefined
            ? running_balances[acct['id']]
            : acct['current_balance'] || 0;
        account_balances.push(summary);
    }

    const projection_result = {};
    projection_result['result'] = 'SUCCESS';
    projection_result['target_date'] = target_date_string;
    projection_result['account_balances'] = account_balances;
    projection_result['events'] = all_events;
    projection_result['warnings'] = warnings;
    projection_result['has_red_warning'] = has_red;
    projection_result['has_yellow_warning'] = has_yellow;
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
    for (const acct_balance of projection['account_balances'])
    {
        const acct_id = acct_balance['account_id'];
        account_timelines[acct_id] = [];
        account_timelines[acct_id].push({
            date: today_string,
            balance: acct_balance['current_balance']
        });
    }

    for (const evt of projection['events'])
    {
        const acct_id = evt['account_id'];
        if (!account_timelines[acct_id]) continue;
        account_timelines[acct_id].push({
            date: evt['date'],
            balance: evt['running_balance']
        });
    }

    const month_prefix = year + '-' + String(month).padStart(2, '0');
    const acct_ids = Object.keys(account_timelines);
    const flags = {};

    for (let day = 1; day <= days_in_month; day++)
    {
        const day_string = month_prefix + '-' + String(day).padStart(2, '0');

        if (day_string <= today_string) continue;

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

        if (worst_balance === null) continue;

        if (worst_balance < 0)
        {
            flags[day_string] = 'red';
        }
        else if (worst_balance < projection_threshold)
        {
            flags[day_string] = 'yellow';
        }
    }

    const flags_result = {};
    flags_result['result'] = 'SUCCESS';
    flags_result['flags'] = flags;
    return flags_result;
}

module.exports = {
    calculateProjection: calculateProjection,
    getCalendarFlags: getCalendarFlags,
    generatePatternEvents: generatePatternEvents
};
