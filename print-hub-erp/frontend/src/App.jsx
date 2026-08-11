import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Login from './features/auth/Login';
import WeddingCards from './features/wedding-cards/WeddingCards';

function App() {
    return (
        <Router>
            <Routes>
                <Route path="/" element={<Login />} />
                <Route path="/login" element={<Login />} />
                <Route path="/wedding-cards" element={<WeddingCards />} />
            </Routes>
        </Router>
    );
}

export default App;
