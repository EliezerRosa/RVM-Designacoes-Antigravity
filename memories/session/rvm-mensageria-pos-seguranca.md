# Homologacao da mensageria de servidor e inversao FSM

Base: 9159951bfcfa36f5e3c7e9ee49245ed25c223ce3. Candidato local, nao publicado.
## Invariantes
- Preservar RLS/DAV, chaves modernas e autenticacao explicita. Uma chave publica ou de BD sozinha nunca autoriza send-whatsapp.
- Cliente Node autentica apenas POST para a origem e endpoint exatos, sem redirecionamentos; nao injeta credenciais internas nas rotas de dados nem no browser.
- O envio de servidor S-38, substituicao automatica e resumo secundario da fila reutilizam o transporte comum. O consumidor publica resultado secundario separado: lembrete bem-sucedido continua PROCESSED mesmo que resumo falhe.
- O motor nao registra sucesso integral se o S-89, parceiro, resumo exigido ou alerta de lideranca falharem. Nenhuma reexecucao de uma troca ja persistida para reparar mensagens.
- Desistencia/invalidez da designacao encerra pedidos de inversao obsoletos em transacao; aceite bloqueia as duas linhas antes do pedido, marca o aceite antes de atualizar os designados e nao modifica historico quando cancelado.
- O cron de lembretes continua sendo rede de seguranca, mas so altera pedidos ainda pendentes e nao deve sobrescrever uma decisao posterior.
- A notificacao de encerramento via WhatsApp usa apenas o incidente de recusa exato, o outro integrante inequívoco ainda designado e telefone do cadastro. Nao envia avisos retroativos na migracao.
## Evidencias
- scripts/test-node-messaging-bench.ts utiliza o SDK real, chamadas do orquestrador, cliente S-38 e entrada real da fila com fetch interceptado; 100% ficticio. Testa resultado parcial, o lembrete principal preservado e o codigo de saida da falha secundaria.
- scripts/test-fsm-lifecycle-bench.mjs recebe o caminho local para dist/index.js de PGlite, cria apenas um banco de dados em memoria, carrega migracao FSM anterior e candidata. Onze assercoes: conciliacao, desistencias de ambos os papeis, aceite tardio, confirmacao normal, aceite legitimo, historico, troca manual, insercao obsoleta, parceiro incorreto e permissoes.
- Testes npm, gate e build usam destino .invalid e chaves sinteticas. Nao executar o bot S-38 real, motor real ou fila real durante homologacao.
## Limites e recuperacao
- Recibos de delegacao familiar e portal de preferencias tentam usar send-whatsapp a partir de navegador de publicador; devem migrar para operacao servidor estritamente vinculada ao evento autorizado em rodada separada, nunca conceder acesso generico ao envio. Nenhuma exploracao ou regressao real nesses caminhos foi inferida sem evidencia.
- Utilitarios legados de mensageria fora de workflows ativos devem ser revisados antes de uso. Nenhum e necessario para esta correcao.
- A recuperacao de mensagens perdidas e uma acao distinta: verificar estado atual, identidade e log de cada componente, usar o protocolo de substituicao e mudanca de parceiro, nao repetir a troca/lembranca ja realizada, pedir autorizacao expressa para disparos.
- Abranger os tres dominios federados, conferir Graphify, HEADs locais/remotos e migracoes; nenhum deploy em UI4 ou HG-Sync exigido pelo patch de raiz. Publicacao e ativacao da migracao/Edge Functions somente com autorizacao.
