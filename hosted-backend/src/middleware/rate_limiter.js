const rateLimit = require('express-rate-limit');

function createRateLimiter()
{
    const limiter_config = {};
    limiter_config['windowMs'] = 15 * 60 * 1000;
    limiter_config['max'] = 300;
    limiter_config['standardHeaders'] = true;
    limiter_config['legacyHeaders'] = false;
    limiter_config['handler'] = function(req, res)
    {
        return res.json({ result: 'ERROR', message: 'too many requests, please try again later' });
    };

    return rateLimit(limiter_config);
}

module.exports = {
    createRateLimiter: createRateLimiter
};
