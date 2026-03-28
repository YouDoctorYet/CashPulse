function registerHealthEndpoints(app_instance)
{
    app_instance.get('/health', function(req, res)
    {
        const health_response = {};
        health_response['result'] = 'SUCCESS';
        health_response['status'] = 'healthy';
        health_response['timestamp'] = new Date().toISOString();
        return res.json(health_response);
    });
}

module.exports = registerHealthEndpoints;
