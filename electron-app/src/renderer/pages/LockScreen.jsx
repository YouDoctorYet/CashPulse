import { useState } from "react";
import { signInWithEmailAndPassword, signInWithCredential, GoogleAuthProvider } from "firebase/auth";

function LockScreen(props)
{
    const [passwordValue, setPasswordValue] = useState('');
    const [errorMessage, setErrorMessage] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    async function handlePasswordUnlock(submit_event)
    {
        submit_event.preventDefault();
        setErrorMessage('');
        setIsSubmitting(true);

        if (!props['firebaseAuth'])
        {
            props['onUnlock']();
            setIsSubmitting(false);
            return;
        }

        const current_user = props['firebaseAuth']['currentUser'];
        if (!current_user)
        {
            setErrorMessage('Session expired. Please restart the app.');
            setIsSubmitting(false);
            return;
        }

        const user_email = current_user['email'];
        if (!user_email)
        {
            props['onUnlock']();
            setIsSubmitting(false);
            return;
        }

        let reauth_error = null;
        try { await signInWithEmailAndPassword(props['firebaseAuth'], user_email, passwordValue); }
        catch (e) { reauth_error = e; }

        if (reauth_error)
        {
            setErrorMessage('Incorrect password');
            setIsSubmitting(false);
            return;
        }

        setIsSubmitting(false);
        props['onUnlock']();
    }

    async function handleGoogleUnlock()
    {
        setErrorMessage('');
        setIsSubmitting(true);

        if (!props['firebaseAuth'])
        {
            props['onUnlock']();
            setIsSubmitting(false);
            return;
        }

        const google_client_id = import.meta.env['VITE_GOOGLE_CLIENT_ID'] || '';
        const google_client_secret = import.meta.env['VITE_GOOGLE_CLIENT_SECRET'] || '';

        if (!google_client_id)
        {
            setErrorMessage('Google Client ID is not configured.');
            setIsSubmitting(false);
            return;
        }

        const oauth_config = {};
        oauth_config['client_id'] = google_client_id;
        oauth_config['client_secret'] = google_client_secret;

        const oauth_result = await window.api.startGoogleSignIn(oauth_config);

        if (!oauth_result || oauth_result['result'] != 'SUCCESS')
        {
            const error_msg = oauth_result ? oauth_result['message'] : 'Google sign-in failed';
            setErrorMessage(error_msg);
            setIsSubmitting(false);
            return;
        }

        const id_token_value = oauth_result['id_token'];
        if (!id_token_value)
        {
            setErrorMessage('No ID token received from Google');
            setIsSubmitting(false);
            return;
        }

        const google_credential = GoogleAuthProvider.credential(id_token_value);
        let firebase_error = null;

        try { await signInWithCredential(props['firebaseAuth'], google_credential); }
        catch (e) { firebase_error = e; }

        if (firebase_error)
        {
            setErrorMessage('Re-authentication failed');
            setIsSubmitting(false);
            return;
        }

        setIsSubmitting(false);
        props['onUnlock']();
    }

    return (
        <div className="lock-screen">
            <div className="lock-card">
                <div className="lock-icon">&#128274;</div>
                <h2 className="lock-title">Session Locked</h2>
                <p className="lock-subtitle">Re-authenticate to continue</p>

                <form onSubmit={handlePasswordUnlock}>
                    <div className="form-group">
                        <input
                            className="form-input"
                            type="password"
                            value={passwordValue}
                            onChange={function(e) { setPasswordValue(e.target.value); }}
                            placeholder="Enter your password"
                            disabled={isSubmitting}
                            autoFocus
                        />
                    </div>

                    {errorMessage && <p className="error-message">{errorMessage}</p>}

                    <button
                        className="btn-primary"
                        type="submit"
                        style={{ width: '100%' }}
                        disabled={isSubmitting}
                    >
                        {isSubmitting ? 'Please wait...' : 'Unlock'}
                    </button>
                </form>

                <div className="divider-text">or</div>

                <button
                    className="google-btn"
                    onClick={handleGoogleUnlock}
                    disabled={isSubmitting}
                >
                    Unlock with Google
                </button>
            </div>
        </div>
    );
}

export default LockScreen;
