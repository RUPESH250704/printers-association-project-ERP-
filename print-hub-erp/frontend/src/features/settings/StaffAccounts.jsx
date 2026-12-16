import React, { useEffect, useState } from 'react';
import api from '../../services/api';
import { passwordValidationError } from '../auth/password-validation';

export default function StaffAccounts({ revision, currentUser, onSignedOut }) {
    const [users, setUsers] = useState([]);
    const [selected, setSelected] = useState('');
    const [password, setPassword] = useState('');
    const [pin, setPin] = useState('');
    const [currentPassword, setCurrentPassword] = useState('');
    const [message, setMessage] = useState('');
    const [busy, setBusy] = useState(false);
    const user = users.find(item => String(item.id) === selected);
    async function load() { const data = await api.get('/auth/users'); setUsers(data.users); }
    useEffect(() => { load().catch(error => setMessage(error.message)); }, [revision]);
    async function change(action) {
        if (!user || busy) return;
        if (action === 'password') {
            const error = passwordValidationError(password);
            if (error) return setMessage(error);
        }
        setBusy(true);
        setMessage('');
        try {
            const path = '/auth/users/' + user.id;
            if (action === 'password') await api.put(path + '/password', { password });
            if (action === 'pin') await api.put(path + '/display-pin', { pin, currentPassword });
            if (action === 'active') await api.patch(path, { isActive: !user.isActive });
            if (action === 'role') await api.patch(path, { role: user.role === 'ADMIN' ? 'USER' : 'ADMIN' });
            setPassword(''); setPin(''); setCurrentPassword('');
            if (user.id === currentUser.id && action !== 'pin') return onSignedOut();
            await load();
            setMessage('Staff account updated.');
        } catch (error) { setMessage(error.message); }
        finally { setBusy(false); }
    }
    return <section className="set-card">
        <h3>Manage Staff Accounts</h3>
        <p className="set-card-desc">Manage access without removing staff history. Password resets and access changes sign out that employee.</p>
        <div className="set-form">
            <div className="set-form-group">
                <label htmlFor="staff-account">Staff account</label>
                <select className="set-form-input set-form-select" id="staff-account" value={selected} disabled={busy} onChange={event => {
                    setSelected(event.target.value); setPassword(''); setPin(''); setCurrentPassword(''); setMessage('');
                }}>
                    <option value="">Select an account</option>
                    {users.map(item => <option key={item.id} value={item.id}>{item.name || item.email} — {item.email} ({item.role}, {item.isActive ? 'Active' : 'Inactive'})</option>)}
                </select>
            </div>
            {user && <>
                <button className="set-btn-primary" disabled={busy} onClick={() => change('active')}>{user.isActive ? 'Deactivate Account' : 'Activate Account'}</button>
                <button className="set-btn-primary" disabled={busy} onClick={() => change('role')}>Change to {user.role === 'ADMIN' ? 'User' : 'Admin'}</button>
                <form className="set-form" onSubmit={event => { event.preventDefault(); change('password'); }}>
                    <div className="set-form-group"><label htmlFor="staff-password">New employee password</label>
                        <input className="set-form-input" id="staff-password" type="password" autoComplete="new-password" required value={password} onChange={event => setPassword(event.target.value)} /></div>
                    <button className="set-btn-primary" disabled={busy}>Reset Employee Password</button>
                </form>
                <form className="set-form" onSubmit={event => { event.preventDefault(); change('pin'); }}>
                    <div className="set-form-group"><label htmlFor="staff-pin">Employee display PIN</label>
                        <input className="set-form-input" id="staff-pin" type={CSS.supports('-webkit-text-security','disc')?'text':'password'} style={{WebkitTextSecurity:'disc'}} autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} required value={pin} onChange={event => setPin(event.target.value)} /></div>
                    <div className="set-form-group"><label htmlFor="staff-admin-password">Your administrator password</label>
                        <input className="set-form-input" id="staff-admin-password" type="password" autoComplete="current-password" required value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} /></div>
                    <button className="set-btn-primary" disabled={busy}>Save Employee PIN</button>
                </form>
            </>}
            {message && <p role="status">{message}</p>}
        </div>
    </section>;
}
