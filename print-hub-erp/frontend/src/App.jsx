import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute from './features/auth/ProtectedRoute';
import StaffScreen from './features/auth/StaffScreen';
import ErrorBoundary from './components/ErrorBoundary';

const Login = lazy(() => import('./features/auth/Login'));
const WeddingCards = lazy(() => import('./features/wedding-cards/WeddingCards'));
const CustomerDisplay = lazy(() => import('./features/wedding-cards/CustomerDisplay'));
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
                        <Route path="/wedding-cards/display" element={<CustomerDisplay />} />
                        <Route path="/wedding-cards/unlock" element={<CustomerDisplay unlocking />} />
                        <Route element={<ProtectedRoute />}>
                            <Route path="/wedding-cards" element={<StaffScreen key="cards" name="wedding-cards" component={WeddingCards} />} />
                            <Route path="/dashboard" element={<StaffScreen key="dashboard" name="dashboard" component={Dashboard} />} />
                            <Route path="/services" element={<StaffScreen key="services" name="services" component={Services} />} />
                            <Route path="/orders" element={<StaffScreen name="orders" component={Orders} />} />
                            <Route path="/settings" element={<Settings />} />
                        </Route>
                        <Route path="*" element={<Navigate to="/login" replace />} />
                    </Routes>
                </Suspense>
            </Router>
        </ErrorBoundary>
    );
}

export default App;
