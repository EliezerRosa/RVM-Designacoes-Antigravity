# Bancada: comando S-89 e falha de conexão do Agente UI1

Base: main fddab386. Sem publicação durante esta bancada.

## Diagnóstico

- O comando literal S-89 era descartado pelo parser, que exigia abrir/enviar. Assim, chegava indevidamente ao caminho de IA externa, mesmo com semana em foco e sem parte selecionada.
- O erro Failed to fetch é uma falha de transporte observada pelo cliente, diferente de uma resposta HTTP 401. Houve falhas simultâneas em consultas ao banco; o log agregado dos endpoints mostra respostas 200 na janela, e não comprova causa exclusiva no navegador ou indisponibilidade geral.
- O log Build Version da UI1 usa a hora de inicialização no navegador, não a data da compilação. A versão efetivamente publicada é conferida pelo SHA do alias Vercel.

## Correção

- Reconhecer S-89 ou S89 isolado e comandos explícitos existentes. Usar semana atual ou data válida. Sem autorização, sem semana ou sem dados, responder localmente sem IA e sem abrir semana diferente.
- Abrir o modal existente é uma ação de interface; não envia, não modifica parte e não bypassa permissão.
- Travar submissões concorrentes antes da primeira espera assíncrona. Falha de consulta não executa ações e não repete automaticamente; quando apropriado, restaurar texto para tentativa deliberada. Não mostrar stack, URL, segredo ou erro interno em mensagem ao usuário.
- Falhas em operações que podem ter iniciado uma ação orientam conferir seu resultado antes de repetir.
- Bancada do componente real com transporte fictício: comando literal, duplo Enter, falta de permissão, falta de semana, dados indisponíveis e falha de rede com tentativa manual. Zero mensagens reais, provider ou alteração de banco. O modal e o protocolo S-89 permanecem os existentes.
