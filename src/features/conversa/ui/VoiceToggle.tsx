import React from 'react';

interface VoiceToggleProps {
  isVoiceMode: boolean;
  isListening: boolean;
  isSupported?: boolean;
  onToggleMode: () => void;
}

export const VoiceToggle: React.FC<VoiceToggleProps> = ({
  isVoiceMode,
  isListening,
  isSupported = true,
  onToggleMode,
}) => {
  const baseTitle = isVoiceMode ? 'Alternar para Teclado' : 'Alternar para Microfone';
  const title = isSupported
    ? baseTitle
    : `${baseTitle} (ditado por microfone indisponível neste navegador)`;

  return (
    <button
      type="button"
      className={`cv-toggle-btn ${isListening ? 'cv-listening' : ''}`}
      onClick={onToggleMode}
      title={title}
      aria-label={title}
      data-voice-supported={isSupported ? 'true' : 'false'}
      style={!isSupported ? { opacity: 0.7 } : undefined}
    >
      {isListening ? '🔴' : !isSupported && isVoiceMode ? '🎙️' : isVoiceMode ? '🎙' : '⌨︎'}
    </button>
  );
};

