import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './ui/mobile.css';
import { ErrorBoundary } from '../../components/ErrorBoundary';
import { AuthProvider } from '../../context/AuthContext';
import { ConversaAuthGate } from '../conversa/ui/ConversaAuthGate';
import { MobileApp } from './ui/MobileApp';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <AuthProvider>
        <ConversaAuthGate>
          <MobileApp />
        </ConversaAuthGate>
      </AuthProvider>
    </ErrorBoundary>
  </StrictMode>
);
