import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import WeddingCeremonyScene from '../wedding-cards/WeddingCeremonyScene';
import { passwordValidationError } from '../auth/password-validation';
import { authService } from '../../services/auth.service';
import api from '../../services/api';
import './Settings.css';
import Records from './Records';
import StaffAccounts from './StaffAccounts';

/* Reusable 4-digit OTP slot group (same interaction pattern as the
   Wedding Cards PIN modal) */
function OtpSlotGroup({ idPrefix, value, onChange, autoFocus }) {
    const slotRefs = useRef([]);

    const handleSlotChange = (index, raw) => {
        const digits = raw.replace(/\D/g, '');
        if (!digits) {
            onChange(value.slice(0, index) + value.slice(index + 1));
            return;
        }
        const next = index === 0 && digits.length > 1
            ? digits.slice(0, 4)
            : `${value.slice(0, index)}${digits[0]}${value.slice(index + 1)}`.slice(0, 4);
        onChange(next);
        slotRefs.current[Math.min(index + digits.length, 3)]?.focus();
    };

    const handleKeyDown = (index, e) => {
        if (e.key === 'Backspace' && !value[index] && index > 0) {
            slotRefs.current[index - 1]?.focus();
        }
    };

    return (
        <div className="set-otp-group" role="group">
            {[0, 1, 2, 3].map((index) => (
                <input
                    key={index}
                    id={`${idPrefix}-${index}`}
                    ref={(el) => { slotRefs.current[index] = el; }}
                    className={`set-otp-slot${value[index] ? ' set-otp-slot--filled' : ''}`}
                    type={CSS.supports('-webkit-text-security','disc')?'text':'password'}
                    style={{WebkitTextSecurity:'disc'}}
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    maxLength={index === 0 ? 4 : 1}
                    value={value[index] || ''}
                    onChange={(e) => handleSlotChange(index, e.target.value)}
                    onKeyDown={(e) => handleKeyDown(index, e)}
                    autoFocus={autoFocus && index === 0}
                    aria-label={`${idPrefix} digit ${index + 1}`}
                />
            ))}
        </div>
    );
}

export default function Settings() {
    const navigate = useNavigate();

    const [profileOpen, setProfileOpen] = useState(false);
    const profileRef = useRef(null);
    const [toastMessage, setToastMessage] = useState('');

    const showToast = (msg) => {
        setToastMessage(msg);
        setTimeout(() => setToastMessage(''), 3500);
    };

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (profileRef.current && !profileRef.current.contains(e.target)) {
                setProfileOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    /* ---------- Change Password ---------- */
    const [pwForm, setPwForm] = useState({ current: '', next: '', confirm: '' });
    const [pwError, setPwError] = useState('');
    const [pwSubmitting, setPwSubmitting] = useState(false);

    const handlePwChange = (e) => {
        setPwForm({ ...pwForm, [e.target.name]: e.target.value });
        if (pwError) setPwError('');
    };

    const handlePwSubmit = async (e) => {
        e.preventDefault();
        if (!pwForm.current || pwForm.current.length > 1024) {
            setPwError('Enter your current password.');
            return;
        }
        const passwordError = passwordValidationError(pwForm.next);
        if (passwordError) {
            setPwError(passwordError);
            return;
        }
        if (pwForm.next !== pwForm.confirm) {
            setPwError('New password and confirmation do not match.');
            return;
        }

        setPwSubmitting(true);
        try {
            await authService.changePassword({
                currentPassword: pwForm.current,
                newPassword: pwForm.next,
            });
            navigate('/login', { replace: true });
        } catch (err) {
            setPwError(err?.message || 'Could not update password. Please try again.');
        } finally {
            setPwSubmitting(false);
        }
    };

    /* ---------- Change Security PIN ---------- */
    const [pinPassword, setPinPassword] = useState('');
    const [savingPin, setSavingPin] = useState(false);
    const [newPin, setNewPin] = useState('');
    const [confirmPin, setConfirmPin] = useState('');
    const [pinError, setPinError] = useState('');

    const handlePinSubmit = async (e) => {
        e.preventDefault();
        if (savingPin) return;
        if (!pinPassword) {
            setPinError('Enter your account password.');
            return;
        }
        if (newPin.length !== 4) {
            setPinError('New PIN must be 4 digits.');
            return;
        }
        if (newPin !== confirmPin) {
            setPinError('New PIN and confirmation do not match.');
            return;
        }
        setSavingPin(true);
        try {
            await api.put('/auth/display-pin', { currentPassword: pinPassword, pin: newPin });
            setNewPin('');
            setConfirmPin('');
            setPinError('');
            showToast('Security PIN saved.');
        } catch (error) { setPinError(error.message); }
        finally { setPinPassword(''); setSavingPin(false); }
    };

    /* ---------- Logout ---------- */
    const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

    /* ---------- Create User (ADMIN only) ---------- */
    const currentUser = authService.getCurrentUser();
    const [cuForm, setCuForm] = useState({ name: '', email: '', password: '', role: 'USER' });
    const [cuError, setCuError] = useState('');
    const [cuSubmitting, setCuSubmitting] = useState(false);
    const [staffRevision, setStaffRevision] = useState(0);

    const handleCuChange = (e) => {
        setCuForm({ ...cuForm, [e.target.name]: e.target.value });
        if (cuError) setCuError('');
    };

    const handleCuSubmit = async (e) => {
        e.preventDefault();
        if (!cuForm.name.trim()) { setCuError('Name is required.'); return; }
        const passwordError = passwordValidationError(cuForm.password);
        if (passwordError) { setCuError(passwordError); return; }
        setCuSubmitting(true);
        try {
            await authService.createUser(cuForm);
            setStaffRevision(value => value + 1);
            showToast(`Account created for ${cuForm.email}`);
            setCuForm({ name: '', email: '', password: '', role: 'USER' });
        } catch (err) {
            setCuError(err?.message || 'Could not create user.');
        } finally {
            setCuSubmitting(false);
        }
    };

    const handleLogout = async () => {
        try {
            await authService.logout();
        } catch {
            // Login displays the pending server sign-out and retries before the next sign-in.
        } finally {
            navigate('/login', { replace: true });
        }
    };

    return (
        <div className="set-page">
            <WeddingCeremonyScene className="set-scene-canvas" />
            <div className="set-scene-fade" aria-hidden="true" />

            {toastMessage && <div className="set-toast">{toastMessage}</div>}

            {/* ===== Top Navbar ===== */}
            <header className="set-topbar">
                <div className="set-topbar-brand" onClick={() => navigate('/dashboard')} title="Sabari ERP">
                    <svg className="set-sabari-emblem" viewBox="0 0 50 52" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <defs>
                            <linearGradient id="setGoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                                <stop offset="0%" stopColor="#faf2e6" />
                                <stop offset="40%" stopColor="#e5c39c" />
                                <stop offset="100%" stopColor="#ba8b56" />
                            </linearGradient>
                            <linearGradient id="setDarkGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                                <stop offset="0%" stopColor="#ad7d49" />
                                <stop offset="100%" stopColor="#57381b" />
                            </linearGradient>
                        </defs>
                        <path d="M25 4 L45 16 V38 L25 50 L5 38 V16 Z" stroke="url(#setGoldGrad)" strokeWidth="3.5" strokeLinejoin="round" fill="none" />
                        <path d="M34 15 C34 15 16 15 16 23 C16 31 34 29 34 37 C34 43 16 43 16 43" stroke="url(#setGoldGrad)" strokeWidth="4" strokeLinecap="round" fill="none" />
                        <rect x="33" y="19" width="2" height="4" rx="0.5" fill="url(#setGoldGrad)" />
                        <rect x="37" y="16" width="2" height="7" rx="0.5" fill="url(#setGoldGrad)" />
                        <rect x="41" y="13" width="2" height="10" rx="0.5" fill="url(#setGoldGrad)" />
                        <path d="M16 38 L25 43 L34 38 L25 33 Z" fill="url(#setGoldGrad)" opacity="0.9" />
                        <path d="M16 38 L25 43 V48 L16 43 Z" fill="url(#setDarkGrad)" />
                        <path d="M25 43 L34 38 V43 L25 48 Z" fill="url(#setGoldGrad)" />
                    </svg>
                    <div className="set-brand-text">
                        <span className="set-brand-title">SABARI</span>
                        <span className="set-brand-tagline">INVENTORY • ORDERS • ANALYTICS</span>
                    </div>
                </div>

                <div className="set-topbar-actions">
                    <button className="set-nav-link-btn" onClick={() => navigate('/dashboard')}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <rect x="3" y="3" width="7" height="9" rx="1" />
                            <rect x="14" y="3" width="7" height="5" rx="1" />
                            <rect x="14" y="12" width="7" height="9" rx="1" />
                            <rect x="3" y="16" width="7" height="5" rx="1" />
                        </svg>
                        <span>Dashboard</span>
                    </button>

                    <div className="set-profile-container" ref={profileRef}>
                        <button
                            className="set-btn-profile-circle"
                            onClick={() => setProfileOpen((prev) => !prev)}
                            aria-expanded={profileOpen}
                            title="User Profile"
                        >
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                                <circle cx="12" cy="7" r="4" />
                            </svg>
                        </button>

                        {profileOpen && (
                            <div className="set-profile-dropdown">
                                <button className="set-dropdown-item" onClick={() => { setProfileOpen(false); navigate('/dashboard'); }}>
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <rect x="3" y="3" width="7" height="9" rx="1" />
                                        <rect x="14" y="3" width="7" height="5" rx="1" />
                                        <rect x="14" y="12" width="7" height="9" rx="1" />
                                        <rect x="3" y="16" width="7" height="5" rx="1" />
                                    </svg>
                                    <span>Dashboard</span>
                                </button>
                                <button className="set-dropdown-item" onClick={() => { setProfileOpen(false); navigate('/wedding-cards'); }}>
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                                        <circle cx="8.5" cy="8.5" r="1.5" />
                                        <polyline points="21 15 16 10 5 21" />
                                    </svg>
                                    <span>Wedding Cards Inventory</span>
                                </button>
                                <button className="set-dropdown-item" onClick={() => { setProfileOpen(false); navigate('/services'); }}>
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                                        <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
                                        <line x1="12" y1="22.08" x2="12" y2="12" />
                                    </svg>
                                    <span>Services Hub</span>
                                </button>
                                <button className="set-dropdown-item active" onClick={() => setProfileOpen(false)}>
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <circle cx="12" cy="12" r="3" />
                                        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
                                    </svg>
                                    <span>Settings</span>
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </header>

            {/* ===== Main Body ===== */}
            <main className="set-body">
                <div className="set-hero-header">
                    <div>
                        <h1 className="set-hero-title">Settings</h1>
                        <p className="set-hero-subtitle">
                            Manage your account security — update your password, change your display-mode PIN, or sign out of Sabari ERP.
                        </p>
                    </div>
                </div>

                <div className="set-grid">
                    {/* ---- Change Password Card ---- */}
                    <section className="set-card">
                        <div className="set-card-icon-wrap">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                            </svg>
                        </div>
                        <h3>Change Password</h3>
                        <p className="set-card-desc">Update the password used to sign in to your Sabari ERP account.</p>

                        <form className="set-form" onSubmit={handlePwSubmit}>
                            <div className="set-form-group">
                                <label>Current Password</label>
                                <input
                                    type="password"
                                    name="current"
                                    className="set-form-input"
                                    value={pwForm.current}
                                    onChange={handlePwChange}
                                    placeholder="Enter current password"
                                />
                            </div>
                            <div className="set-form-group">
                                <label>New Password</label>
                                <input
                                    type="password"
                                    name="next"
                                    className="set-form-input"
                                    value={pwForm.next}
                                    onChange={handlePwChange}
                                    placeholder="At least 8 characters"
                                />
                            </div>
                            <div className="set-form-group">
                                <label>Confirm New Password</label>
                                <input
                                    type="password"
                                    name="confirm"
                                    className="set-form-input"
                                    value={pwForm.confirm}
                                    onChange={handlePwChange}
                                    placeholder="Re-enter new password"
                                />
                            </div>

                            {pwError && <span className="set-error-text">{pwError}</span>}

                            <button type="submit" className="set-btn-primary" disabled={pwSubmitting}>
                                {pwSubmitting ? 'Updating…' : 'Update Password'}
                            </button>
                        </form>
                    </section>

                    {/* ---- Change PIN Card ---- */}
                    {currentUser?.role === 'ADMIN' && <section className="set-card">
                        <div className="set-card-icon-wrap">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                <circle cx="12" cy="12" r="3" />
                            </svg>
                        </div>
                        <h3>Security PIN</h3>
                        <p className="set-card-desc">Set or change your PIN to lock and unlock the counter. Saving it signs out your locked counters.</p>

                        <form className="set-form" onSubmit={handlePinSubmit}>
                            <div className="set-form-group">
                                <label htmlFor="pin-password">Account password</label>
                                <input id="pin-password" className="set-form-input" type="password" autoComplete="current-password" value={pinPassword} onChange={e => setPinPassword(e.target.value)} required />
                            </div>
                            <div className="set-form-group">
                                <label>New PIN</label>
                                <OtpSlotGroup idPrefix="new-pin" value={newPin} onChange={setNewPin} />
                            </div>
                            <div className="set-form-group">
                                <label>Confirm New PIN</label>
                                <OtpSlotGroup idPrefix="confirm-pin" value={confirmPin} onChange={setConfirmPin} />
                            </div>

                            {pinError && <span className="set-error-text">{pinError}</span>}

                            <button type="submit" className="set-btn-primary" disabled={savingPin}>
                                {savingPin ? 'Saving…' : 'Save PIN'}
                            </button>
                        </form>
                    </section>}
                    {/* ---- Create User Card (ADMIN only) ---- */}
                    {currentUser?.role === 'ADMIN' && (
                        <section className="set-card">
                            <div className="set-card-icon-wrap">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                                    <circle cx="9" cy="7" r="4" />
                                    <line x1="19" y1="8" x2="19" y2="14" />
                                    <line x1="22" y1="11" x2="16" y2="11" />
                                </svg>
                            </div>
                            <h3>Create Staff Account</h3>
                            <p className="set-card-desc">Add a new team member. They can change their password after logging in.</p>

                            <form className="set-form" onSubmit={handleCuSubmit}>
                                <div className="set-form-group">
                                    <label>Full Name</label>
                                    <input type="text" name="name" className="set-form-input" value={cuForm.name} onChange={handleCuChange} placeholder="e.g. Ravi Kumar" />
                                </div>
                                <div className="set-form-group">
                                    <label>Email</label>
                                    <input type="email" name="email" className="set-form-input" value={cuForm.email} onChange={handleCuChange} placeholder="staff@example.com" />
                                </div>
                                <div className="set-form-group">
                                    <label>Temporary Password</label>
                                    <input type="password" name="password" className="set-form-input" value={cuForm.password} onChange={handleCuChange} placeholder="Min. 8 characters" />
                                </div>
                                <div className="set-form-group">
                                    <label>Role</label>
                                    <select name="role" className="set-form-input set-form-select" value={cuForm.role} onChange={handleCuChange}>
                                        <option value="USER">User</option>
                                        <option value="ADMIN">Admin</option>
                                    </select>
                                </div>

                                {cuError && <span className="set-error-text">{cuError}</span>}

                                <button type="submit" className="set-btn-primary" disabled={cuSubmitting}>
                                    {cuSubmitting ? 'Creating…' : 'Create Account'}
                                </button>
                            </form>
                        </section>
                    )}

                    <Records/>
                    {currentUser?.role === 'ADMIN' && <StaffAccounts revision={staffRevision} currentUser={currentUser} onSignedOut={handleLogout} />}
                    <section className="set-card set-card-danger">
                        <div className="set-card-icon-wrap set-card-icon-danger">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                                <polyline points="16 17 21 12 16 7" />
                                <line x1="21" y1="12" x2="9" y2="12" />
                            </svg>
                        </div>
                        <h3>Session</h3>
                        <p className="set-card-desc">Sign out of Sabari ERP on this device. You'll need to log in again to access the console.</p>

                        <button className="set-btn-danger" onClick={() => setLogoutConfirmOpen(true)}>
                            Log Out
                        </button>
                    </section>
                </div>
            </main>

            {/* ===== Logout Confirmation Modal ===== */}
            {logoutConfirmOpen && (
                <div className="set-modal-overlay" onClick={() => setLogoutConfirmOpen(false)}>
                    <div className="set-modal-box" onClick={(e) => e.stopPropagation()}>
                        <div className="set-modal-header">
                            <h3>Confirm Logout</h3>
                            <button className="set-modal-close-btn" onClick={() => setLogoutConfirmOpen(false)}>✕</button>
                        </div>
                        <p className="set-modal-text">Are you sure you want to log out of Sabari ERP?</p>
                        <div className="set-modal-footer">
                            <button className="set-btn-cancel" onClick={() => setLogoutConfirmOpen(false)}>
                                Cancel
                            </button>
                            <button className="set-btn-danger" onClick={handleLogout}>
                                Yes, Log Out
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
