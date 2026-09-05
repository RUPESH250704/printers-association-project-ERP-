import React from 'react';

export default class ErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, error: null };
    }

    static getDerivedStateFromError(error) {
        return { hasError: true, error };
    }

    componentDidCatch(error, errorInfo) {
        console.error('Application ErrorBoundary caught:', error, errorInfo);
    }

    render() {
        if (this.state.hasError) {
            return (
                <div style={{
                    minHeight: '100vh',
                    backgroundColor: '#151617',
                    color: '#f2eee7',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: "'Outfit', sans-serif",
                    padding: '24px',
                    textAlign: 'center'
                }}>
                    <h2 style={{
                        fontSize: '28px',
                        fontWeight: 800,
                        background: 'linear-gradient(135deg, #faf2e6 0%, #e5c39c 50%, #ba8b56 100%)',
                        WebkitBackgroundClip: 'text',
                        WebkitTextFillColor: 'transparent',
                        marginBottom: '12px'
                    }}>
                        Sabari ERP
                    </h2>
                    <p style={{ color: '#aaa9a4', maxWidth: '500px', lineHeight: 1.6, marginBottom: '24px' }}>
                        A temporary display error occurred. You can return to the main dashboard or wedding cards catalog.
                    </p>
                    <div style={{ display: 'flex', gap: '14px' }}>
                        <button
                            onClick={() => window.location.href = '/dashboard'}
                            style={{
                                padding: '10px 22px',
                                borderRadius: '10px',
                                border: '1px solid rgba(212, 165, 116, 0.4)',
                                background: 'linear-gradient(135deg, #d4a574 0%, #ba8b56 100%)',
                                color: '#1a110a',
                                fontWeight: 600,
                                cursor: 'pointer'
                            }}
                        >
                            Return to Dashboard
                        </button>
                        <button
                            onClick={() => window.location.href = '/wedding-cards'}
                            style={{
                                padding: '10px 22px',
                                borderRadius: '10px',
                                border: '1px solid rgba(242, 238, 231, 0.15)',
                                background: 'rgba(255, 255, 255, 0.06)',
                                color: '#f2eee7',
                                fontWeight: 500,
                                cursor: 'pointer'
                            }}
                        >
                            Wedding Cards
                        </button>
                    </div>
                </div>
            );
        }
        return this.props.children;
    }
}

