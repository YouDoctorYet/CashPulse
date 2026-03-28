import { useState } from "react";
import { signInWithEmailAndPassword, createUserWithEmailAndPassword, signInWithCredential, GoogleAuthProvider } from "firebase/auth";

function LoginPage(props)
{
    const [emailValue, setEmailValue] = useState('');
    const [passwordValue, setPasswordValue] = useState('');
    const [errorMessage, setErrorMessage] = useState('');
    const [isSignUp, setIsSignUp] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);

    async function handleEmailPasswordSubmit(submit_event)
    {
        submit_event.preventDefault();
        setErrorMessage('');
        setIsSubmitting(true);

        if (!emailValue || emailValue.length < 1)
        {
            setErrorMessage('Email is required');
            setIsSubmitting(false);
            return;
        }

        if (!passwordValue || passwordValue.length < 6)
        {
            setErrorMessage('Password must be at least 6 characters');
            setIsSubmitting(false);
            return;
        }

        if (!props['firebaseAuth'])
        {
            setErrorMessage('Firebase is not configured. Check your .env file.');
            setIsSubmitting(false);
            return;
        }

        let user_credential = null;

        if (isSignUp)
        {
            let signup_error = null;
            try { user_credential = await createUserWithEmailAndPassword(props['firebaseAuth'], emailValue, passwordValue); }
            catch (e) { signup_error = e; }

            if (signup_error)
            {
                setErrorMessage(formatFirebaseError(signup_error['code']));
                setIsSubmitting(false);
                return;
            }
        }

        if (!isSignUp)
        {
            let login_error = null;
            try { user_credential = await signInWithEmailAndPassword(props['firebaseAuth'], emailValue, passwordValue); }
            catch (e) { login_error = e; }

            if (login_error)
            {
                setErrorMessage(formatFirebaseError(login_error['code']));
                setIsSubmitting(false);
                return;
            }
        }

        if (!user_credential)
        {
            setErrorMessage('Authentication failed');
            setIsSubmitting(false);
            return;
        }

        const refresh_token = user_credential['user']['refreshToken'];
        if (refresh_token)
        {
            await window.api.login(refresh_token);
        }

        setIsSubmitting(false);
        props['onLoginSuccess'](user_credential['user']);
    }

    async function handleGoogleSignIn()
    {
        setErrorMessage('');
        setIsSubmitting(true);

        if (!props['firebaseAuth'])
        {
            setErrorMessage('Firebase is not configured. Check your .env file.');
            setIsSubmitting(false);
            return;
        }

        const google_client_id = import.meta.env['VITE_GOOGLE_CLIENT_ID'] || '';
        const google_client_secret = import.meta.env['VITE_GOOGLE_CLIENT_SECRET'] || '';

        if (!google_client_id)
        {
            setErrorMessage('Google Client ID is not configured. Add VITE_GOOGLE_CLIENT_ID to your .env file.');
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
        let firebase_result = null;
        let firebase_error = null;

        try { firebase_result = await signInWithCredential(props['firebaseAuth'], google_credential); }
        catch (e) { firebase_error = e; }

        if (firebase_error)
        {
            setErrorMessage(formatFirebaseError(firebase_error['code']));
            setIsSubmitting(false);
            return;
        }

        if (!firebase_result)
        {
            setErrorMessage('Firebase authentication failed');
            setIsSubmitting(false);
            return;
        }

        const refresh_token = firebase_result['user']['refreshToken'];
        if (refresh_token)
        {
            await window.api.login(refresh_token);
        }

        setIsSubmitting(false);
        props['onLoginSuccess'](firebase_result['user']);
    }

    function handleToggleMode()
    {
        setIsSignUp(!isSignUp);
        setErrorMessage('');
    }

    const mode_label = isSignUp ? 'Create Account' : 'Sign In';
    const toggle_text = isSignUp ? 'Already have an account? Sign in' : 'Need an account? Create one';

    return (
        <div className="login-container">
            <div className="login-card">
                <h1 className="login-title">CashPulse</h1>
                <p className="login-subtitle">Personal finance at a glance</p>

                <form onSubmit={handleEmailPasswordSubmit}>
                    <div className="form-group">
                        <label className="form-label">Email</label>
                        <input
                            className="form-input"
                            type="email"
                            value={emailValue}
                            onChange={function(e) { setEmailValue(e.target.value); }}
                            placeholder="you@example.com"
                            disabled={isSubmitting}
                        />
                    </div>
                    <div className="form-group">
                        <label className="form-label">Password</label>
                        <input
                            className="form-input"
                            type="password"
                            value={passwordValue}
                            onChange={function(e) { setPasswordValue(e.target.value); }}
                            placeholder="Enter your password"
                            disabled={isSubmitting}
                        />
                    </div>

                    {errorMessage && <p className="error-message">{errorMessage}</p>}

                    <button
                        className="btn-primary"
                        type="submit"
                        style={{ width: '100%', marginTop: 'var(--spacing-md)' }}
                        disabled={isSubmitting}
                    >
                        {isSubmitting ? 'Please wait...' : mode_label}
                    </button>
                </form>

                <div className="divider-text">or</div>

                <button
                    className="google-btn"
                    onClick={handleGoogleSignIn}
                    disabled={isSubmitting}
                >
                    Sign in with Google
                </button>

                <div style={{ textAlign: 'center', marginTop: 'var(--spacing-lg)' }}>
                    <button
                        style={{ background: 'none', color: 'var(--color-accent-blue)', fontSize: 'var(--font-size-sm)' }}
                        onClick={handleToggleMode}
                    >
                        {toggle_text}
                    </button>
                </div>
            </div>
        </div>
    );
}

function formatFirebaseError(error_code)
{
    if (!error_code) return 'An unknown error occurred';

    if (error_code == 'auth/invalid-email') return 'Invalid email address';
    if (error_code == 'auth/user-disabled') return 'This account has been disabled';
    if (error_code == 'auth/user-not-found') return 'No account found with this email';
    if (error_code == 'auth/wrong-password') return 'Incorrect password';
    if (error_code == 'auth/email-already-in-use') return 'An account with this email already exists';
    if (error_code == 'auth/weak-password') return 'Password is too weak (minimum 6 characters)';
    if (error_code == 'auth/popup-closed-by-user') return 'Sign-in popup was closed';
    if (error_code == 'auth/cancelled-popup-request') return 'Sign-in was cancelled';
    if (error_code == 'auth/invalid-credential') return 'Invalid email or password';

    return 'Authentication error: ' + error_code;
}

export default LoginPage;
