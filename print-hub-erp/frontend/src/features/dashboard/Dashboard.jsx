import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import WeddingCeremonyScene from '../wedding-cards/WeddingCeremonyScene';
import './Dashboard.css';

const TIMEFRAME_OPTIONS = [
    { key: '7d', label: 'Last 7 days' },
    { key: '30d', label: 'Last 30 days' },
    { key: '60d', label: 'Last 60 days' },
    { key: '90d', label: 'Last 90 days' },
];

function Dashboard({ timeframes }) {
    const navigate = useNavigate();
    const [loadedAt] = useState(() => new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'}));
    const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
    const [timeframeDropdownOpen, setTimeframeDropdownOpen] = useState(false);
    const [selectedTimeframe, setSelectedTimeframe] = useState('30d');
    const [hoveredPointIndex, setHoveredPointIndex] = useState(null);
    const [toastMessage, setToastMessage] = useState('');

    const profileRef = useRef(null);
    const timeframeRef = useRef(null);
    const svgRef = useRef(null);

    // Close dropdowns on outside click
    useEffect(() => {
        const handleClickOutside = (event) => {
            if (profileRef.current && !profileRef.current.contains(event.target)) {
                setProfileDropdownOpen(false);
            }
            if (timeframeRef.current && !timeframeRef.current.contains(event.target)) {
                setTimeframeDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, []);

    const showToast = (msg) => {
        setToastMessage(msg);
        setTimeout(() => setToastMessage(''), 3500);
    };

    const currentDataset = useMemo(() => {
        return timeframes[selectedTimeframe] || timeframes['30d'];
    }, [selectedTimeframe, timeframes]);

    const chartPoints = currentDataset.points;
    const currentStats = currentDataset.stats;

    // SVG Coordinate & Path Calculation for Combo Chart
    const svgWidth = 720;
    const svgHeight = 280;
    const padding = { top: 28, right: 24, bottom: 42, left: 24 };
    const chartAreaWidth = svgWidth - padding.left - padding.right;
    const chartAreaHeight = svgHeight - padding.top - padding.bottom;

    const maxVal = useMemo(() => {
        const highestVal = Math.max(
            ...chartPoints.map((p) => Math.max(p.revenue, p.invested))
        );
        return Math.max(1,highestVal) * 1.15; // 15% top headroom
    }, [chartPoints]);

    const minVal = Math.min(0,...chartPoints.map(p=>p.revenue))*1.15;
    const maxVolume = useMemo(() => {
        return Math.max(1,...chartPoints.map((p) => p.volume)) * 1.35;
    }, [chartPoints]);

    // Computed coordinates for each point
    const computedPoints = useMemo(() => {
        const count = chartPoints.length;
        return chartPoints.map((pt, idx) => {
            const x = padding.left + (idx / (count - 1)) * chartAreaWidth;
            const yRevenue = padding.top + (1 - (pt.revenue-minVal) / (maxVal-minVal)) * chartAreaHeight;
            const yInvested = padding.top + (1 - (pt.invested-minVal) / (maxVal-minVal)) * chartAreaHeight;
            const barHeight = (pt.volume / maxVolume) * (chartAreaHeight * 0.7);
            const yBar = padding.top + chartAreaHeight - barHeight;
            return {
                ...pt,
                x,
                yRevenue,
                yInvested,
                yBar,
                barHeight,
                index: idx,
            };
        });
    }, [chartPoints, minVal, maxVal, maxVolume, chartAreaWidth, chartAreaHeight, padding]);

    // Helper to generate smooth cubic bezier path (stable reference)
    const generateSmoothPath = useCallback((pts, key) => {
        if (!pts.length) return '';
        let d = `M ${pts[0].x} ${pts[0][key]}`;
        for (let i = 0; i < pts.length - 1; i++) {
            const p0 = i > 0 ? pts[i - 1] : pts[0];
            const p1 = pts[i];
            const p2 = pts[i + 1];
            const p3 = i < pts.length - 2 ? pts[i + 2] : p2;

            const cp1x = p1.x + (p2.x - p0.x) / 6;
            const cp1y = p1[key] + (p2[key] - p0[key]) / 6;
            const cp2x = p2.x - (p3.x - p1.x) / 6;
            const cp2y = p2[key] - (p3[key] - p1[key]) / 6;

            d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2[key]}`;
        }
        return d;
    }, []);

    const revenueLinePath = useMemo(() => generateSmoothPath(computedPoints, 'yRevenue'), [computedPoints, generateSmoothPath]);
    const investedLinePath = useMemo(() => generateSmoothPath(computedPoints, 'yInvested'), [computedPoints]);

    const revenueAreaPath = useMemo(() => {
        if (!computedPoints.length) return '';
        const line = generateSmoothPath(computedPoints, 'yRevenue');
        const first = computedPoints[0];
        const last = computedPoints[computedPoints.length - 1];
        const bottom = padding.top + chartAreaHeight;
        return `${line} L ${last.x} ${bottom} L ${first.x} ${bottom} Z`;
    }, [computedPoints, chartAreaHeight, padding, generateSmoothPath]);

    // Active hovered point details
    const activePoint = hoveredPointIndex !== null ? computedPoints[hoveredPointIndex] : null;

    const handleMouseMove = useCallback((e) => {
        if (!svgRef.current || !computedPoints.length) return;
        const rect = svgRef.current.getBoundingClientRect();
        const mouseX = ((e.clientX - rect.left) / rect.width) * svgWidth;

        // Find closest point by x coordinate
        let closestIdx = 0;
        let minDiff = Infinity;
        computedPoints.forEach((pt, idx) => {
            const diff = Math.abs(pt.x - mouseX);
            if (diff < minDiff) {
                minDiff = diff;
                closestIdx = idx;
            }
        });
        setHoveredPointIndex(closestIdx);
    }, [computedPoints]);

    const handleMouseLeave = useCallback(() => {
        setHoveredPointIndex(null);
    }, []);

    const completedRatio = Math.round(
        (currentStats.completed / (currentStats.completed + currentStats.remaining || 1)) * 100
    );

    return (
        <div className="ph-dashboard-root">
            <WeddingCeremonyScene className="ph-scene-canvas" />
            <div className="ph-scene-fade" aria-hidden="true" />
            {toastMessage && <div className="ph-toast">{toastMessage}</div>}

            {/* ===== Top Navbar ===== */}
            <header className="ph-topbar">
                <div className="ph-topbar-left">
                    <div className="ph-brand-wrap" onClick={() => navigate('/dashboard')} title="Sabari ERP">
                        <svg className="ph-sabari-emblem" viewBox="0 0 50 52" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <defs>
                                <linearGradient id="phSabariGoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                                    <stop offset="0%" stopColor="#faf2e6" />
                                    <stop offset="40%" stopColor="#e5c39c" />
                                    <stop offset="100%" stopColor="#ba8b56" />
                                </linearGradient>
                                <linearGradient id="phSabariDarkGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                                    <stop offset="0%" stopColor="#ad7d49" />
                                    <stop offset="100%" stopColor="#57381b" />
                                </linearGradient>
                            </defs>
                            <path d="M25 4 L45 16 V38 L25 50 L5 38 V16 Z" stroke="url(#phSabariGoldGrad)" strokeWidth="3.5" strokeLinejoin="round" fill="none" />
                            <path d="M34 15 C34 15 16 15 16 23 C16 31 34 29 34 37 C34 43 16 43 16 43" stroke="url(#phSabariGoldGrad)" strokeWidth="4" strokeLinecap="round" fill="none" />
                            <rect x="33" y="19" width="2" height="4" rx="0.5" fill="url(#phSabariGoldGrad)" />
                            <rect x="37" y="16" width="2" height="7" rx="0.5" fill="url(#phSabariGoldGrad)" />
                            <rect x="41" y="13" width="2" height="10" rx="0.5" fill="url(#phSabariGoldGrad)" />
                            <path d="M16 38 L25 43 L34 38 L25 33 Z" fill="url(#phSabariGoldGrad)" opacity="0.9" />
                            <path d="M16 38 L25 43 V48 L16 43 Z" fill="url(#phSabariDarkGrad)" />
                            <path d="M25 43 L34 38 V43 L25 48 Z" fill="url(#phSabariGoldGrad)" />
                        </svg>
                        <div className="ph-brand-text">
                            <div className="ph-brand-name">SABARI</div>
                            <div className="ph-brand-sub">INVENTORY • ORDERS • ANALYTICS</div>
                        </div>
                    </div>
                </div>

                <div className="ph-topbar-right">
                    <button className="ph-nav-action-btn" onClick={() => navigate('/wedding-cards')}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                            <circle cx="8.5" cy="8.5" r="1.5" />
                            <polyline points="21 15 16 10 5 21" />
                        </svg>
                        <span>Wedding Cards Catalog</span>
                    </button>

                    {/* Profile Dropdown */}
                    <div className="ph-profile-menu-wrap" ref={profileRef}>
                        <button
                            className="ph-profile-avatar-btn"
                            onClick={() => setProfileDropdownOpen((prev) => !prev)}
                            aria-expanded={profileDropdownOpen}
                            title="Profile Options"
                        >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                                <circle cx="12" cy="7" r="4" />
                            </svg>
                        </button>

                        {profileDropdownOpen && (
                             <div className="ph-dropdown-menu">
                                 <button
                                     className="ph-dropdown-item active"
                                     onClick={() => {
                                    setProfileDropdownOpen(false);
                                    navigate('/dashboard');
                                }}
        >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="3" width="7" height="9" rx="1" />
                <rect x="14" y="3" width="7" height="5" rx="1" />
                <rect x="14" y="12" width="7" height="9" rx="1" />
                <rect x="3" y="16" width="7" height="5" rx="1" />
            </svg>
            <span>Dashboard</span>
        </button>
        <button
            className="ph-dropdown-item"
            onClick={() => {
                setProfileDropdownOpen(false);
                navigate('/wedding-cards');
            }}
        >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                <circle cx="8.5" cy="8.5" r="1.5" />
                <polyline points="21 15 16 10 5 21" />
            </svg>
            <span>Wedding Cards Inventory</span>
        </button>
        <button
            className="ph-dropdown-item"
            onClick={() => {
                setProfileDropdownOpen(false);
                navigate('/services');
            }}
        >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
                <line x1="12" y1="22.08" x2="12" y2="12" />
            </svg>
            <span>Services</span>
        </button>
        <button
            className="ph-dropdown-item"
            onClick={() => {
                setProfileDropdownOpen(false);
                navigate('/orders');
            }}
        >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
                <rect x="9" y="3" width="6" height="4" rx="1" />
                <line x1="9" y1="12" x2="15" y2="12" />
                <line x1="9" y1="16" x2="13" y2="16" />
            </svg>
            <span>Orders</span>
        </button>
        <button
            className="ph-dropdown-item"
            onClick={() => {
                setProfileDropdownOpen(false);
                navigate('/settings');
            }}
        >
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

            {/* ===== Main Bento Grid Container ===== */}
            <main className="ph-bento-container">
                {/* Page Heading and Context Header */}
                <div className="ph-section-header">
                    <div>
                        <h1 className="ph-main-title">Production & Revenue Dashboard</h1>
                        <p className="ph-main-subtitle">
                            Real-time press metrics, capital investments, order throughput, and fulfillment tracking.
                        </p>
                    </div>

                    <div className="ph-header-meta">
                        <span className="ph-meta-tag">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <circle cx="12" cy="12" r="10" />
                                <polyline points="12 6 12 12 16 14" />
                            </svg>
                            Loaded at {loadedAt}
                        </span>
                    </div>
                </div>

                {/* ===== Bento Grid Layout ===== */}
                <div className="ph-bento-grid">
                    {/* Bento Cell 1: Large Combo Chart (Spans 2 columns) */}
                    <div className="ph-bento-card ph-chart-card">
                        {/* Signature Corner Crop Marks */}
                        <div className="ph-crop-mark ph-crop-tl" aria-hidden="true" />
                        <div className="ph-crop-mark ph-crop-tr" aria-hidden="true" />
                        <div className="ph-crop-mark ph-crop-bl" aria-hidden="true" />
                        <div className="ph-crop-mark ph-crop-br" aria-hidden="true" />

                        {/* Chart Card Header */}
                        <div className="ph-card-header">
                            <div>
                                <div className="ph-card-title-wrap">
                                    <h2 className="ph-card-title">Investment & Returns</h2>
                                    <span className="ph-registration-glyph" title="CMYK Registered Metric">
                                        ⊕
                                    </span>
                                </div>
                                <p className="ph-card-subtitle">Recorded purchases vs. net collections</p>
                            </div>

                            <div className="ph-chart-controls">
                                {/* Legend */}
                                <div className="ph-chart-legend">
                                    <div className="ph-legend-item">
                                        <span className="ph-legend-dot volume" />
                                        <span className="ph-legend-label">Print Volume</span>
                                    </div>
                                    <div className="ph-legend-item">
                                        <span className="ph-legend-dot invested" />
                                        <span className="ph-legend-label">Invested</span>
                                    </div>
                                    <div className="ph-legend-item">
                                        <span className="ph-legend-dot revenue" />
                                        <span className="ph-legend-label">Collections</span>
                                    </div>
                                </div>

                                {/* Timeframe Dropdown */}
                                <div className="ph-timeframe-dropdown-wrap" ref={timeframeRef}>
                                    <button
                                        className="ph-timeframe-btn"
                                        onClick={() => setTimeframeDropdownOpen((prev) => !prev)}
                                        aria-expanded={timeframeDropdownOpen}
                                    >
                                        <span>{currentDataset.label}</span>
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                            <polyline points="6 9 12 15 18 9" />
                                        </svg>
                                    </button>

                                    {timeframeDropdownOpen && (
                                        <div className="ph-timeframe-menu">
                                            {TIMEFRAME_OPTIONS.map((opt) => (
                                                <button
                                                    key={opt.key}
                                                    className={`ph-timeframe-item ${selectedTimeframe === opt.key ? 'active' : ''}`}
                                                    onClick={() => {
                                                        setSelectedTimeframe(opt.key);
                                                        setTimeframeDropdownOpen(false);
                                                        setHoveredPointIndex(null);
                                                    }}
                                                >
                                                    {opt.label}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Chart Canvas Area */}
                        <div className="ph-chart-canvas-wrap">
                            <svg
                                ref={svgRef}
                                className="ph-chart-svg"
                                viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                                preserveAspectRatio="none"
                                onMouseMove={handleMouseMove}
                                onMouseLeave={handleMouseLeave}
                            >
                                <defs>
                                    {/* Revenue Glow Gradient Fill */}
                                    <linearGradient id="phRevenueAreaGrad" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="0%" stopColor="#4ade80" stopOpacity="0.22" />
                                        <stop offset="60%" stopColor="#4ade80" stopOpacity="0.04" />
                                        <stop offset="100%" stopColor="#4ade80" stopOpacity="0" />
                                    </linearGradient>

                                    {/* Volume Bar Pattern Gradient */}
                                    <linearGradient id="phBarGrad" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="0%" stopColor="#ffffff" stopOpacity="0.14" />
                                        <stop offset="100%" stopColor="#ffffff" stopOpacity="0.03" />
                                    </linearGradient>
                                </defs>

                                {/* Background Vertical Dotted Registration Gridlines */}
                                {computedPoints.map((pt, idx) => (
                                    <line
                                        key={`grid-${idx}`}
                                        x1={pt.x}
                                        y1={padding.top}
                                        x2={pt.x}
                                        y2={padding.top + chartAreaHeight}
                                        className="ph-chart-gridline"
                                    />
                                ))}

                                {/* Volume Bars (Base Layer) */}
                                {computedPoints.map((pt, idx) => {
                                    const barW = Math.max(14, chartAreaWidth / (computedPoints.length * 3.2));
                                    const isHovered = hoveredPointIndex === idx;
                                    return (
                                        <rect
                                            key={`bar-${idx}`}
                                            x={pt.x - barW / 2}
                                            y={pt.yBar}
                                            width={barW}
                                            height={pt.barHeight}
                                            rx={4}
                                            fill="url(#phBarGrad)"
                                            className={`ph-volume-bar ${isHovered ? 'hovered' : ''}`}
                                        />
                                    );
                                })}

                                {/* Revenue Soft Area Fill */}
                                <path d={revenueAreaPath} fill="url(#phRevenueAreaGrad)" />

                                {/* Invested Line (Press Cyan - Dashed) */}
                                <path d={investedLinePath} fill="none" className="ph-line-invested" />

                                {/* Revenue Line (Press Green/Gold - Solid with Glow) */}
                                <path d={revenueLinePath} fill="none" className="ph-line-revenue" />

                                {/* Active Hover Guide Line and Markers */}
                                {activePoint && (
                                    <g className="ph-hover-cursor-group">
                                        {/* Vertical cursor guide */}
                                        <line
                                            x1={activePoint.x}
                                            y1={padding.top}
                                            x2={activePoint.x}
                                            y2={padding.top + chartAreaHeight}
                                            className="ph-cursor-guideline"
                                        />

                                        {/* Invested Dot Marker */}
                                        <circle
                                            cx={activePoint.x}
                                            cy={activePoint.yInvested}
                                            r={5}
                                            className="ph-dot-invested"
                                        />

                                        {/* Revenue Dot Marker */}
                                        <circle
                                            cx={activePoint.x}
                                            cy={activePoint.yRevenue}
                                            r={6}
                                            className="ph-dot-revenue"
                                        />
                                    </g>
                                )}
                            </svg>

                            {/* X-Axis Date Labels (Mono utility type) */}
                            <div className="ph-chart-xaxis">
                                {computedPoints.map((pt, idx) => (
                                    <span
                                        key={`label-${idx}`}
                                        className={`ph-xaxis-tick ${hoveredPointIndex === idx ? 'active' : ''}`}
                                        style={{ left: `${(pt.x / svgWidth) * 100}%` }}
                                    >
                                        {pt.date}
                                    </span>
                                ))}
                            </div>

                            {/* Interactive Hover Tooltip */}
                            {activePoint && (
                                <div
                                    className="ph-chart-tooltip"
                                    style={{
                                        left: `clamp(min(110px, 50%), ${Math.min(84, Math.max(16, (activePoint.x / svgWidth) * 100))}%, max(50%, 100% - 110px))`,
                                    }}
                                >
                                    <div className="ph-tooltip-header">
                                        <span className="ph-tooltip-date">{activePoint.date}</span>
                                        <span className="ph-tooltip-volume">{activePoint.volume} jobs</span>
                                    </div>
                                    <div className="ph-tooltip-body">
                                        <div className="ph-tooltip-row">
                                            <span className="ph-tooltip-bullet revenue" />
                                            <span className="ph-tooltip-label">Collections:</span>
                                            <span className="ph-tooltip-val revenue">
                                                ₹{activePoint.revenue.toLocaleString('en-IN')}
                                            </span>
                                        </div>
                                        <div className="ph-tooltip-row">
                                            <span className="ph-tooltip-bullet invested" />
                                            <span className="ph-tooltip-label">Invested:</span>
                                            <span className="ph-tooltip-val invested">
                                                ₹{activePoint.invested.toLocaleString('en-IN')}
                                            </span>
                                        </div>
                                        <div className="ph-tooltip-divider" />
                                        <div className="ph-tooltip-row net">
                                            <span className="ph-tooltip-label">Difference:</span>
                                            <span className="ph-tooltip-val net">
                                                ₹{(activePoint.revenue - activePoint.invested).toLocaleString('en-IN')}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Bento Cell 2: Total Revenue Stat Tile */}
                    <div className="ph-bento-card ph-stat-tile ph-stat-revenue">
                        <div className="ph-stat-top">
                            <span className="ph-stat-label">Net Collections</span>
                            <div className="ph-stat-icon-wrap" title="Revenue Metric">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <line x1="12" y1="1" x2="12" y2="23" />
                                    <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                                </svg>
                            </div>
                        </div>

                        <div className="ph-stat-value">{currentStats.revenue}</div>

                        <div className="ph-stat-bottom">
                            <span className={currentStats.revenuePositive?'ph-trend-badge positive':'ph-trend-badge'}>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                    <polyline points={currentStats.revenuePositive?"18 15 12 9 6 15":"18 9 12 15 6 9"} />
                                </svg>
                                {currentStats.revenueTrend}
                            </span>
                            <span className="ph-stat-context">vs prior period</span>
                        </div>

                        {/* Subtle Spot Color Swatch Detail */}
                        <div className="ph-card-swatch-detail" />
                    </div>

                    {/* Bento Cell 3: Total Orders Stat Tile */}
                    <div className="ph-bento-card ph-stat-tile ph-stat-orders">
                        <div className="ph-stat-top">
                            <span className="ph-stat-label">Production Orders</span>
                            <div className="ph-stat-icon-wrap" title="Total Production Orders">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                                    <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
                                    <line x1="12" y1="22.08" x2="12" y2="12" />
                                </svg>
                            </div>
                        </div>

                        <div className="ph-stat-value">{currentStats.orders}</div>

                        <div className="ph-stat-bottom">
                            <span className={currentStats.ordersPositive?'ph-trend-badge positive':'ph-trend-badge'}>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                    <polyline points={currentStats.ordersPositive?"18 15 12 9 6 15":"18 9 12 15 6 9"} />
                                </svg>
                                {currentStats.ordersTrend}
                            </span>
                            <span className="ph-stat-context">volume growth</span>
                        </div>
                    </div>

                    {/* Bento Cell 4: Completed Orders Stat Tile */}
                    <div className="ph-bento-card ph-stat-tile ph-stat-completed">
                        <div className="ph-stat-top">
                            <span className="ph-stat-label">Completed Orders</span>
                            <div className="ph-stat-icon-wrap" title="Delivered & Fulfilled">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                                    <polyline points="22 4 12 14.01 9 11.01" />
                                </svg>
                            </div>
                        </div>

                        <div className="ph-stat-value">{currentStats.completed}</div>

                        <div className="ph-stat-bottom">
                            <div className="ph-fulfillment-progress">
                                <div className="ph-progress-track">
                                    <div
                                        className="ph-progress-fill completed"
                                        style={{ width: `${completedRatio}%` }}
                                    />
                                </div>
                                <span className="ph-progress-text">{completedRatio}% fulfilled</span>
                            </div>
                        </div>
                    </div>

                    {/* Bento Cell 5: Remaining Orders Stat Tile */}
                    <div className="ph-bento-card ph-stat-tile ph-stat-remaining">
                        <div className="ph-stat-top">
                            <span className="ph-stat-label">Remaining in Press</span>
                            <div className="ph-stat-icon-wrap" title="In Printing / Finishing">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <circle cx="12" cy="12" r="10" />
                                    <polyline points="12 6 12 12 16 14" />
                                </svg>
                            </div>
                        </div>

                        <div className="ph-stat-value">{currentStats.remaining}</div>

                        <div className="ph-stat-bottom">
                            <div className="ph-fulfillment-progress">
                                <div className="ph-progress-track">
                                    <div
                                        className="ph-progress-fill remaining"
                                        style={{ width: `${currentStats.remaining ? 100 - completedRatio : 0}%` }}
                                    />
                                </div>
                                <span className="ph-progress-text remaining">
                                    {currentStats.remaining ? 100 - completedRatio : 0}% in queue
                                </span>
                            </div>
                        </div>
                    </div>
                </div>
            </main>
        </div>
    );
}

export default Dashboard;
