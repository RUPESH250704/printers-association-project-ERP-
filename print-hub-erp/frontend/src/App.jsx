import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';

const Login = lazy(() => import('./features/auth/Login'));
const WeddingCards = lazy(() => import('./features/wedding-cards/WeddingCards'));
const Dashboard = lazy(() => import('./features/dashboard/Dashboard'));

function App() {
    return (
        <Router>
            <Suspense fallback={<div style={{ padding: 20 }}>Loading…</div>}>
                <Routes>
                    <Route path="/" element={<Login />} />
                    <Route path="/login" element={<Login />} />
                    <Route path="/wedding-cards" element={<WeddingCards />} />
                    <Route path="/dashboard" element={<Dashboard />} />
                </Routes>
            </Suspense>
        </Router>
    );
}

export default App;
