import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { session } from '../../services/api';
import { authService } from '../../services/auth.service';
import './Login.css';

function Login() {
    const navigate = useNavigate();
    const { state } = useLocation();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPass, setShowPass] = useState(false);
    const [emailError, setEmailError] = useState(false);
    const [passwordError, setPasswordError] = useState(false);
    const [loginError, setLoginError] = useState(() => session.logoutPending() ? 'Local access is locked. Reconnect to finish signing out before your next sign-in.' : '');
    const [submitting, setSubmitting] = useState(false);

    const validateEmail = (emailVal) => /\S+@\S+\.\S+/.test(emailVal.trim());

    const handleSubmit = async (e) => {
        e.preventDefault();
        let valid = true;

        if (!validateEmail(email)) { setEmailError(true); valid = false; } else { setEmailError(false); }
        if (!password || password.length > 1024) { setPasswordError(true); valid = false; } else { setPasswordError(false); }
        if (!valid) return;

        setSubmitting(true);
        setLoginError('');
        try {
            await authService.login({ email: email.trim(), password });
            const routes = ['/dashboard', '/orders', '/services', '/settings', '/wedding-cards'];
            const target = routes.includes(state?.from) ? state.from : '/wedding-cards';
            navigate(target, { replace: true, state: state?.orderCardId == null ? null : { orderCardId: state.orderCardId } });
        } catch (err) {
            setLoginError(err?.message || 'Invalid email or password.');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="limiter">
            <div className="container-login">
                {/* Modern poppy design elements in beige and brown */}
                <div className="bg-shape shape-1"></div>
                <div className="bg-shape shape-2"></div>
                <div className="bg-shape shape-3"></div>
                <div className="bg-shape shape-4"></div>

                <div className="wrap-login">
                    <form className="login-form validate-form" onSubmit={handleSubmit}>
                        <span className="login-form-title">
                            Welcome
                        </span>

                        {/* Email field */}
                        <div
                            className={`wrap-input validate-input ${emailError ? 'alert-validate' : ''}`}
                            data-validate="Valid email is: a@email.c"
                        >
                            <input
                                className={`input ${email.trim() !== '' ? 'has-val' : ''}`}
                                type="text"
                                aria-label="Email" name="email"
                                value={email}
                                onChange={(e) => {
                                    setEmail(e.target.value);
                                    if (emailError) setEmailError(false);
                                }}
                            />
                            <span className="focus-input" data-placeholder="Email"></span>
                        </div>

                        {/* Password field */}
                        <div
                            className={`wrap-input validate-input ${passwordError ? 'alert-validate' : ''}`}
                            data-validate="Enter password"
                        >
                            <span
                                className="btn-show-pass"
                                role="button" tabIndex={0} aria-label={showPass?'Hide password':'Show password'}
                                onKeyDown={event=>{
                                    if(event.key==='Enter'||event.key===' '){
                                        event.preventDefault();
                                        setShowPass(value=>!value);
                                    }
                                }}
                                onClick={() => setShowPass(!showPass)}
                            >
                                {showPass ? (
                                    <svg className="eye-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>
                                        <line x1="1" y1="1" x2="23" y2="23"></line>
                                    </svg>
                                ) : (
                                    <svg className="eye-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                                        <circle cx="12" cy="12" r="3"></circle>
                                    </svg>
                                )}
                            </span>
                            <input
                                className={`input ${password.trim() !== '' ? 'has-val' : ''}`}
                                type={showPass ? 'text' : 'password'}
                                aria-label="Password" name="pass"
                                value={password}
                                onChange={(e) => {
                                    setPassword(e.target.value);
                                    if (passwordError) setPasswordError(false);
                                }}
                            />
                            <span className="focus-input" data-placeholder="Password"></span>
                        </div>

                        {/* Actions button */}
                        <div className="container-login-form-btn">
                            <div className="wrap-login-form-btn">
                                <button className="login-form-btn" type="submit" disabled={submitting}>
                                    {submitting ? 'Signing in…' : 'Login'}
                                </button>
                            </div>
                        </div>

                        {loginError && (
                            <div style={{ textAlign: 'center', color: '#e19282', fontSize: '13px', marginTop: '8px' }}>
                                {loginError}
                            </div>
                        )}

                        {/* Links redirections */}
                        <div className="text-center">
                            <span className="txt1">
                                Contact your administrator to get an account.
                            </span>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    );
}

export default Login;
