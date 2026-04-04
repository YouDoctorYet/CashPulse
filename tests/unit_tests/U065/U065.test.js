const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U065';

let pass_count = 0;
let fail_count = 0;
let test_log_lines = [];

function writeTestLog(status_text, test_name, extra_info)
{
    const timestamp_string = new Date().toISOString();
    let log_line = '[' + timestamp_string + '] [TEST] [' + TEST_ID + '] [' + status_text + '] ' + test_name;
    if (extra_info) log_line = log_line + ' | ' + extra_info;
    test_log_lines.push(log_line);
}

function flushTestLogs()
{
    if (!fs.existsSync(LOGS_DIR)) fs.mkdirSync(LOGS_DIR, { recursive: true });
    const date_string = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const log_file_path = path.join(LOGS_DIR, 'test_' + TEST_ID + '_' + date_string + '.log');
    const summary_line = '[' + new Date().toISOString() + '] [TEST] [' + TEST_ID + '] [SUMMARY] ' + pass_count + ' passed, ' + fail_count + ' failed, 0 skipped';
    test_log_lines.push(summary_line);
    fs.writeFileSync(log_file_path, test_log_lines.join('\n') + '\n');
}

function filterSuggestionsAgainstExisting(suggestions, existing_entries)
{
    const filtered = [];
    for (const suggestion of suggestions)
    {
        let already_covered = false;
        for (const existing of existing_entries)
        {
            const type_match = existing['entry_type'] == suggestion['entry_type'];
            const freq_match = existing['frequency'] == suggestion['frequency'];
            const acct_match = existing['source_account_id'] == suggestion['account_id'];
            const lower_bound = existing['amount'] * 0.85;
            const upper_bound = existing['amount'] * 1.15;
            const amount_match = suggestion['amount'] >= lower_bound && suggestion['amount'] <= upper_bound;

            if (type_match && freq_match && acct_match && amount_match)
            {
                already_covered = true;
                break;
            }
        }
        if (!already_covered) filtered.push(suggestion);
    }
    return filtered;
}

afterAll(function()
{
    flushTestLogs();
});

describe('Suggestions list excludes already-added manual entries', function()
{
    test('suggestion that exactly matches an existing entry is filtered out', function()
    {
        const test_name = 'suggestion that exactly matches an existing entry is filtered out';

        const suggestions = [
            { entry_type: 'income', frequency: 'bi-weekly', account_id: 1, amount: 2200 }
        ];

        const existing_entries = [
            { entry_type: 'income', frequency: 'bi-weekly', source_account_id: 1, amount: 2200 }
        ];

        const filtered = filterSuggestionsAgainstExisting(suggestions, existing_entries);
        const result = filtered.length == 0;

        if (result) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'filtered count: ' + filtered.length); }
        expect(filtered.length).toBe(0);
    });

    test('suggestion within 15% amount tolerance of existing entry is filtered out', function()
    {
        const test_name = 'suggestion within 15% amount tolerance of existing entry is filtered out';

        const suggestions = [
            { entry_type: 'income', frequency: 'bi-weekly', account_id: 1, amount: 2310 }
        ];

        const existing_entries = [
            { entry_type: 'income', frequency: 'bi-weekly', source_account_id: 1, amount: 2200 }
        ];

        const filtered = filterSuggestionsAgainstExisting(suggestions, existing_entries);

        if (filtered.length == 0) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'expected 0 but got ' + filtered.length); }
        expect(filtered.length).toBe(0);
    });

    test('suggestion outside 15% amount tolerance is NOT filtered out', function()
    {
        const test_name = 'suggestion outside 15% amount tolerance is NOT filtered out';

        const suggestions = [
            { entry_type: 'income', frequency: 'bi-weekly', account_id: 1, amount: 700 }
        ];

        const existing_entries = [
            { entry_type: 'income', frequency: 'bi-weekly', source_account_id: 1, amount: 2200 }
        ];

        const filtered = filterSuggestionsAgainstExisting(suggestions, existing_entries);

        if (filtered.length == 1) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'expected 1 but got ' + filtered.length); }
        expect(filtered.length).toBe(1);
    });

    test('suggestion with different account is NOT filtered out', function()
    {
        const test_name = 'suggestion with different account is NOT filtered out';

        const suggestions = [
            { entry_type: 'income', frequency: 'bi-weekly', account_id: 2, amount: 2200 }
        ];

        const existing_entries = [
            { entry_type: 'income', frequency: 'bi-weekly', source_account_id: 1, amount: 2200 }
        ];

        const filtered = filterSuggestionsAgainstExisting(suggestions, existing_entries);

        if (filtered.length == 1) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'expected 1 but got ' + filtered.length); }
        expect(filtered.length).toBe(1);
    });

    test('suggestion with different frequency is NOT filtered out', function()
    {
        const test_name = 'suggestion with different frequency is NOT filtered out';

        const suggestions = [
            { entry_type: 'income', frequency: 'monthly', account_id: 1, amount: 2200 }
        ];

        const existing_entries = [
            { entry_type: 'income', frequency: 'bi-weekly', source_account_id: 1, amount: 2200 }
        ];

        const filtered = filterSuggestionsAgainstExisting(suggestions, existing_entries);

        if (filtered.length == 1) { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'expected 1 but got ' + filtered.length); }
        expect(filtered.length).toBe(1);
    });

    test('only matching suggestion filtered, non-matching suggestion kept', function()
    {
        const test_name = 'only matching suggestion filtered, non-matching suggestion kept';

        const suggestions = [
            { entry_type: 'income', frequency: 'bi-weekly', account_id: 1, amount: 2200 },
            { entry_type: 'expense', frequency: 'monthly', account_id: 1, amount: 800 }
        ];

        const existing_entries = [
            { entry_type: 'income', frequency: 'bi-weekly', source_account_id: 1, amount: 2200 }
        ];

        const filtered = filterSuggestionsAgainstExisting(suggestions, existing_entries);

        if (filtered.length == 1 && filtered[0]['entry_type'] == 'expense') { pass_count++; writeTestLog('PASS', test_name); }
        else { fail_count++; writeTestLog('FAIL', test_name, 'expected 1 expense, got ' + filtered.length); }
        expect(filtered.length).toBe(1);
        expect(filtered[0]['entry_type']).toBe('expense');
    });
});
