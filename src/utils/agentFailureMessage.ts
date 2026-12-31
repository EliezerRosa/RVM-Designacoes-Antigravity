/** Never render a raw exception, stack, URL or provider error in chat. */
export function agentFailureMessage(error: string = ''): string {
    if (/HTTP\s+401\b|Sessão autenticada necessária/i.test(error)) {
        return 'Não foi possível confirmar sua sessão no servidor. Confira o acesso e tente novamente.';
    }
    if (/HTTP\s+403\b/i.test(error)) {
        return 'O servidor recusou o acesso. Confira suas permissões antes de tentar novamente.';
    }
    if (/HTTP\s+429\b/i.test(error)) {
        return 'O serviço atingiu o limite de consultas. Aguarde alguns instantes antes de tentar novamente.';
    }
    if (/HTTP\s+504\b|timeout|FUNCTION_INVOCATION/i.test(error)) {
        return 'O servidor demorou demais para responder. Tente novamente quando a conexão estiver disponível.';
    }
    if (/failed to fetch|networkerror|network request failed|load failed|ERR_NETWORK/i.test(error)) {
        return 'Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.';
    }
    return 'Não foi possível concluir a solicitação. Confira o estado da operação e tente novamente.';
}
