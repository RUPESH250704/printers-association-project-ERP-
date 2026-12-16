import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { session } from '../../services/api';

export default function ProtectedRoute() {
    const location = useLocation();
    const { user, expiresAt, generation } = useSyncExternalStore(session.subscribe, session.getSnapshot);
    const [checked, setChecked] = useState(null);
    const key = location.pathname + ':' + generation;
    useEffect(() => {
        let active = true;
        let checkId = 0;
        async function check() {
            const id = ++checkId;
            // Hide an already validated page while rechecking, preserving its unsaved form.
            setChecked(previous => previous?.key === key && previous.ok
                ? { ...previous, pending: true } : null);
            try {
                await session.validate();
                if (active && id === checkId) setChecked({ key, ok: true });
            } catch {
                if (active && id === checkId) setChecked({ key, ok: false });
            }
        }
        const hide = () => {
            ++checkId;
            flushSync(() => setChecked(previous => previous?.ok ? { ...previous, pending: true } : null));
        };
        const visible = () => { if (document.hidden) hide(); else check(); };
        const restored = event => { if (event.persisted) check(); };
        check();
        document.addEventListener('visibilitychange', visible);
        window.addEventListener('pagehide', hide);
        window.addEventListener('pageshow', restored);
        return () => {
            active = false;
            document.removeEventListener('visibilitychange', visible);
            window.removeEventListener('pagehide', hide);
            window.removeEventListener('pageshow', restored);
        };
    }, [key]);
    useEffect(() => {
        if (!user || !expiresAt) return undefined;
        const delay = Math.min(2147483647, Math.max(1000, expiresAt - Date.now()));
        const timeout = setTimeout(() => session.refresh().catch(() => {}), delay);
        return () => clearTimeout(timeout);
    }, [expiresAt, user]);
    if (checked?.key !== key) return <div role="status" className="session-loading">Checking your session…</div>;
    if (!checked.ok || !user) return <Navigate to={session.isLocked() ? '/wedding-cards/unlock' : '/login'} replace state={{ from: location.pathname }} />;
    return <>
        {checked.pending && <div role="status" className="session-loading">Checking your session…</div>}
        <div style={{ display: checked.pending ? 'none' : 'contents' }}><Outlet /></div>
    </>;
}
