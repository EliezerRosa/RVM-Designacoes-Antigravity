import React, { useState, useEffect, useRef } from 'react';
import { VoiceToggle } from './VoiceToggle';
import { voicePort } from '../ports/voicePort';

interface ComposerProps {
  onSendMessage: (text: string) => void;
  isProcessing?: boolean;
  voiceActive?: boolean;
  onPreferTextMode?: () => void;
  onVoiceModeChange?: (voiceEnabled: boolean) => void;
  onUserTypingActivity?: () => void;
  onListeningStateChange?: (isListening: boolean) => void;
}

export const Composer: React.FC<ComposerProps> = ({
  onSendMessage,
  isProcessing = false,
  voiceActive = true,
  onPreferTextMode,
  onVoiceModeChange,
  onUserTypingActivity,
  onListeningStateChange,
}) => {
  const isVoiceSupported = voicePort.isRecognitionSupported();
  const [text, setText] = useState('');
  const [isVoiceMode, setIsVoiceMode] = useState(voiceActive);
  const [prevVoiceActive, setPrevVoiceActive] = useState(voiceActive);
  const [isListening, setIsListening] = useState(false);
  const [voiceUnsupportedHint, setVoiceUnsupportedHint] = useState(false);
  const stopListeningRef = useRef<(() => void) | null>(null);

  const updateListening = (next: boolean) => {
    setIsListening(next);
    onListeningStateChange?.(next);
  };

  if (voiceActive !== prevVoiceActive) {
    setPrevVoiceActive(voiceActive);
    setIsVoiceMode(voiceActive);
    if (!voiceActive && isListening) {
      updateListening(false);
    }
  }

  useEffect(() => {
    if (!voiceActive && stopListeningRef.current) {
      stopListeningRef.current();
      stopListeningRef.current = null;
    }
  }, [voiceActive]);

  // Alterna entre modo voz (prioritário) e modo texto
  const handleToggleMode = () => {
    if (isListening) {
      if (stopListeningRef.current) {
        stopListeningRef.current();
        stopListeningRef.current = null;
      }
      updateListening(false);
      setIsVoiceMode(false);
      onVoiceModeChange?.(false);
      return;
    }

    const nextMode = !isVoiceMode;
    setIsVoiceMode(nextMode);
    onVoiceModeChange?.(nextMode);

    if (nextMode) {
      if (!isVoiceSupported) {
        setVoiceUnsupportedHint(true);
        return;
      }
      setVoiceUnsupportedHint(false);
      startVoiceListening();
    } else {
      setVoiceUnsupportedHint(false);
    }
  };

  // Ao tocar na caixa de texto, prioriza modo texto imediatamente
  const handleTextInputTouch = () => {
    if (stopListeningRef.current) {
      stopListeningRef.current();
      stopListeningRef.current = null;
    }
    if (isListening) {
      updateListening(false);
    }
    if (isVoiceMode) {
      setIsVoiceMode(false);
    }
    onPreferTextMode?.();
  };

  const startVoiceListening = () => {
    updateListening(true);
    const stopFn = voicePort.startListening(
      (transcript, isFinal) => {
        setText(transcript);
        if (isFinal && transcript.trim()) {
          updateListening(false);
          onSendMessage(transcript.trim());
          setText('');
        }
      },
      (error) => {
        console.warn('[Composer] Erro de voz:', error);
        updateListening(false);
      }
    );
    stopListeningRef.current = stopFn;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || isProcessing) return;

    if (isListening && stopListeningRef.current) {
      stopListeningRef.current();
      stopListeningRef.current = null;
      updateListening(false);
    }

    onSendMessage(text.trim());
    setText('');
  };

  useEffect(() => {
    return () => {
      if (stopListeningRef.current) stopListeningRef.current();
    };
  }, []);

  return (
    <form className="cv-composer" onSubmit={handleSubmit}>
      <VoiceToggle
        isVoiceMode={isVoiceMode}
        isListening={isListening}
        isSupported={isVoiceSupported}
        onToggleMode={handleToggleMode}
      />

      <div className="cv-input-wrapper">
        <input
          id="conversa-composer-input"
          name="conversaMessage"
          type="text"
          className="cv-input"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (voiceUnsupportedHint) setVoiceUnsupportedHint(false);
            onUserTypingActivity?.();
          }}
          onKeyDown={() => onUserTypingActivity?.()}
          onClick={handleTextInputTouch}
          onFocus={handleTextInputTouch}
          placeholder={
            voiceUnsupportedHint
              ? 'Ditado por microfone indisponível neste navegador — escreva sua pergunta...'
              : isListening
              ? 'Ouvindo... Escreva ou fale sua pergunta'
              : isVoiceMode
              ? isVoiceSupported
                ? 'Escreva ou fale sua pergunta (voz ativa)...'
                : 'Escreva ou fale sua pergunta (microfone indisponível neste navegador)...'
              : 'Escreva sua pergunta...'
          }
          disabled={isProcessing}
        />
      </div>

      <button
        type="submit"
        className="cv-send-btn"
        disabled={!text.trim() || isProcessing}
        title="Enviar mensagem"
        aria-label="Enviar"
      >
        ➤
      </button>
    </form>
  );
};

