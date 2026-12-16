import React, { useEffect, useState } from 'react';
import WarpText from './WarpText';
import ThreeDPhotoCarousel from '@/components/ui/3d-carousel';

function useScrollY() {
    const [scrollY, setScrollY] = useState(0);

    useEffect(() => {
        let ticking = false;
        const handleScroll = () => {
            if (ticking) return;
            window.requestAnimationFrame(() => {
                setScrollY(window.scrollY);
                ticking = false;
            });
            ticking = true;
        };
        window.addEventListener('scroll', handleScroll, { passive: true });
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    return scrollY;
}

export function CatalogBrand() {
    return (
        <div className="wc-logo-wrapper" title="Sabari ERP">
            <svg className="wc-sabari-emblem" viewBox="0 0 50 52" fill="none" xmlns="http://www.w3.org/2000/svg">
                <defs>
                    <linearGradient id="sabariGoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#faf2e6" />
                        <stop offset="40%" stopColor="#e5c39c" />
                        <stop offset="100%" stopColor="#ba8b56" />
                    </linearGradient>
                    <linearGradient id="sabariDarkGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#ad7d49" />
                        <stop offset="100%" stopColor="#57381b" />
                    </linearGradient>
                </defs>
                <path d="M25 4 L45 16 V38 L25 50 L5 38 V16 Z" stroke="url(#sabariGoldGrad)" strokeWidth="3.5" strokeLinejoin="round" fill="none" />
                <path d="M34 15 C34 15 16 15 16 23 C16 31 34 29 34 37 C34 43 16 43 16 43" stroke="url(#sabariGoldGrad)" strokeWidth="4" strokeLinecap="round" fill="none" />
                <rect x="33" y="19" width="2" height="4" rx="0.5" fill="url(#sabariGoldGrad)" />
                <rect x="37" y="16" width="2" height="7" rx="0.5" fill="url(#sabariGoldGrad)" />
                <rect x="41" y="13" width="2" height="10" rx="0.5" fill="url(#sabariGoldGrad)" />
                <path d="M16 38 L25 43 L34 38 L25 33 Z" fill="url(#sabariGoldGrad)" opacity="0.9" />
                <path d="M16 38 L25 43 V48 L16 43 Z" fill="url(#sabariDarkGrad)" />
                <path d="M25 43 L34 38 V43 L25 48 Z" fill="url(#sabariGoldGrad)" />
            </svg>

            <div className="wc-brand-text-container">
                <div className="wc-brand-title">SABARI</div>
                <div className="wc-brand-tagline">INVENTORY • ORDERS • ANALYTICS</div>
            </div>
        </div>
    );
}

export function CatalogHero({ images, customer = false }) {
    const scrollY = useScrollY();
    return (
        <div className="wc-hero-section">
            <div
                className="wc-hero-text"
                style={{ transform: `translateY(${Math.min(scrollY * 0.12, 40)}px)`, opacity: 1 - Math.min(scrollY / 420, 0.6) }}
            >
                <span className="wc-eyebrow">{customer ? 'The Collection' : 'Inventory Console'}</span>
                <div className="wc-warp-heading-container">
                    <WarpText
                        text={customer ? "Wedding Cards\nCatalog" : "Wedding Cards\nInventory"}
                        color="#f5e6d3"
                        warpStrength={0.08}
                        warpScale={1.7}
                        speed={0.55}
                        pointerInfluence={0.42}
                        pointerStrength={0.38}
                        refraction={0.018}
                        ripple
                        fontSize={84}
                        fontWeight={800}
                        style={{ height: '200px', width: '100%' }}
                        fontFamily="'Outfit', sans-serif"
                        letterSpacing={-0.035}
                        lineHeight={0.96}
                        align="left"
                    />
                </div>
                <p className="wc-subheading">
                    {customer ? 'Browse our exclusive wedding card collections.' : 'Manage your wedding card inventory — view, add, edit, or remove cards.'}
                </p>
            </div>

            <div className="wc-hero-carousel-container">
                <ThreeDPhotoCarousel
                    images={images}
                    height={310}
                />
            </div>
        </div>
    );
}

export function CategoryFilter({ categories, selected, onChange }) {
    return (
        <div className="wc-filter-bar">
            <span className="wc-filter-label">Filter by Category:</span>
            <div className="wc-filter-pills">
                {categories.map((cat) => (
                    <button
                        key={cat}
                        className={`wc-filter-pill ${selected === cat ? 'active' : ''}`}
                        onClick={() => onChange(cat)}
                    >
                        {cat}
                    </button>
                ))}
            </div>
        </div>
    );
}

export function CardArtwork({ image, title, category, privatePreview = false }) {
    return (
        <div className="wc-card-img-wrap">
            {image ? (
                <img src={image} alt={title} crossOrigin={privatePreview ? 'use-credentials' : undefined} />
            ) : (
                <svg className="wc-card-placeholder-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1">
                    <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                    <circle cx="8.5" cy="8.5" r="1.5" />
                    <polyline points="21 15 16 10 5 21" />
                </svg>
            )}
            {category && (
                <span className="wc-card-category-badge">{category}</span>
            )}
        </div>
    );
}
