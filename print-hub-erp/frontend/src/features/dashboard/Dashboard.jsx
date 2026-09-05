import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import './Dashboard.css';

/* ---- Mock Historical Datasets by Timeframe ---- */
const TIMEFRAME_DATA = {
    '7d': {
        label: 'Last 7 days',
        points: [
            { date: 'Feb 19', invested: 14200, revenue: 26800, volume: 38 },
            { date: 'Feb 20', invested: 18500, revenue: 34200, volume: 52 },
            { date: 'Feb 21', invested: 12100, revenue: 29400, volume: 44 },
            { date: 'Feb 22', invested: 22400, revenue: 41800, volume: 68 },
            { date: 'Feb 23', invested: 19800, revenue: 38900, volume: 58 },
            { date: 'Feb 24', invested: 28600, revenue: 56300, volume: 84 },
            { date: 'Feb 25', invested: 24100, revenue: 51200, volume: 76 },
        ],
        stats: {
            revenue: '₹2,78,600',
            revenueTrend: '+21.8%',
            revenuePositive: true,
            orders: '420',
            ordersTrend: '+16.4%',
            ordersPositive: true,
            completed: 358,
            remaining: 62,
            rate: '85.2%',
        },
    },
    '30d': {
        label: 'Last 30 days',
        points: [
            { date: 'Jan 28', invested: 22000, revenue: 41000, volume: 54 },
            { date: 'Feb 01', invested: 28000, revenue: 53500, volume: 72 },
            { date: 'Feb 05', invested: 24500, revenue: 48000, volume: 65 },
            { date: 'Feb 09', invested: 36000, revenue: 71200, volume: 98 },
            { date: 'Feb 13', invested: 31000, revenue: 64800, volume: 86 },
            { date: 'Feb 17', invested: 44000, revenue: 89600, volume: 120 },
            { date: 'Feb 21', invested: 39500, revenue: 82000, volume: 110 },
            { date: 'Feb 25', invested: 52000, revenue: 104500, volume: 142 },
        ],
        stats: {
            revenue: '₹5,54,600',
            revenueTrend: '+18.4%',
            revenuePositive: true,
            orders: '1,420',
            ordersTrend: '+12.5%',
            ordersPositive: true,
            completed: 1190,
            remaining: 230,
            rate: '83.8%',
        },
    },
    '60d': {
        label: 'Last 60 days',
        points: [
            { date: 'Dec 28', invested: 45000, revenue: 82000, volume: 112 },
            { date: 'Jan 07', invested: 58000, revenue: 112000, volume: 148 },
            { date: 'Jan 17', invested: 51000, revenue: 98000, volume: 130 },
            { date: 'Jan 27', invested: 69000, revenue: 138000, volume: 182 },
            { date: 'Feb 06', invested: 62000, revenue: 124000, volume: 165 },
            { date: 'Feb 16', invested: 81000, revenue: 168000, volume: 215 },
            { date: 'Feb 25', invested: 92000, revenue: 189500, volume: 248 },
        ],
        stats: {
            revenue: '₹9,11,500',
            revenueTrend: '+14.2%',
            revenuePositive: true,
            orders: '2,890',
            ordersTrend: '+9.8%',
            ordersPositive: true,
            completed: 2420,
            remaining: 470,
            rate: '83.7%',
        },
    },
    '90d': {
        label: 'Last 90 days',
        points: [
            { date: 'Nov 28', invested: 72000, revenue: 134000, volume: 180 },
            { date: 'Dec 13', invested: 89000, revenue: 172000, volume: 226 },
            { date: 'Dec 28', invested: 81000, revenue: 158000, volume: 208 },
            { date: 'Jan 13', invested: 104000, revenue: 212000, volume: 284 },
            { date: 'Jan 28', invested: 98000, revenue: 198000, volume: 260 },
            { date: 'Feb 12', invested: 128000, revenue: 264000, volume: 340 },
            { date: 'Feb 25', invested: 145000, revenue: 302000, volume: 390 },
        ],
        stats: {
            revenue: '₹14,40,000',
            revenueTrend: '+24.6%',
            revenuePositive: true,
            orders: '4,650',
            ordersTrend: '+18.1%',
            ordersPositive: true,
            completed: 3980,
            remaining: 670,
            rate: '85.6%',
        },
    },
};

const TIMEFRAME_OPTIONS = [
    { key: '7d', label: 'Last 7 days' },
    { key: '30d', label: 'Last 30 days' },
    { key: '60d', label: 'Last 60 days' },
    { key: '90d', label: 'Last 90 days' },
];

function Dashboard() {
    const navigate = useNavigate();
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
        return TIMEFRAME_DATA[selectedTimeframe] || TIMEFRAME_DATA['30d'];
    }, [selectedTimeframe]);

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
        return highestVal * 1.15; // 15% top headroom
    }, [chartPoints]);

    const maxVolume = useMemo(() => {
        return Math.max(...chartPoints.map((p) => p.volume)) * 1.35;
    }, [chartPoints]);

    // Computed coordinates for each point
    const computedPoints = useMemo(() => {
        const count = chartPoints.length;
        return chartPoints.map((pt, idx) => {
            const x = padding.left + (idx / (count - 1)) * chartAreaWidth;
            const yRevenue = padding.top + (1 - pt.revenue / maxVal) * chartAreaHeight;
            const yInvested = padding.top + (1 - pt.invested / maxVal) * chartAreaHeight;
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
    }, [chartPoints, maxVal, maxVolume, chartAreaWidth, chartAreaHeight, padding]);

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
        (currentStats.completed / (currentStats.completed + currentStats.remaining)) * 100
    );

    return (
        <div className="ph-dashboard-root">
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
                            <span className="ph-brand-name">SABARI</span>
                            <span className="ph-brand-sub">CONTROL ROOM • ERP</span>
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
                                <div className="ph-dropdown-header">
                                    <span className="ph-user-name">Press Operator</span>
                                    <span className="ph-user-role">Administrator</span>
                                </div>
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
                                        showToast('Services module selected');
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
                                        showToast('Settings option selected');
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
                            Updated 2 mins ago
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
                                <p className="ph-card-subtitle">Invested capital vs. revenue generated</p>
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
                                        <span className="ph-legend-label">Revenue</span>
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
                                        left: `${Math.min(84, Math.max(16, (activePoint.x / svgWidth) * 100))}%`,
                                    }}
                                >
                                    <div className="ph-tooltip-header">
                                        <span className="ph-tooltip-date">{activePoint.date}</span>
                                        <span className="ph-tooltip-volume">{activePoint.volume} jobs</span>
                                    </div>
                                    <div className="ph-tooltip-body">
                                        <div className="ph-tooltip-row">
                                            <span className="ph-tooltip-bullet revenue" />
                                            <span className="ph-tooltip-label">Revenue:</span>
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
                                            <span className="ph-tooltip-label">Net Return:</span>
                                            <span className="ph-tooltip-val net">
                                                +₹{(activePoint.revenue - activePoint.invested).toLocaleString('en-IN')} (
                                                {Math.round(((activePoint.revenue - activePoint.invested) / activePoint.invested) * 100)}% ROI)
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
                            <span className="ph-stat-label">Total Revenue</span>
                            <div className="ph-stat-icon-wrap" title="Revenue Metric">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <line x1="12" y1="1" x2="12" y2="23" />
                                    <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                                </svg>
                            </div>
                        </div>

                        <div className="ph-stat-value">{currentStats.revenue}</div>

                        <div className="ph-stat-bottom">
                            <span className="ph-trend-badge positive">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                    <polyline points="18 15 12 9 6 15" />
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
                            <span className="ph-trend-badge positive">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                    <polyline points="18 15 12 9 6 15" />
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
                                        style={{ width: `${100 - completedRatio}%` }}
                                    />
                                </div>
                                <span className="ph-progress-text remaining">
                                    {100 - completedRatio}% in queue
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
