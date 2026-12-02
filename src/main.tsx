import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import 'driver.js/dist/driver.css'
import App from './App.tsx'
import { ErrorBoundary } from './components/ErrorBoundary'
import { AuthProvider } from './context/AuthContext'
import * as pdfjsLib from 'pdfjs-dist';
import { resolveAppUrl } from './utils/appUrl';
import { initBrowserObservability } from './observability';

initBrowserObservability('ui1-classic');

// Configuração Global do Worker PDF (Antes de qualquer renderização)
// Garante que o worker local seja usado em vez do CDN instável
try {
  const workerUrl = resolveAppUrl('pdf.worker.min.mjs');
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
  console.log('[PDF.js] Worker configured:', workerUrl);
} catch (e) {
  console.error('[PDF.js] Error configuring worker:', e);
}

// Build Timestamp for Debugging
const BUILD_TIMESTAMP = new Date().toISOString();
console.log(`[App] Build Version: ${BUILD_TIMESTAMP}`);

console.log('[App] Initializing... Build Time: ' + new Date().toISOString());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary surface="ui1-classic">
      <AuthProvider>
        <App />
      </AuthProvider>
    </ErrorBoundary>
  </StrictMode>,
)
