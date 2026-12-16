import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { session } from '../../services/api';
import PinDialog from './PinDialog';

export default function UnlockCounter({ onClose }) {
    const navigate = useNavigate();
    const orderCardId = useLocation().state?.orderCardId;
    const [ready, setReady] = useState(false);

    useEffect(() => {
        const controller = new AbortController();
        let deadline;
        const login = () => navigate('/login', { replace: true, state: orderCardId == null ? null : { orderCardId } });
        async function check() {
            try {
                const status = await session.counterStatus(controller.signal);
                if (controller.signal.aborted) return;
                clearTimeout(deadline);
                if (!status.locked || status.expiresAt <= status.serverTime) return login();
                setReady(true);
                deadline = setTimeout(login, Math.min(2147483647, status.expiresAt - status.serverTime));
            } catch { if (!controller.signal.aborted) login(); }
        }
        const visible = () => { if (!document.hidden) check(); };
        check();
        const poll = setInterval(visible, 15000);
        document.addEventListener('visibilitychange', visible);
        window.addEventListener('pageshow', visible);
        return () => {
            controller.abort();
            clearInterval(poll);
            clearTimeout(deadline);
            document.removeEventListener('visibilitychange', visible);
            window.removeEventListener('pageshow', visible);
        };
    }, [navigate, orderCardId]);

    async function unlock(pin) {
        try {
            await session.unlock(pin);
            navigate('/wedding-cards', { replace: true, state: orderCardId == null ? null : { orderCardId } });
        } catch (failure) {
            if (failure.status === 401 || session.logoutPending()) navigate('/login', { replace: true, state: orderCardId == null ? null : { orderCardId } });
            else throw failure;
        }
    }
    if (!ready) return <div role="status" className="session-loading">Checking counter session…</div>;
    return <PinDialog unlocking hint={orderCardId != null ? 'Staff PIN required to open the selected design for ordering.' : onClose ? 'Enter PIN to exit Customer Display Mode and return to staff.' : 'Enter your PIN to return to staff.'}
        submitLabel="Verify & Exit Customer View" onSubmit={unlock} onClose={onClose}
        onSignIn={() => navigate('/login', { replace: true, state: orderCardId == null ? null : { orderCardId } })} />;
}
