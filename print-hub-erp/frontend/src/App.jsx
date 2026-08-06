import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';

function App() {
    return (
        <Router>
            <div className="app-container">
                <header className="app-header">
                    <h1>Print Hub ERP</h1>
                </header>
                <main>
                    <Routes>
                        <Route path="/" element={
                            <div style={{ padding: '2rem', textAlign: 'center' }}>
                                <h2>Welcome to Print Hub ERP</h2>
                                <p>Boilerplate React Application mounted successfully.</p>
                            </div>
                        } />
                    </Routes>
                </main>
            </div>
        </Router>
    );
}

export default App;
