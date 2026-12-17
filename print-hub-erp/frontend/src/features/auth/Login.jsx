import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authService } from '../../services/auth.service';
import collage from '../../assets/login-collage.webp';
import './Login.css';

const REMEMBER_KEY = 'printhub_remember_email';

const SHOWCASE = [
    {
        tag: 'Wedding Cards',
        title: 'Every invitation, from proof to print.',
        body: 'Track orders, designs and deliveries for each card in one place.',
    },
    {
        tag: 'Ink & Stock',
        title: 'Know what is on the shelf.',
        body: 'Live stock history keeps paper, ink and foil levels in view.',
    },
    {
        tag: 'Orders',
        title: 'Built for the press floor.',
        body: 'Quick order entry that keeps pace with the busiest season.',
    },
];

const isEmail = (v) => /\S+@\S+\.\S+/.test(v.trim());

function Login() {
    const navigate = useNavigate();
    const [email, setEmail] = useState(() => localStorage.getItem(REMEMBER_KEY) || '');
    const [password, setPassword] = useState('');
    const [remember, setRemember] = useState(() => !!localStorage.getItem(REMEMBER_KEY));
    const [showPass, setShowPass] = useState(false);
    const [capsOn, setCapsOn] = useState(false);
    const [emailError, setEmailError] = useState('');
    const [passwordError, setPasswordError] = useState('');
    const [loginError, setLoginError] = useState('');
    const [status, setStatus] = useState('idle'); // idle | loading | success
    const [shaking, setShaking] = useState(false);
    const [slide, setSlide] = useState(0);
    const [paused, setPaused] = useState(false);
    const [showReset, setShowReset] = useState(false);

    const visualRef = useRef(null);
    const frame = useRef(0);

    // Rotate showcase captions
    useEffect(() => {
        if (paused) return undefined;
        const id = setInterval(() => setSlide((s) => (s + 1) % SHOWCASE.length), 5200);
        return () => clearInterval(id);
    }, [paused]);

    // Pointer-driven parallax tilt + glare on the image panel
    const handlePointerMove = (e) => {
        const el = visualRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width;
        const y = (e.clientY - rect.top) / rect.height;
        cancelAnimationFrame(frame.current);
        frame.current = requestAnimationFrame(() => {
            el.style.setProperty('--rx', `${(0.5 - y) * 6}deg`);
            el.style.setProperty('--ry', `${(x - 0.5) * 8}deg`);
            el.style.setProperty('--px', `${(x - 0.5) * -22}px`);
            el.style.setProperty('--py', `${(y - 0.5) * -22}px`);
            el.style.setProperty('--gx', `${x * 100}%`);
            el.style.setProperty('--gy', `${y * 100}%`);
        });
    };

    const resetPointer = () => {
        const el = visualRef.current;
        if (!el) return;
        cancelAnimationFrame(frame.current);
        ['--rx', '--ry'].forEach((p) => el.style.setProperty(p, '0deg'));
        ['--px', '--py'].forEach((p) => el.style.setProperty(p, '0px'));
    };

    useEffect(() => () => cancelAnimationFrame(frame.current), []);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (status !== 'idle') return;

        const eErr = isEmail(email) ? '' : 'Enter a valid email address.';
        const pErr = password.trim() ? '' : 'Enter your password.';
        setEmailError(eErr);
        setPasswordError(pErr);
        setLoginError('');
        if (eErr || pErr) {
            setShaking(true);
            return;
        }

        setStatus('loading');
        try {
            await authService.login({ email: email.trim(), password });
            if (remember) localStorage.setItem(REMEMBER_KEY, email.trim());
            else localStorage.removeItem(REMEMBER_KEY);
            setStatus('success');
            setTimeout(() => navigate('/wedding-cards'), 650);
        } catch (err) {
            setLoginError(err?.message || 'Invalid email or password.');
            setShaking(true);
            setStatus('idle');
        }
    };

    const detectCaps = (e) => {
        if (typeof e.getModifierState === 'function') setCapsOn(e.getModifierState('CapsLock'));
    };

    const current = SHOWCASE[slide];

    return (
        <main className="lg-page">
            <div className="lg-grain" aria-hidden="true" />

            <div className="lg-shell">
                {/* ───────── Left: form ───────── */}
                <section className="lg-form-side">
                    <div className="lg-brand lg-rise" style={{ '--d': '0ms' }}>
                        <span className="lg-brand-mark" aria-hidden="true">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4">
                                <rect x="5" y="3" width="14" height="18" rx="2" />
                                <path d="M8.5 8h7M8.5 11.5h7M8.5 15h4" strokeLinecap="round" />
                            </svg>
                        </span>
                        <span className="lg-brand-name">Sabari ERP</span>
                    </div>

                    <div className="lg-form-wrap">
                        <span className="lg-eyebrow lg-rise" style={{ '--d': '60ms' }}>
                            Printers Association ERP
                        </span>
                        <h1 className="lg-title lg-rise" style={{ '--d': '120ms' }}>
                            Welcome <em>back</em>
                        </h1>
                        <p className="lg-sub lg-rise" style={{ '--d': '180ms' }}>
                            Sign in to manage orders, stock and every card that leaves the press.
                        </p>

                        <form
                            className={`lg-form ${shaking ? 'lg-shake' : ''}`}
                            onAnimationEnd={(e) => {
                                if (e.target === e.currentTarget) setShaking(false);
                            }}
                            onSubmit={handleSubmit}
                            noValidate
                        >
                            <div className="lg-field lg-rise" style={{ '--d': '240ms' }}>
                                <label htmlFor="lg-email">Email address</label>
                                <div className={`lg-input ${emailError ? 'is-error' : ''}`}>
                                    <svg className="lg-input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
                                        <rect x="3" y="5" width="18" height="14" rx="3" />
                                        <path d="m4 7 8 6 8-6" strokeLinecap="round" strokeLinejoin="round" />
                                    </svg>
                                    <input
                                        id="lg-email"
                                        type="email"
                                        autoComplete="email"
                                        placeholder="you@example.com"
                                        value={email}
                                        aria-invalid={!!emailError}
                                        aria-describedby={emailError ? 'lg-email-err' : undefined}
                                        onChange={(e) => {
                                            setEmail(e.target.value);
                                            if (emailError) setEmailError('');
                                        }}
                                    />
                                    {isEmail(email) && (
                                        <svg className="lg-valid" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                                            <path d="m5 12.5 4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
                                        </svg>
                                    )}
                                </div>
                                <span id="lg-email-err" className={`lg-hint ${emailError ? 'show' : ''}`}>{emailError || ' '}</span>
                            </div>

                            <div className="lg-field lg-rise" style={{ '--d': '300ms' }}>
                                <label htmlFor="lg-pass">Password</label>
                                <div className={`lg-input ${passwordError ? 'is-error' : ''}`}>
                                    <svg className="lg-input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
                                        <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" />
                                        <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" strokeLinecap="round" />
                                    </svg>
                                    <input
                                        id="lg-pass"
                                        type={showPass ? 'text' : 'password'}
                                        autoComplete="current-password"
                                        placeholder="Enter your password"
                                        value={password}
                                        aria-invalid={!!passwordError}
                                        aria-describedby={passwordError ? 'lg-pass-err' : undefined}
                                        onKeyDown={detectCaps}
                                        onKeyUp={detectCaps}
                                        onBlur={() => setCapsOn(false)}
                                        onChange={(e) => {
                                            setPassword(e.target.value);
                                            if (passwordError) setPasswordError('');
                                        }}
                                    />
                                    <button
                                        type="button"
                                        className={`lg-eye ${showPass ? 'is-open' : ''}`}
                                        onClick={() => setShowPass((s) => !s)}
                                        aria-label={showPass ? 'Hide password' : 'Show password'}
                                        aria-pressed={showPass}
                                    >
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
                                            <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
                                            <circle cx="12" cy="12" r="3" />
                                            <path className="lg-eye-slash" d="M4 4l16 16" strokeLinecap="round" />
                                        </svg>
                                    </button>
                                </div>
                                <span id="lg-pass-err" className={`lg-hint ${passwordError || capsOn ? 'show' : ''} ${!passwordError && capsOn ? 'is-warn' : ''}`}>
                                    {passwordError || (capsOn ? 'Caps Lock is on.' : ' ')}
                                </span>
                            </div>

                            <div className="lg-row lg-rise" style={{ '--d': '360ms' }}>
                                <label className="lg-check">
                                    <input
                                        type="checkbox"
                                        checked={remember}
                                        onChange={(e) => setRemember(e.target.checked)}
                                    />
                                    <span className="lg-check-box" aria-hidden="true">
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                                            <path d="m5 12.5 4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
                                        </svg>
                                    </span>
                                    Remember my email
                                </label>
                                <button
                                    type="button"
                                    className="lg-forgot"
                                    aria-expanded={showReset}
                                    onClick={() => setShowReset((v) => !v)}
                                >
                                    Forgot password?
                                </button>
                            </div>

                            <div className={`lg-reset ${showReset ? 'show' : ''}`} aria-hidden={!showReset}>
                                <p>
                                    Password resets are handled by your administrator. Reach out to them and they will set a new one for you.
                                </p>
                            </div>

                            <div className="lg-rise" style={{ '--d': '420ms' }}>
                                <button
                                    type="submit"
                                    className={`lg-btn is-${status}`}
                                    disabled={status !== 'idle'}
                                >
                                    <span className="lg-btn-label">
                                        {status === 'loading' ? 'Signing in' : status === 'success' ? 'Welcome' : 'Sign in'}
                                    </span>
                                    <span className="lg-btn-icon" aria-hidden="true">
                                        {status === 'loading' ? (
                                            <span className="lg-spinner" />
                                        ) : status === 'success' ? (
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                                                <path d="m5 12.5 4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
                                            </svg>
                                        ) : (
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                                                <path d="M7 17 17 7M9 7h8v8" strokeLinecap="round" strokeLinejoin="round" />
                                            </svg>
                                        )}
                                    </span>
                                </button>
                            </div>

                            <div className={`lg-alert ${loginError ? 'show' : ''}`} role="alert" aria-live="polite">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                                    <circle cx="12" cy="12" r="9" />
                                    <path d="M12 7.5v5.5M12 16.5h.01" strokeLinecap="round" />
                                </svg>
                                <span>{loginError}</span>
                            </div>
                        </form>

                        <div className="lg-divider lg-rise" style={{ '--d': '480ms' }}>
                            <span>New to Sabari ERP?</span>
                        </div>
                        <p className="lg-foot lg-rise" style={{ '--d': '520ms' }}>
                            Accounts are issued by your association. <strong>Contact your administrator</strong> to get access.
                        </p>
                    </div>

                    <p className="lg-legal lg-rise" style={{ '--d': '580ms' }}>
                        © {new Date().getFullYear()} Sabari ERP
                    </p>
                </section>

                {/* ───────── Right: visual ───────── */}
                <section
                    className="lg-visual-side"
                    onPointerMove={handlePointerMove}
                    onPointerLeave={resetPointer}
                    onMouseEnter={() => setPaused(true)}
                    onMouseLeave={() => setPaused(false)}
                >
                    <div className="lg-visual-bezel">
                        <div className="lg-visual" ref={visualRef}>
                            <img className="lg-visual-img" src={collage} alt="Collage of traditional Telugu wedding invitation cards" />
                            <div className="lg-visual-shade" aria-hidden="true" />
                            <div className="lg-visual-glare" aria-hidden="true" />

                            <span className="lg-visual-chip">
                                <span className="lg-dot" /> Crafted in-house
                            </span>

                            <div className="lg-card">
                                <div className="lg-card-inner">
                                    <div className="lg-card-head">
                                        <span className="lg-card-tag">{current.tag}</span>
                                        <span className="lg-card-count">
                                            {String(slide + 1).padStart(2, '0')} / {String(SHOWCASE.length).padStart(2, '0')}
                                        </span>
                                    </div>
                                    <div className="lg-card-text" key={slide}>
                                        <h2>{current.title}</h2>
                                        <p>{current.body}</p>
                                    </div>
                                    <div className="lg-card-dots" role="tablist" aria-label="Showcase">
                                        {SHOWCASE.map((s, i) => (
                                            <button
                                                key={s.tag}
                                                type="button"
                                                role="tab"
                                                aria-selected={i === slide}
                                                aria-label={s.tag}
                                                className={i === slide ? 'active' : ''}
                                                onClick={() => setSlide(i)}
                                            >
                                                <span style={{ animationPlayState: paused ? 'paused' : 'running' }} />
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>
            </div>
        </main>
    );
}

export default Login;
