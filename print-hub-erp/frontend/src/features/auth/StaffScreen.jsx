import React, { useEffect, useState } from 'react';
import api from '../../services/api';

export default function StaffScreen({ name, component: Screen }) {
    const [reference, setReference] = useState(null);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        const controller = new AbortController();
        api.get('/reference/' + name, { signal: controller.signal, params:name==='orders'?{page:1,limit:50}:undefined }).then(
            data => { if (!controller.signal.aborted) setReference(data); },
            () => { if (!controller.signal.aborted) setFailed(true); },
        );
        return () => controller.abort();
    }, [name, attempt]);
    if (failed) return <div role="alert">Could not load this screen. <button onClick={() => {
        setFailed(false);
        setAttempt(value => value + 1);
    }}>Retry</button></div>;
    return reference ? <Screen {...reference} /> : <div role="status" className="session-loading">Loading…</div>;
}
