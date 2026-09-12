import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import ErrorBoundary from './components/ErrorBoundary';

const Login = lazy(() => import('./features/auth/Login'));
const WeddingCards = lazy(() => import('./features/wedding-cards/WeddingCards'));
const Dashboard = lazy(() => import('./features/dashboard/Dashboard'));
const Services = lazy(() => import('./features/services/Services'));
const Orders = lazy(() => import('./features/orders/Orders'));
const Settings = lazy(() => import('./features/settings/Settings'));

function App() {
    return (
        <ErrorBoundary>
            <Router>
                <Suspense
                    fallback={
                        <div
                            style={{
                                minHeight: '100vh',
                                backgroundColor: '#151617',
                                color: '#f2eee7',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontFamily: "'Outfit', sans-serif",
                                fontSize: '15px',
                                letterSpacing: '1px',
                            }}
                        >
                            Loading Sabari ERP…
                        </div>
                    }
                >
                    <Routes>
                        <Route path="/" element={<Navigate to="/login" replace />} />
                        <Route path="/login" element={<Login />} />
                        <Route path="/wedding-cards" element={<WeddingCards />} />
                        <Route path="/dashboard" element={<Dashboard />} />
                        <Route path="/services" element={<Services />} />
                        <Route path="/orders" element={<Orders />} />
                        <Route path="/settings" element={<Settings />} />
                        <Route path="*" element={<Navigate to="/login" replace />} />
                    </Routes>
                </Suspense>
            </Router>
        </ErrorBoundary>
    );
}

export default App;