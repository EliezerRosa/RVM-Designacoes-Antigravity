import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { ConversationOrchestrator, VoiceAgentStage } from '../application/conversationOrchestrator';

void React;

interface SpeechRecognitionEventLike {
    results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionLike {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    start(): void;
    stop(): void;
    abort(): void;
    onresult: ((event: SpeechRecognitionEventLike) => void) | null;
    onend: (() => void) | null;
    onerror: ((event: { error: string }) => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getRecognitionCtor(): SpeechRecognitionCtor | null {
    const browser = window as Window & { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor };
    return browser.SpeechRecognition || browser.webkitSpeechRecognition || null;
}

const STATUS: Record<VoiceAgentStage, string> = {
    idle: 'Pronto para ouvir',
    listening: 'Ouvindo',
    thinking: 'Entendendo',
    awaiting_confirmation: 'Aguardando sua confirmação',
    executing: 'Executando',
    speaking: 'Respondendo',
};

/** A captura só começa após gesto explícito do usuário, protegendo o microfone e confirmações faladas. */
export function VoiceChatShell({ orchestrator }: { orchestrator: ConversationOrchestrator }) {
    const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
    const speakingRef = useRef(false);
    const mountedRef = useRef(true);
    const recognitionBlockedRef = useRef(false);
    const processingRef = useRef(false);
    const [isActive, setIsActive] = useState(false);
    const [stage, setStage] = useState<VoiceAgentStage>('idle');
    const [transcript, setTranscript] = useState('Toque em “Iniciar conversa por voz” para usar o microfone.');
    const [reply, setReply] = useState('');

    const speak = useCallback((text: string, onDone: () => void) => {
        if (!window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') return onDone();
        speakingRef.current = true;
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'pt-BR';
        utterance.rate = 1.05;
        utterance.onend = () => { speakingRef.current = false; onDone(); };
        utterance.onerror = () => { speakingRef.current = false; onDone(); };
        window.speechSynthesis.speak(utterance);
    }, []);

    const listen = useCallback(() => {
        if (!isActive || !mountedRef.current || speakingRef.current || processingRef.current || recognitionBlockedRef.current || !recognitionRef.current) return;
        try {
            setStage('listening');
            recognitionRef.current.start();
        } catch {
            recognitionBlockedRef.current = true;
            setStage('idle');
            setTranscript('Não foi possível iniciar o microfone. Toque em iniciar para tentar novamente.');
        }
    }, [isActive]);

    useEffect(() => {
        if (!isActive) return;
        // O efeito é reexecutado quando o contexto do painel muda. Reativa a
        // instância nova após o cleanup anterior para não silenciar a conversa.
        mountedRef.current = true;
        recognitionBlockedRef.current = false;
        processingRef.current = false;
        const Recognition = getRecognitionCtor();
        if (!Recognition) {
            setStage('idle');
            setTranscript('Reconhecimento de voz não é suportado neste navegador.');
            return;
        }
        const recognition = new Recognition();
        recognition.lang = 'pt-BR';
        recognition.continuous = false;
        recognition.interimResults = false;
        recognition.onresult = async event => {
            if (processingRef.current) return;
            const last = event.results[event.results.length - 1];
            const text = last?.[0]?.transcript?.trim() || '';
            if (!text) return;
            processingRef.current = true;
            setTranscript(text);
            setStage('thinking');
            try {
                const turn = await orchestrator.receive(text);
                if (!mountedRef.current) return;
                setStage(turn.stage);
                setReply(turn.spokenText);
                speak(turn.spokenText, () => {
                    processingRef.current = false;
                    listen();
                });
            } catch {
                if (!mountedRef.current) return;
                const message = 'Não consegui processar esse pedido. Pode tentar novamente?';
                setStage('idle');
                setReply(message);
                speak(message, () => {
                    processingRef.current = false;
                    listen();
                });
            }
        };
        recognition.onerror = event => {
            if (event.error !== 'aborted' && event.error !== 'no-speech') {
                recognitionBlockedRef.current = true;
                processingRef.current = false;
                setStage('idle');
                setIsActive(false);
                setTranscript(`Voz indisponível: ${event.error}. Toque em iniciar para tentar novamente.`);
            }
        };
        recognition.onend = () => {
            if (!speakingRef.current && !processingRef.current && !recognitionBlockedRef.current) listen();
        };
        recognitionRef.current = recognition;
        listen();
        return () => {
            mountedRef.current = false;
            processingRef.current = false;
            recognition.abort();
            if (recognitionRef.current === recognition) recognitionRef.current = null;
            window.speechSynthesis?.cancel();
        };
    }, [isActive, listen, orchestrator, speak]);

    const toggleConversation = () => {
        if (isActive) {
            recognitionBlockedRef.current = true;
            processingRef.current = false;
            speakingRef.current = false;
            recognitionRef.current?.abort();
            window.speechSynthesis?.cancel();
            setIsActive(false);
            setStage('idle');
            setTranscript('Conversa por voz encerrada.');
            return;
        }
        recognitionBlockedRef.current = false;
        setReply('');
        setTranscript('Preparando o microfone…');
        setIsActive(true);
    };

    return (
        <section aria-live="polite" style={{ minHeight: 360, padding: 24, display: 'grid', alignContent: 'center', gap: 20, color: '#e2e8f0', background: '#0f172a' }}>
            <div style={{ textAlign: 'center', fontSize: 16, color: stage === 'listening' ? '#34d399' : '#93c5fd' }}>● {STATUS[stage]}</div>
            <button
                type="button"
                onClick={toggleConversation}
                style={{ justifySelf: 'center', border: '1px solid #2dd4bf', borderRadius: 8, padding: '10px 16px', color: '#ccfbf1', background: isActive ? '#115e59' : '#134e4a', cursor: 'pointer', fontWeight: 700 }}
            >
                {isActive ? 'Encerrar conversa por voz' : 'Iniciar conversa por voz'}
            </button>
            <p style={{ margin: 0, textAlign: 'center', fontSize: 20, lineHeight: 1.5 }}>{transcript}</p>
            {reply && <p style={{ margin: 0, textAlign: 'center', color: '#cbd5e1', lineHeight: 1.5 }}>{reply}</p>}
            <small style={{ textAlign: 'center', color: '#94a3b8' }}>O modelo é local; o reconhecimento e a síntese de voz dependem do navegador.</small>
        </section>
    );
}
