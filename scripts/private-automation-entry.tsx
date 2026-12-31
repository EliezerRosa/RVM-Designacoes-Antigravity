import React from 'react';
import { createRoot } from 'react-dom/client';
import { AutomationWorker } from '../src/components/AutomationWorker';
import * as pdfjsLib from 'pdfjs-dist';
import { resolveAppUrl } from '../src/utils/appUrl';
pdfjsLib.GlobalWorkerOptions.workerSrc = resolveAppUrl('pdf.worker.min.mjs');

declare global { interface Window { __RVM_AUTOMATION_PRIVATE__?: { adminAlertPhone?: string } } }
const container = document.getElementById('root');
if (!container) throw new Error('Missing private root');
if (!window.__RVM_AUTOMATION_PRIVATE__) {
  createRoot(container).render(<div>Executor autorizado indisponível.</div>);
} else {
  createRoot(container).render(<AutomationWorker adminAlertPhone={window.__RVM_AUTOMATION_PRIVATE__.adminAlertPhone}/>);
}
