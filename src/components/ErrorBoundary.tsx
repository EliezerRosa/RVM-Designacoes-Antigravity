import React from 'react';
import { captureUiException } from '../observability';

export class ErrorBoundary extends React.Component<{ children: React.ReactNode; surface?: string }, { hasError: boolean; error: Error | null }> {
    constructor(props: { children: React.ReactNode; surface?: string }) {
        super(props);
        this.state = { hasError: false, error: null };
    }

    static getDerivedStateFromError(error: Error) {
        return { hasError: true, error };
    }

    componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
        console.error("ErrorBoundary caught an error", error, errorInfo);
        captureUiException(error, {
            surface: this.props.surface || 'unknown',
            componentStack: errorInfo?.componentStack?.slice(0, 1000),
        });
    }

    render() {
        if (this.state.hasError) {
            return (
                <div style={{ padding: 20, color: 'white', background: '#333' }}>
                    <h1>Oops! Something went wrong.</h1>
                    <pre style={{ color: '#ff6b6b' }}>{this.state.error?.toString()}</pre>
                </div>
            );
        }

        return this.props.children;
    }
}
