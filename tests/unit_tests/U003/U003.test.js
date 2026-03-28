const path = require('path');
const fs = require('fs');

const LOGS_DIR = path.join(__dirname, '..', '..', '..', 'logs');
const TEST_ID = 'U003';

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

let mock_verify_behavior = 'success';

jest.mock('firebase-admin', function()
{
    const mock_admin = {};

    mock_admin['initializeApp'] = function() {};

    mock_admin['credential'] = {};
    mock_admin['credential']['cert'] = function() { return {}; };

    mock_admin['auth'] = function()
    {
        return {
            verifyIdToken: function(token_string)
            {
                if (mock_verify_behavior == 'success')
                {
                    return Promise.resolve({ uid: 'test_user_123' });
                }
                if (mock_verify_behavior == 'expired')
                {
                    return Promise.reject(new Error('Firebase ID token has expired'));
                }
                return Promise.reject(new Error('Invalid token'));
            }
        };
    };

    return mock_admin;
});

const { initializeFirebaseAdmin, validateFirebaseToken } = require('../../../hosted-backend/src/middleware/firebase_auth.js');

function createMockRequest(headers_map)
{
    const mock_req = {};
    mock_req['headers'] = headers_map || {};
    return mock_req;
}

function createMockResponse()
{
    const mock_res = {};
    let captured_json = null;

    mock_res['json'] = function(data)
    {
        captured_json = data;
        return mock_res;
    };

    mock_res['getCapturedJson'] = function()
    {
        return captured_json;
    };

    return mock_res;
}

afterAll(function()
{
    flushTestLogs();
});

describe('firebase_auth middleware', function()
{
    beforeAll(function()
    {
        process.env['FIREBASE_PROJECT_ID'] = 'test-project-id';
        initializeFirebaseAdmin();
    });

    test('rejects request with missing authorization header', async function()
    {
        const mock_req = createMockRequest({});
        const mock_res = createMockResponse();
        let next_called = false;

        await validateFirebaseToken(mock_req, mock_res, function() { next_called = true; });

        const response_data = mock_res.getCapturedJson();
        const test_passed = response_data['result'] == 'ERROR' &&
            response_data['message'] == 'missing authorization header' &&
            !next_called;

        if (test_passed)
        {
            pass_count++;
            writeTestLog('PASS', 'rejects request with missing authorization header');
        }

        if (!test_passed)
        {
            fail_count++;
            writeTestLog('FAIL', 'rejects request with missing authorization header', JSON.stringify(response_data));
        }

        expect(response_data['result']).toBe('ERROR');
        expect(next_called).toBe(false);
    });

    test('rejects request with non-Bearer authorization', async function()
    {
        const mock_req = createMockRequest({ authorization: 'Basic abc123' });
        const mock_res = createMockResponse();
        let next_called = false;

        await validateFirebaseToken(mock_req, mock_res, function() { next_called = true; });

        const response_data = mock_res.getCapturedJson();

        if (response_data['result'] == 'ERROR' && !next_called)
        {
            pass_count++;
            writeTestLog('PASS', 'rejects request with non-Bearer authorization');
        }

        if (response_data['result'] != 'ERROR' || next_called)
        {
            fail_count++;
            writeTestLog('FAIL', 'rejects request with non-Bearer authorization');
        }

        expect(response_data['result']).toBe('ERROR');
    });

    test('accepts valid Bearer token and sets validated_user_id', async function()
    {
        mock_verify_behavior = 'success';
        const mock_req = createMockRequest({ authorization: 'Bearer valid_token_abc' });
        const mock_res = createMockResponse();
        let next_called = false;

        await validateFirebaseToken(mock_req, mock_res, function() { next_called = true; });

        const test_passed = next_called && mock_req['validated_user_id'] == 'test_user_123';

        if (test_passed)
        {
            pass_count++;
            writeTestLog('PASS', 'accepts valid Bearer token and sets validated_user_id');
        }

        if (!test_passed)
        {
            fail_count++;
            writeTestLog('FAIL', 'accepts valid Bearer token and sets validated_user_id', 'next_called: ' + next_called + ', user_id: ' + mock_req['validated_user_id']);
        }

        expect(next_called).toBe(true);
        expect(mock_req['validated_user_id']).toBe('test_user_123');
    });

    test('rejects expired token', async function()
    {
        mock_verify_behavior = 'expired';
        const mock_req = createMockRequest({ authorization: 'Bearer expired_token_xyz' });
        const mock_res = createMockResponse();
        let next_called = false;

        await validateFirebaseToken(mock_req, mock_res, function() { next_called = true; });

        const response_data = mock_res.getCapturedJson();
        const test_passed = response_data['result'] == 'ERROR' && !next_called;

        if (test_passed)
        {
            pass_count++;
            writeTestLog('PASS', 'rejects expired token');
        }

        if (!test_passed)
        {
            fail_count++;
            writeTestLog('FAIL', 'rejects expired token');
        }

        expect(response_data['result']).toBe('ERROR');
        expect(next_called).toBe(false);
    });

    test('rejects empty Bearer token', async function()
    {
        const mock_req = createMockRequest({ authorization: 'Bearer ' });
        const mock_res = createMockResponse();
        let next_called = false;

        await validateFirebaseToken(mock_req, mock_res, function() { next_called = true; });

        const response_data = mock_res.getCapturedJson();

        if (response_data['result'] == 'ERROR' && !next_called)
        {
            pass_count++;
            writeTestLog('PASS', 'rejects empty Bearer token');
        }

        if (response_data['result'] != 'ERROR' || next_called)
        {
            fail_count++;
            writeTestLog('FAIL', 'rejects empty Bearer token');
        }

        expect(response_data['result']).toBe('ERROR');
    });
});
