const admin = require('firebase-admin');

let firebase_initialized = false;

function initializeFirebaseAdmin()
{
    if (firebase_initialized) return;

    const project_id = process.env['FIREBASE_PROJECT_ID'];
    if (!project_id) return;

    const service_account_path = process.env['FIREBASE_SERVICE_ACCOUNT_KEY_PATH'];

    if (service_account_path)
    {
        const path = require('path');
        const fs = require('fs');
        let resolved_path = service_account_path;
        if (!path.isAbsolute(resolved_path))
        {
            const from_cwd = path.resolve(resolved_path);
            const project_root = path.join(__dirname, '..', '..', '..');
            const from_project = path.resolve(project_root, resolved_path);

            if (fs.existsSync(from_cwd))
            {
                resolved_path = from_cwd;
            }
            if (!fs.existsSync(from_cwd) && fs.existsSync(from_project))
            {
                resolved_path = from_project;
            }
            if (!fs.existsSync(from_cwd) && !fs.existsSync(from_project))
            {
                resolved_path = from_cwd;
            }
        }
        const service_account = require(resolved_path);
        admin.initializeApp({
            credential: admin.credential.cert(service_account)
        });
    }

    if (!service_account_path)
    {
        admin.initializeApp({
            projectId: project_id
        });
    }

    firebase_initialized = true;
}

async function validateFirebaseToken(req, res, next)
{
    const auth_header = req.headers['authorization'];
    if (!auth_header)
    {
        return res.json({ result: 'ERROR', message: 'missing authorization header' });
    }

    if (typeof auth_header != 'string')
    {
        return res.json({ result: 'ERROR', message: 'invalid authorization header' });
    }

    if (!auth_header.startsWith('Bearer '))
    {
        return res.json({ result: 'ERROR', message: 'authorization header must use Bearer scheme' });
    }

    const id_token = auth_header.substring(7);
    if (!id_token || id_token.length < 1)
    {
        return res.json({ result: 'ERROR', message: 'missing token in authorization header' });
    }

    if (!firebase_initialized)
    {
        return res.json({ result: 'ERROR', message: 'firebase not initialized on server' });
    }

    let decoded_token = null;
    let verify_error = null;

    try { decoded_token = await admin.auth().verifyIdToken(id_token); }
    catch (e) { verify_error = e; }

    if (verify_error)
    {
        return res.json({ result: 'ERROR', message: 'invalid or expired token' });
    }

    if (!decoded_token || !decoded_token['uid'])
    {
        return res.json({ result: 'ERROR', message: 'token verification failed' });
    }

    req['validated_user_id'] = decoded_token['uid'];
    next();
}

module.exports = {
    initializeFirebaseAdmin: initializeFirebaseAdmin,
    validateFirebaseToken: validateFirebaseToken
};
