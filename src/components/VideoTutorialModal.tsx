import React from 'react';

interface Props { onClose: () => void; onOpenGuide: () => void }

/** The former recording contained real participant data. Keep the guided tutorial available. */
export function VideoTutorialModal({ onClose, onOpenGuide }: Props) {
    React.useEffect(() => {
        const listener = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
        window.addEventListener('keydown', listener);
        return () => window.removeEventListener('keydown', listener);
    }, [onClose]);
    return (
        <div role="dialog" aria-modal="true" aria-labelledby="tutorial-privacy-title" onClick={onClose}
            style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.75)', display:'grid', placeItems:'center', zIndex:9500, padding:20 }}>
            <section onClick={event => event.stopPropagation()} style={{ maxWidth:520, width:'100%', background:'#0F172A', color:'white', padding:24, borderRadius:14 }}>
                <h2 id="tutorial-privacy-title">Tutorial guiado</h2>
                <p>O vídeo está temporariamente indisponível para proteção de dados. O tutorial interativo continua disponível para o seu papel.</p>
                <button autoFocus onClick={onOpenGuide} style={{ background:'#2563eb',color:'white',padding:'10px 16px',borderRadius:8,border:0,marginRight:12 }}>Abrir tutorial guiado</button>
                <button onClick={onClose}>Fechar</button>
            </section>
        </div>
    );
}
