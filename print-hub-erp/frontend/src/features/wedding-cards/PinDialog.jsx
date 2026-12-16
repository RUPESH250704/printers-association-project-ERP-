import React, { useEffect, useRef, useState } from 'react';

export default function PinDialog({ hint, submitLabel, onSubmit, onClose, disabled, unlocking, onSignIn, children }) {
    const dialog = useRef(null);
    const slots = useRef([]);
    const [digits, setDigits] = useState(['','','','']);
    const pin = digits.join('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    useEffect(() => {
        const node = dialog.current;
        node.showModal();
        slots.current[0].focus({ preventScroll: true });
        return () => node.close();
    }, []);

    function change(index, raw) {
        const input = raw.replace(/\D/g, '').slice(0,4-index);
        setError('');
        const next = [...digits];
        next.splice(index, input.length || 1, ...(input ? [...input] : ['']));
        setDigits(next);
        if (input) slots.current[Math.min(index + input.length, 3)].focus();
    }
    async function submit(event) {
        event.preventDefault();
        if (busy || disabled) return;
        if (pin.length !== 4) { setError('Enter your four-digit display PIN.'); return; }
        setBusy(true);
        try { await onSubmit(pin); }
        catch (failure) {
            setError(failure.message || 'Could not verify the PIN.');
            setDigits(['','','','']);
            requestAnimationFrame(() => slots.current[0]?.focus());
        } finally { setBusy(false); }
    }
    const dismiss = () => { if (!busy) onClose?.(); };
    return <dialog ref={dialog} className="wc-modal-overlay wc-pin-dialog" aria-labelledby="counter-pin-title"
        onCancel={event => { event.preventDefault(); dismiss(); }}
        onClick={event => { if (event.target === event.currentTarget) dismiss(); }}>
        <div className="wc-pin-modal-dark">
            <div className="wc-modal-header">
                <h2 id="counter-pin-title">Enter Security PIN</h2>
                {onClose && <button type="button" aria-label="Close" className="wc-modal-close wc-modal-close--dark" disabled={busy} onClick={dismiss}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="m18 6-12 12M6 6l12 12" />
                    </svg>
                </button>}
            </div>
            <form autoComplete="off" className="wc-modal-body" onSubmit={submit}>
                <p className="wc-pin-hint">{hint}</p>
                {children}
                <div className="wc-otp-field">
                    <label className="wc-otp-label" htmlFor={unlocking ? 'unlock-pin' : 'pin-slot-0'}>Enter 4-digit PIN</label>
                    <div className="wc-otp-group" role="group" aria-label="Enter 4-digit PIN">
                        {[0, 1, 2, 3].map(index => <input key={index}
                            id={unlocking ? (index === 0 ? 'unlock-pin' : 'unlock-pin-' + index) : 'pin-slot-' + index}
                            ref={node => { slots.current[index] = node; }} aria-label={`PIN digit ${index + 1}`}
                            type={CSS.supports('-webkit-text-security','disc')?'text':'password'}
                            inputMode="numeric" autoComplete="one-time-code" data-1p-ignore data-lpignore="true" disabled={busy}
                            className={'wc-otp-slot' + (digits[index] ? ' wc-otp-slot--filled' : '')}
                            maxLength={index === 0 ? 4 : 1} value={digits[index] || ''}
                            onPaste={e=>{e.preventDefault();change(index,e.clipboardData.getData('text'));}}
                            onFocus={e => e.target.select()} onChange={e => change(index, e.target.value)}
                            onKeyDown={e => { if (e.key === 'Backspace' && !digits[index] && index > 0) slots.current[index - 1].focus(); }} />)}
                    </div>
                    {error && <span className="wc-pin-error" role="alert">{error}</span>}
                </div>
                <button type="submit" className="wc-btn-submit" disabled={busy || disabled}>{submitLabel}</button>
                {onSignIn && (!onClose || error) && <button type="button" className="wc-pin-signin" onClick={onSignIn}>Sign in with email and password</button>}
            </form>
        </div>
    </dialog>;
}
