import React, { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { session } from '../../services/api';
import { sessionMarker } from '../../services/session-client';
import { CatalogBrand, CatalogHero, CategoryFilter, CardArtwork } from './CatalogParts';
import WeddingCeremonyScene from './WeddingCeremonyScene';
import useScrollReveal from './useScrollReveal';
import UnlockCounter from './UnlockCounter';
import './WeddingCards.css';

function CustomerCatalog({ presentation, onExit, onOrder }) {
    const [category, setCategory] = useState('All');
    const { cards, gallery } = presentation;
    const categories = ['All', ...new Set(cards.map(card => card.category).filter(Boolean))];
    const filtered = category === 'All' ? cards : cards.filter(card => card.category === category);
    const grid = useScrollReveal([category, cards.length]);
    const previews = gallery?.length ? gallery : cards.map(card => card.image).filter(Boolean);
    return <>
        <header className="wc-topbar">
            <div className="wc-topbar-brand"><CatalogBrand /><span className="wc-badge-customer">Customer Catalog</span></div>
            <div className="wc-topbar-actions">
                <button className="wc-btn-admin-mode" aria-label="Exit Customer View" onClick={onExit}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" />
                    </svg>
                    <span>Exit Customer View</span>
                </button>
            </div>
        </header>
        <main className="wc-body">
            <CatalogHero customer images={previews.map(path => session.displayPreviewUrl(path))} />
            <CategoryFilter categories={categories} selected={category} onChange={setCategory} />
            <div className="wc-grid" ref={grid}>{filtered.map((card, i) =>
                <article className="wc-card" key={card.id} data-reveal style={{ transitionDelay: (i % 6) * 70 + 'ms' }}>
                    <CardArtwork title={card.title} category={card.category} privatePreview
                        image={card.image && session.displayPreviewUrl(card.image)} />
                    <div className="wc-card-body">
                        <h3 className="wc-card-title">{card.title}</h3>
                        <p className="wc-card-desc">{card.description || 'No description provided.'}</p>
                        <div className="wc-card-customer-actions">
                            <button className="wc-btn-order" onClick={() => onOrder(card.id)}>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                                    <circle cx="9" cy="21" r="1" />
                                    <circle cx="20" cy="21" r="1" />
                                    <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
                                </svg>
                                Order Now
                            </button>
                        </div>
                    </div>
                </article>)}</div>
        </main>
    </>;
}

export default function CustomerDisplay({ unlocking = false }) {
    const navigate = useNavigate();
    const [presentation, setPresentation] = useState(null);
    const end = useRef();
    end.current = () => { if (!unlocking) navigate('/wedding-cards/unlock', { replace: true }); };
    useEffect(() => {
        let request, deadline, poll;
        function cancel() {
            request?.abort();
            clearTimeout(deadline);
            clearTimeout(poll);
        }
        function close() {
            cancel();
            setPresentation(null);
            end.current();
        }
        function hide() {
            cancel();
            flushSync(() => setPresentation(null));
        }
        async function check() {
            if (document.hidden) return;
            request?.abort();
            const controller = new AbortController();
            request = controller;
            const start = performance.now();
            try {
                const data = await session.readDisplay(controller.signal);
                if (controller.signal.aborted) return;
                const remaining = data.expiresAt - data.serverTime - (performance.now() - start);
                if (!(remaining > 0) || !Array.isArray(data.cards)) return close();
                setPresentation(data);
                clearTimeout(deadline);
                clearTimeout(poll);
                deadline = setTimeout(close, remaining);
                poll = setTimeout(check, 3000);
            } catch {
                if (!controller.signal.aborted) close();
            }
        }
        const visibility = () => document.hidden ? hide() : check();
        const restored = event => { if (event.persisted) { hide(); check(); } };
        const changed = event => { if (event.key === sessionMarker || event.key === null) { hide(); check(); } };
        check();
        document.addEventListener('visibilitychange', visibility);
        window.addEventListener('pagehide', hide);
        window.addEventListener('pageshow', restored);
        window.addEventListener('storage', changed);
        return () => {
            cancel();
            document.removeEventListener('visibilitychange', visibility);
            window.removeEventListener('pagehide', hide);
            window.removeEventListener('pageshow', restored);
            window.removeEventListener('storage', changed);
        };
    }, []);

    return <div className="wc-page">
        <WeddingCeremonyScene className="wc-scene-canvas" />
        <div className="wc-scene-fade" aria-hidden="true" />
        {presentation && <CustomerCatalog presentation={presentation}
            onOrder={orderCardId => navigate('/wedding-cards/unlock', { state: { orderCardId } })}
            onExit={() => navigate('/wedding-cards/unlock')} />}
        {unlocking ? <UnlockCounter onClose={presentation ? () => navigate('/wedding-cards/display', { replace: true }) : undefined} />
            : !presentation && <div role="status" className="session-loading">Checking display access…</div>}
    </div>;
}
