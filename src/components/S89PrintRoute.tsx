import { useEffect, useState } from 'react';
import { readLocalPrintPayload } from '../services/localPrintPayload';
import { generateS89PngBase64 } from '../services/s89Generator';
import { resolveS89CardParams } from '../services/weekPublishService';
import type { Publisher } from '../types';

export function S89PrintRoute({ partId }: { partId: string | null }) {
  const [imgSrc, setImgSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const payload = readLocalPrintPayload('s89-print', partId);
        if (typeof payload.meetingDay !== 'number') throw new Error('Missing meeting day');
        const targetPart = payload.parts.find(p => p.id === partId || p.id === partId?.replace(/-(titular|ajudante)$/i, ''));
        if (!targetPart) throw new Error('Part not found');
        const weekParts = payload.parts;
        const livePublishers = payload.publishers as Publisher[];

        // 3. Resolve S89 parameters (Titular vs Ajudante) com nomes vivos por ID
        const { partForPdf, assistantName, isStudent } = resolveS89CardParams(targetPart, weekParts, livePublishers);

        // 4. Aguardar fontes carregarem para não bugar o Puppeteer Headless (Crucial)
        await document.fonts.ready;

        // 5. Generate PNG via pdf.js canvas rendering
        const base64 = await generateS89PngBase64(partForPdf, assistantName, payload.meetingDay, isStudent, livePublishers);
        
        if (base64) {
          setImgSrc(`data:image/png;base64,${base64}`);
        } else {
          setError("Failed to generate image");
        }
      } catch (err: any) {
         setError(err.message || String(err));
      }
    }
    
    load();
  }, [partId]);

  if (error) {
    return <div style={{ color: 'red', fontFamily: 'monospace', padding: '20px' }}>{error}</div>;
  }
  
  if (!imgSrc) {
    return <div id="s89-loading" style={{ fontFamily: 'monospace', padding: '20px' }}>Rendering S-89...</div>;
  }

  // O ID "s89-card-canvas" é mandatório, pois o Puppeteer usará waitForSelector nele.
  return (
    <div style={{ margin: 0, padding: 0, display: 'flex', background: 'transparent' }}>
      <img id="s89-card-canvas" src={imgSrc} style={{ display: 'block', maxWidth: '100%' }} alt="S-89" />
    </div>
  );
}
