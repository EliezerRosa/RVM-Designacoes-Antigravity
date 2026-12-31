# S-89: protocolo único e recuperação seletiva

- O robô e a troca manual usam `replacementOrchestratorService.executeNotificationPipeline` para os avisos do substituto e do parceiro. A liderança permanece no mesmo orquestrador.
- O modal de cartões distingue envio individual de recuperação de falha de substituição. A prévia é somente leitura; a flag é histórico do banco, não um editor de texto ou de designações. Disponibilidade e botões são gerados pelo protocolo vigente. WhatsApp Web abre um rascunho e não comprova entrega.
- O comando explícito de abrir S-89 é determinístico, respeita a permissão existente e abre o modal sem chamada de IA, sem gravar notificações preparadas de terceiros.
- A tabela de recuperação registra somente o resultado de avisos ligados à designação vigente: falha comprovada antes do provedor pode ser recuperada; entrega parcial, duvidosa ou desconhecida fica em revisão; não há reenvio automático de falhas históricas sem evidência suficiente. Claim atômico, verificação DAV, versões das partes, identidade, telefone e sucesso posterior. A recuperação não executa reassignment, publicação semanal, resumo secundário nem altera cadastros.
- Atualização/recuperação do aviso de liderança preserva o público autorizado; não presume que outros destinatários receberam. Afastamento da pessoa substituída continua no fluxo original; não é reenviado automaticamente.
- Após aceite, o parceiro que já confirmou não é obrigado a confirmar novamente; botões pertinentes (desistência, disponibilidade e inversão quando elegível) permanecem.
- Bancada: testes Node, PGlite e browser com dados fictícios. Não promover a produção sem autorização expressa.
