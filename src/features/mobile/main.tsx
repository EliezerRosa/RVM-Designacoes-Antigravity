import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './ui/mobile.css';
import { ErrorBoundary } from '../../components/ErrorBoundary';
import { AuthProvider } from '../../context/AuthContext';
import { ConversaAuthGate } from '../conversa/ui/ConversaAuthGate';
import { MobileApp } from './ui/MobileApp';
import { initBrowserObservability } from '../../observability';

initBrowserObservability('ui3-mobile');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary surface="ui3-mobile">
      <AuthProvider>
        <ConversaAuthGate>
          <MobileApp />
        </ConversaAuthGate>
      </AuthProvider>
    </ErrorBoundary>
  </StrictMode>
);
