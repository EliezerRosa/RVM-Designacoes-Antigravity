import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react';
import { installDom } from '../../../test/componentTestUtils';
import { VoiceChatShell } from '../ui/VoiceChatShell';
import type { ConversationOrchestrator } from '../application/conversationOrchestrator';

void React;

class FakeRecognition {
    static instances: FakeRecognition[] = [];

    lang = '';
    continuous = false;
    interimResults = false;
    starts = 0;
    onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null = null;
    onend: (() => void) | null = null;
    onerror: ((event: { error: string }) => void) | null = null;

    constructor() {
        FakeRecognition.instances.push(this);
    }

    start() {
        this.starts++;
    }

    stop() {}

    abort() {
        this.onend?.();
    }

    emitResult(transcript: string) {
        this.onresult?.({ results: [[{ transcript }]] });
    }

    end() {
        this.onend?.();
    }
}

function orchestrator(receive: () => Promise<{ stage: 'speaking'; spokenText: string }>) {
    return { receive } as unknown as ConversationOrchestrator;
}

test('VoiceChatShell só abre o microfone após gesto explícito e o rearma em novo orquestrador', () => {
    const dom = installDom();
    try {
        FakeRecognition.instances = [];
        Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: FakeRecognition });
        const first = orchestrator(async () => ({ stage: 'speaking', spokenText: 'Certo.' }));
        const view = render(<VoiceChatShell orchestrator={first} />);

        assert.equal(FakeRecognition.instances.length, 0);
        fireEvent.click(view.getByRole('button', { name: /iniciar conversa por voz/i }));
        assert.equal(FakeRecognition.instances.length, 1);
        assert.equal(FakeRecognition.instances[0].starts, 1);

        const second = orchestrator(async () => ({ stage: 'speaking', spokenText: 'Atualizado.' }));
        view.rerender(<VoiceChatShell orchestrator={second} />);
        assert.equal(FakeRecognition.instances.length, 2);
        assert.equal(FakeRecognition.instances[1].starts, 1);
    } finally {
        dom.cleanup();
    }
});

test('VoiceChatShell não reinicia reconhecimento enquanto uma resposta está em processamento', async () => {
    const dom = installDom();
    try {
        FakeRecognition.instances = [];
        Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: FakeRecognition });
        let finish: ((value: { stage: 'speaking'; spokenText: string }) => void) | null = null;
        const pending = new Promise<{ stage: 'speaking'; spokenText: string }>(resolve => { finish = resolve; });
        const view = render(<VoiceChatShell orchestrator={orchestrator(() => pending)} />);
        fireEvent.click(view.getByRole('button', { name: /iniciar conversa por voz/i }));
        const recognition = FakeRecognition.instances[0];

        await act(async () => {
            recognition.emitResult('Minha pergunta');
            recognition.end();
        });
        assert.equal(recognition.starts, 1, 'não abre outro turno antes de concluir o atual');

        await act(async () => {
            finish?.({ stage: 'speaking', spokenText: 'Resposta.' });
            await Promise.resolve();
        });
        assert.equal(recognition.starts, 2, 'retoma a escuta após responder');
    } finally {
        dom.cleanup();
    }
});
