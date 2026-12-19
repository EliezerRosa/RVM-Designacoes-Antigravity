import { useState } from 'react';
import { supabase } from '../lib/supabase';

type Decision = 'granted' | 'declined' | 'revoked';
type Consent = Decision | 'not_recorded';

export function ReinviteConsentCard({ publisherId, token }: { publisherId: string; token: string }) {
    const [state, setState] = useState<Consent | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(false);

    async function load(decision?: Decision) {
        setBusy(true);
        setError(false);
        try {
            const { data, error: rpcError } = await supabase.rpc('rvm_reinvite_consent', {
                p_publisher_id: publisherId,
                p_portal_token: token,
                p_decision: decision ?? null,
            });
            if (rpcError || !['granted', 'declined', 'revoked', 'not_recorded'].includes(data)) throw rpcError;
            setState(data as Consent);
        } catch {
            setError(true);
        } finally {
            setBusy(false);
        }
    }

    return <details onToggle={event => {
        if (event.currentTarget.open && state === null && !busy) void load();
    }}>
        <summary>Autorização para contato futuro</summary>
        <p>Você autoriza o RVM a consultar você pelo WhatsApp sobre voltar a participar ou ampliar sua participação? Isso não muda sua situação no rodízio. Você pode retirar a autorização a qualquer momento.</p>
        {busy && <p role="status">Aguarde…</p>}
        {error && <p role="alert">Não foi possível confirmar a autorização. Sua situação no rodízio não mudou.</p>}
        {state !== null && <p aria-live="polite">
            {state === 'granted' ? 'Autorização registrada.' : 'Não há autorização ativa.'}
        </p>}
        {state === null && error && <button type="button" disabled={busy} onClick={() => void load()}>Tentar novamente</button>}
        {state !== null && <>
            {state !== 'granted' && <button type="button" disabled={busy} onClick={() => void load('granted')}>Sim, autorizo</button>}
            {state === 'not_recorded' && <button type="button" disabled={busy} onClick={() => void load('declined')}>Não autorizo</button>}
            {state === 'granted' && <button type="button" disabled={busy} onClick={() => void load('revoked')}>Retirar autorização</button>}
        </>}
    </details>;
}
