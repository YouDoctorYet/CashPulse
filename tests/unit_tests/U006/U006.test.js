const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U006';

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
    if (!fs.existsSync(LOGS_DIR))
    {
        fs.mkdirSync(LOGS_DIR, { recursive: true });
    }

    const date_string = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const log_file_path = path.join(LOGS_DIR, 'test_' + TEST_ID + '_' + date_string + '.log');

    const summary_line = '[' + new Date().toISOString() + '] [TEST] [' + TEST_ID + '] [SUMMARY] ' + pass_count + ' passed, ' + fail_count + ' failed, 0 skipped';
    test_log_lines.push(summary_line);

    fs.writeFileSync(log_file_path, test_log_lines.join('\n') + '\n');
}

const merchant_normalizer = require('../../../electron-app/src/main/modules/merchant_normalizer/merchant_normalizer.js');

const mock_overrides_data = [];
const mock_database = {};

mock_database['runDatabaseQuery'] = function(sql_string, params_array)
{
    if (sql_string.indexOf('merchant_overrides') >= 0)
    {
        return { result: 'SUCCESS', data: mock_overrides_data };
    }
    return { result: 'SUCCESS', data: [] };
};

mock_database['runDatabaseExecute'] = function(sql_string, params_array)
{
    if (sql_string.indexOf('INSERT INTO merchant_overrides') >= 0)
    {
        const existing_index = mock_overrides_data.findIndex(function(item) { return item['raw_pattern'] == params_array[0]; });
        if (existing_index >= 0)
        {
            mock_overrides_data[existing_index]['display_name'] = params_array[1];
        }
        if (existing_index < 0)
        {
            mock_overrides_data.push({ raw_pattern: params_array[0], display_name: params_array[1] });
        }
        return { result: 'SUCCESS', changes: 1 };
    }
    return { result: 'SUCCESS', changes: 0 };
};

beforeEach(function()
{
    merchant_normalizer.clearOverrideCache();
    mock_overrides_data.length = 0;
});

afterAll(function()
{
    flushTestLogs();
});

describe('merchant_normalizer module', function()
{
    test('normalizes DoorDash variants to DoorDash', function()
    {
        const result_1 = merchant_normalizer.normalizeMerchantName('DOORDASH*STORE12345', null, mock_database);
        const result_2 = merchant_normalizer.normalizeMerchantName('DOORDASH*STORE67890', null, mock_database);
        const result_3 = merchant_normalizer.normalizeMerchantName('doordash order abc', null, mock_database);

        const all_correct = result_1 == 'DoorDash' && result_2 == 'DoorDash' && result_3 == 'DoorDash';

        if (all_correct) { pass_count++; writeTestLog('PASS', 'normalizes DoorDash variants to DoorDash'); }
        if (!all_correct) { fail_count++; writeTestLog('FAIL', 'normalizes DoorDash variants to DoorDash', result_1 + ', ' + result_2 + ', ' + result_3); }

        expect(result_1).toBe('DoorDash');
        expect(result_2).toBe('DoorDash');
        expect(result_3).toBe('DoorDash');
    });

    test('normalizes Amazon variants to Amazon', function()
    {
        const result_1 = merchant_normalizer.normalizeMerchantName('AMZN MKTP US*AB1CD2EF3', null, mock_database);
        const result_2 = merchant_normalizer.normalizeMerchantName('AMZN*XY987', null, mock_database);
        const result_3 = merchant_normalizer.normalizeMerchantName('Amazon.com purchase', null, mock_database);

        const all_correct = result_1 == 'Amazon' && result_2 == 'Amazon' && result_3 == 'Amazon';

        if (all_correct) { pass_count++; writeTestLog('PASS', 'normalizes Amazon variants to Amazon'); }
        if (!all_correct) { fail_count++; writeTestLog('FAIL', 'normalizes Amazon variants to Amazon', result_1 + ', ' + result_2 + ', ' + result_3); }

        expect(result_1).toBe('Amazon');
        expect(result_2).toBe('Amazon');
        expect(result_3).toBe('Amazon');
    });

    test('normalizes Uber vs Uber Eats correctly', function()
    {
        const result_uber_eats = merchant_normalizer.normalizeMerchantName('UBER EATS ORDER', null, mock_database);
        const result_uber = merchant_normalizer.normalizeMerchantName('UBER TRIP', null, mock_database);

        const is_correct = result_uber_eats == 'Uber Eats' && result_uber == 'Uber';

        if (is_correct) { pass_count++; writeTestLog('PASS', 'normalizes Uber vs Uber Eats correctly'); }
        if (!is_correct) { fail_count++; writeTestLog('FAIL', 'normalizes Uber vs Uber Eats correctly', result_uber_eats + ', ' + result_uber); }

        expect(result_uber_eats).toBe('Uber Eats');
        expect(result_uber).toBe('Uber');
    });

    test('uses Plaid merchant_name when available', function()
    {
        const result = merchant_normalizer.normalizeMerchantName('SQ *RANDOM COFFEE SHOP 123', 'Random Coffee Shop', mock_database);

        const is_correct = result == 'Random Coffee Shop';

        if (is_correct) { pass_count++; writeTestLog('PASS', 'uses Plaid merchant_name when available'); }
        if (!is_correct) { fail_count++; writeTestLog('FAIL', 'uses Plaid merchant_name when available', 'Got: ' + result); }

        expect(result).toBe('Random Coffee Shop');
    });

    test('falls through to raw_name for unknown merchants', function()
    {
        const result = merchant_normalizer.normalizeMerchantName('BOBS LOCAL HARDWARE', null, mock_database);

        const is_correct = result == 'BOBS LOCAL HARDWARE';

        if (is_correct) { pass_count++; writeTestLog('PASS', 'falls through to raw_name for unknown merchants'); }
        if (!is_correct) { fail_count++; writeTestLog('FAIL', 'falls through to raw_name for unknown merchants', 'Got: ' + result); }

        expect(result).toBe('BOBS LOCAL HARDWARE');
    });

    test('user override takes highest priority over all other methods', function()
    {
        mock_overrides_data.push({ raw_pattern: 'DOORDASH*STORE12345', display_name: 'My Custom DoorDash Name' });
        merchant_normalizer.clearOverrideCache();

        const result = merchant_normalizer.normalizeMerchantName('DOORDASH*STORE12345', 'DoorDash', mock_database);

        const is_correct = result == 'My Custom DoorDash Name';

        if (is_correct) { pass_count++; writeTestLog('PASS', 'user override takes highest priority over all other methods'); }
        if (!is_correct) { fail_count++; writeTestLog('FAIL', 'user override takes highest priority over all other methods', 'Got: ' + result); }

        expect(result).toBe('My Custom DoorDash Name');
    });

    test('storeNormalizationOverride saves and applies override', function()
    {
        const store_result = merchant_normalizer.storeNormalizationOverride('WEIRD MERCHANT 123', 'Clean Merchant Name', mock_database);

        expect(store_result['result']).toBe('SUCCESS');

        const normalize_result = merchant_normalizer.normalizeMerchantName('WEIRD MERCHANT 123', null, mock_database);

        const is_correct = store_result['result'] == 'SUCCESS' && normalize_result == 'Clean Merchant Name';

        if (is_correct) { pass_count++; writeTestLog('PASS', 'storeNormalizationOverride saves and applies override'); }
        if (!is_correct) { fail_count++; writeTestLog('FAIL', 'storeNormalizationOverride saves and applies override', 'Got: ' + normalize_result); }

        expect(normalize_result).toBe('Clean Merchant Name');
    });

    test('returns empty string for null/undefined inputs', function()
    {
        const result_1 = merchant_normalizer.normalizeMerchantName(null, null, mock_database);
        const result_2 = merchant_normalizer.normalizeMerchantName(undefined, undefined, mock_database);

        const is_correct = result_1 == '' && result_2 == '';

        if (is_correct) { pass_count++; writeTestLog('PASS', 'returns empty string for null/undefined inputs'); }
        if (!is_correct) { fail_count++; writeTestLog('FAIL', 'returns empty string for null/undefined inputs', result_1 + ', ' + result_2); }

        expect(result_1).toBe('');
        expect(result_2).toBe('');
    });

    test('normalizes additional common merchants', function()
    {
        const starbucks_result = merchant_normalizer.normalizeMerchantName('STARBUCKS #12345 NYC', null, mock_database);
        const netflix_result = merchant_normalizer.normalizeMerchantName('NETFLIX.COM', null, mock_database);
        const walmart_result = merchant_normalizer.normalizeMerchantName('WALMART SUPERCENTER #4567', null, mock_database);

        const all_correct = starbucks_result == 'Starbucks' && netflix_result == 'Netflix' && walmart_result == 'Walmart';

        if (all_correct) { pass_count++; writeTestLog('PASS', 'normalizes additional common merchants'); }
        if (!all_correct) { fail_count++; writeTestLog('FAIL', 'normalizes additional common merchants', starbucks_result + ', ' + netflix_result + ', ' + walmart_result); }

        expect(starbucks_result).toBe('Starbucks');
        expect(netflix_result).toBe('Netflix');
        expect(walmart_result).toBe('Walmart');
    });
});
