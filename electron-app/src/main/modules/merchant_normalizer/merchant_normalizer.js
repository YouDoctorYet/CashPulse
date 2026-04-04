const NORMALIZATION_PATTERNS = [
    { pattern: /^doordash/i, display: 'DoorDash' },
    { pattern: /^uber\s*eats/i, display: 'Uber Eats' },
    { pattern: /^uber\s/i, display: 'Uber' },
    { pattern: /^uber$/i, display: 'Uber' },
    { pattern: /^lyft/i, display: 'Lyft' },
    { pattern: /^amzn\s*mktp/i, display: 'Amazon' },
    { pattern: /^amazon\.com/i, display: 'Amazon' },
    { pattern: /^amazon\s/i, display: 'Amazon' },
    { pattern: /^amazon$/i, display: 'Amazon' },
    { pattern: /^amzn/i, display: 'Amazon' },
    { pattern: /^starbucks/i, display: 'Starbucks' },
    { pattern: /^walmart/i, display: 'Walmart' },
    { pattern: /^target\s/i, display: 'Target' },
    { pattern: /^target$/i, display: 'Target' },
    { pattern: /^costco/i, display: 'Costco' },
    { pattern: /^netflix/i, display: 'Netflix' },
    { pattern: /^spotify/i, display: 'Spotify' },
    { pattern: /^apple\.com/i, display: 'Apple' },
    { pattern: /^apple\s/i, display: 'Apple' },
    { pattern: /^google\s?\*/i, display: 'Google' },
    { pattern: /^grubhub/i, display: 'Grubhub' },
    { pattern: /^mcdonald/i, display: "McDonald's" },
    { pattern: /^chick-fil-a/i, display: 'Chick-fil-A' },
    { pattern: /^chipotle/i, display: 'Chipotle' },
    { pattern: /^venmo/i, display: 'Venmo' },
    { pattern: /^paypal/i, display: 'PayPal' },
    { pattern: /^zelle/i, display: 'Zelle' },
    { pattern: /^whole\s*foods/i, display: 'Whole Foods' },
    { pattern: /^trader\s*joe/i, display: "Trader Joe's" },
    { pattern: /^instacart/i, display: 'Instacart' },
    { pattern: /^hulu/i, display: 'Hulu' },
    { pattern: /^disney\s*\+/i, display: 'Disney+' },
    { pattern: /^hbo\s*max/i, display: 'HBO Max' },
    { pattern: /^max\.com/i, display: 'HBO Max' }
];

let cached_overrides = null;

function loadUserOverrides(database_module)
{
    if (!database_module) return { result: 'ERROR', message: 'missing database_module parameter' };

    const query_result = database_module.runDatabaseQuery(
        'SELECT raw_pattern, display_name FROM merchant_overrides ORDER BY id',
        []
    );

    if (query_result['result'] != 'SUCCESS')
    {
        return { result: 'ERROR', message: query_result['message'] };
    }

    cached_overrides = query_result['data'] || [];

    const load_result = {};
    load_result['result'] = 'SUCCESS';
    load_result['data'] = cached_overrides;
    return load_result;
}

function findUserOverride(raw_name)
{
    if (!cached_overrides) return null;
    if (!raw_name) return null;

    const lower_raw = raw_name.toLowerCase();

    for (let i = 0; i < cached_overrides.length; i++)
    {
        const override_entry = cached_overrides[i];
        const pattern_lower = override_entry['raw_pattern'].toLowerCase();

        if (lower_raw == pattern_lower) return override_entry['display_name'];
        if (lower_raw.indexOf(pattern_lower) == 0) return override_entry['display_name'];
    }

    return null;
}

function applyPatternMatching(raw_name)
{
    if (!raw_name) return null;

    for (let i = 0; i < NORMALIZATION_PATTERNS.length; i++)
    {
        const pattern_entry = NORMALIZATION_PATTERNS[i];
        if (pattern_entry['pattern'].test(raw_name))
        {
            return pattern_entry['display'];
        }
    }

    return null;
}

function normalizeMerchantName(raw_name, plaid_merchant_name, database_module)
{
    if (!raw_name && !plaid_merchant_name) return '';
    if (typeof raw_name != 'string' && typeof plaid_merchant_name != 'string') return '';

    const effective_raw = raw_name || '';

    if (cached_overrides == null && database_module)
    {
        loadUserOverrides(database_module);
    }

    const user_override = findUserOverride(effective_raw);
    if (user_override) return user_override;

    if (plaid_merchant_name && typeof plaid_merchant_name == 'string' && plaid_merchant_name.length > 0)
    {
        return plaid_merchant_name;
    }

    const pattern_match = applyPatternMatching(effective_raw);
    if (pattern_match) return pattern_match;

    return effective_raw;
}

function storeNormalizationOverride(raw_pattern, display_name, database_module)
{
    if (!raw_pattern) return { result: 'ERROR', message: 'missing raw_pattern parameter' };
    if (typeof raw_pattern != 'string') return { result: 'ERROR', message: 'raw_pattern must be a string' };
    if (!display_name) return { result: 'ERROR', message: 'missing display_name parameter' };
    if (typeof display_name != 'string') return { result: 'ERROR', message: 'display_name must be a string' };
    if (!database_module) return { result: 'ERROR', message: 'missing database_module parameter' };

    const upsert_sql = `
        INSERT INTO merchant_overrides (raw_pattern, display_name, updated_at)
             VALUES (?, ?, datetime('now'))
        ON CONFLICT(raw_pattern)
        DO UPDATE SET display_name = excluded.display_name,
                      updated_at = excluded.updated_at
    `;

    const exec_result = database_module.runDatabaseExecute(upsert_sql, [raw_pattern, display_name]);

    if (exec_result['result'] != 'SUCCESS')
    {
        return { result: 'ERROR', message: exec_result['message'] };
    }

    loadUserOverrides(database_module);

    const store_result = {};
    store_result['result'] = 'SUCCESS';
    return store_result;
}

function clearOverrideCache()
{
    cached_overrides = null;
}

function convertToTitleCase(text)
{
    const words = text.split(' ');
    const result_words = [];
    for (let i = 0; i < words.length; i++)
    {
        const word = words[i];
        if (word.length == 0) continue;
        result_words.push(word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
    }
    return result_words.join(' ');
}

function cleanBankDescription(text)
{
    if (!text) return text;
    if (typeof text != 'string') return text;

    let cleaned = text;

    cleaned = cleaned.replace(/\s*CO\s+ID:\s*\S*/gi, '');
    cleaned = cleaned.replace(/\s*ID:\s*\S*/gi, '');
    cleaned = cleaned.replace(/\s*INDN:\s*.*/gi, '');
    cleaned = cleaned.replace(/\bDES:\s*/gi, '');
    cleaned = cleaned.replace(/\s+\b(PPD|CCD|WEB)\b\s*$/gi, '');

    cleaned = cleaned.replace(/\s+/g, ' ').trim();

    const uppercase_count = (cleaned.match(/[A-Z]/g) || []).length;
    const letter_count = (cleaned.match(/[A-Za-z]/g) || []).length;
    if (letter_count > 0 && uppercase_count / letter_count > 0.5)
    {
        cleaned = convertToTitleCase(cleaned);
    }

    return cleaned;
}

module.exports = {
    normalizeMerchantName: normalizeMerchantName,
    storeNormalizationOverride: storeNormalizationOverride,
    loadUserOverrides: loadUserOverrides,
    clearOverrideCache: clearOverrideCache,
    cleanBankDescription: cleanBankDescription
};
