import { useEffect, useState, useRef } from 'react';
import { readLocalPrintPayload } from '../services/localPrintPayload';
import { renderS140ToElement } from '../services/s140GeneratorUnified';
import { prepareS140UnifiedData } from '../services/s140GeneratorUnified';
import type { Publisher } from '../types';

export function S140UnifiedPrintRoute({ weekId }: { weekId: string | null }) {
  const [renderedBase64, setRenderedBase64] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    async function load() {
      try {
        const payload = readLocalPrintPayload('s140-print', weekId);
        const parts = payload.parts;
        const publishers = payload.publishers as Publisher[];
        if (!Array.isArray(payload.events)) throw new Error('Missing week events');

        await document.fonts.ready;

        const weekData = await prepareS140UnifiedData(parts, publishers, payload.events);
        const element = renderS140ToElement(weekData);

        // html2canvas works PERFECTLY here because we have a real browser DOM in Puppeteer!
        const html2canvas = (await import('html2canvas')).default;
        
        // Append temporarily to our container to render
        if (containerRef.current) {
          containerRef.current.appendChild(element);
        }

        // Aguarda estilos aplicarem
        await new Promise(r => setTimeout(r, 100));

        const canvas = await html2canvas(element, {
            scale: 2,
            backgroundColor: '#ffffff',
            useCORS: true,
            logging: false,
        });

        // Retorna o base64 puro (removendo data:image/png;base64,) para que o Puppeteer consuma via src="data:..."
        const base64Data = canvas.toDataURL('image/png');
        setRenderedBase64(base64Data);

        // Limpa
        if (containerRef.current && containerRef.current.contains(element)) {
            containerRef.current.removeChild(element);
        }

      } catch (err: any) {
         setError(err.message || String(err));
      }
    }
    
    load();
  }, [weekId]);

  if (error) {
    return <div style={{ color: 'red', fontFamily: 'monospace', padding: '20px' }}>{error}</div>;
  }
  
  if (!renderedBase64) {
    return (
        <div id="s140-loading" style={{ fontFamily: 'monospace', padding: '20px' }}>
            Rendering S-140...
            <div ref={containerRef} style={{ position: 'absolute', top: -10000, left: -10000 }}></div>
        </div>
    );
  }

  // O Puppeteer lê diretamente a imagem
  return (
    <div style={{ margin: 0, padding: 0, display: 'flex', background: 'transparent' }}>
      <img id="s140-unified-canvas" src={renderedBase64} style={{ display: 'block', maxWidth: '100%' }} alt="S-140" />
    </div>
  );
}
