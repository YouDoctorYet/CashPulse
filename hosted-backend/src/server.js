require('dotenv').config();

const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const https = require('https');
const fs = require('fs');
const path = require('path');

const { initializeFirebaseAdmin, validateFirebaseToken } = require('./middleware/firebase_auth.js');
const { createRateLimiter } = require('./middleware/rate_limiter.js');
const registerHealthEndpoints = require('./endpoints/endpoint_health.js');

const log_directory = path.join(__dirname, '..', '..', 'logs');

function createLogEntry(tag_name, log_message)
{
    const now_date = new Date();
    const time_string = now_date.toTimeString().split(' ')[0];
    const date_string = now_date.toISOString().slice(0, 10).replace(/-/g, '');

    if (!fs.existsSync(log_directory))
    {
        fs.mkdirSync(log_directory, { recursive: true });
    }

    const log_file = path.join(log_directory, 'hosted_backend_' + date_string + '.log');
    const log_line = time_string + ' [' + tag_name + '] ' + log_message + '\n';
    fs.appendFileSync(log_file, log_line);
}

const app_instance = express();

app_instance.use(helmet());

const cors_options = {};
const allowed_origin_value = process.env['ALLOWED_ORIGIN'];
if (!allowed_origin_value)
{
    console.warn('WARNING: ALLOWED_ORIGIN not set in .env. CORS will reject cross-origin requests.');
}
cors_options['origin'] = allowed_origin_value || false;
cors_options['methods'] = ['GET', 'POST'];
cors_options['allowedHeaders'] = ['Content-Type', 'Authorization'];
app_instance.use(cors(cors_options));

const rate_limiter_instance = createRateLimiter();
app_instance.use(function(req, res, next)
{
    if (req.path == '/health') return next();
    if (req.path == '/shutdown') return next();
    return rate_limiter_instance(req, res, next);
});

registerHealthEndpoints(app_instance);

initializeFirebaseAdmin();

app_instance.use(function(req, res, next)
{
    if (req.path == '/health') return next();
    if (req.path == '/shutdown' && req.method == 'POST') return next();
    return validateFirebaseToken(req, res, next);
});

app_instance.use(express.json());

const endpoint_directory = path.join(__dirname, 'endpoints');
const endpoint_files = fs.readdirSync(endpoint_directory);
for (const file_name of endpoint_files)
{
    if (!file_name.startsWith('endpoint_')) continue;
    if (file_name == 'endpoint_health.js') continue;
    if (!file_name.endsWith('.js')) continue;

    const endpoint_module = require(path.join(endpoint_directory, file_name));
    if (typeof endpoint_module == 'function')
    {
        endpoint_module(app_instance);
        createLogEntry('STARTUP', 'Loaded endpoint: ' + file_name);
    }
}

const shutdown_secret = crypto.randomBytes(16).toString('hex');

app_instance.post('/shutdown', function(req, res)
{
    const request_ip = req.ip || req.connection.remoteAddress || '';
    const is_localhost = request_ip == '127.0.0.1' || request_ip == '::1' || request_ip == '::ffff:127.0.0.1';
    if (!is_localhost)
    {
        return res.json({ result: 'ERROR', message: 'shutdown only allowed from localhost' });
    }

    createLogEntry('SHUTDOWN', 'Shutdown requested from localhost');
    res.json({ result: 'SUCCESS', message: 'shutting down' });

    setTimeout(function()
    {
        if (https_server)
        {
            https_server.close(function()
            {
                createLogEntry('SHUTDOWN', 'Server closed');
                process.exit(0);
            });
        }

        if (!https_server)
        {
            process.exit(0);
        }
    }, 500);
});

app_instance.use(function(err, req, res, next)
{
    createLogEntry('ERROR', 'Unhandled error: ' + (err.message || 'unknown'));
    const error_response = {};
    error_response['result'] = 'ERROR';
    error_response['message'] = 'internal server error';
    return res.status(500).json(error_response);
});

const server_port = process.env['PORT'] || 3001;
const certs_directory = path.join(__dirname, '..', 'config', 'certs');

let https_server = null;

const key_path = path.join(certs_directory, 'localhost.key');
const cert_path = path.join(certs_directory, 'localhost.cert');

if (fs.existsSync(key_path) && fs.existsSync(cert_path))
{
    const ssl_options = {};
    ssl_options['key'] = fs.readFileSync(key_path);
    ssl_options['cert'] = fs.readFileSync(cert_path);

    https_server = https.createServer(ssl_options, app_instance);
    https_server.listen(server_port, function()
    {
        createLogEntry('STARTUP', 'HTTPS server running on port ' + server_port);
        console.log('CashPulse backend running on https://localhost:' + server_port);
    });
}

if (!fs.existsSync(key_path) || !fs.existsSync(cert_path))
{
    createLogEntry('STARTUP', 'No TLS certificates found, starting HTTP server (dev only)');
    https_server = app_instance.listen(server_port, function()
    {
        createLogEntry('STARTUP', 'HTTP server running on port ' + server_port);
        console.log('CashPulse backend running on http://localhost:' + server_port);
    });
}

module.exports = app_instance;
