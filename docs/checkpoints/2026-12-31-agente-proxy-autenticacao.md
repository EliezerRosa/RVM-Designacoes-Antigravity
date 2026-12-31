# Bancada: autenticação do comando textual Agente (UI1)

Base: main 8df8caa. Escopo exclusivo dos handlers /api/chat e /api/conversa-nlu.

- O comando não determinístico de TemporalChat usa askAgent e envia o JWT da sessão para /api/chat. Os dois handlers partilham authorizeAiProxy.
- As consultas Auth e perfil usavam redirect:error, incompatibilidade já encontrada na homologação Edge isolada do calendário. A exceção resulta em 401.
- O candidato usa redirect:manual nas duas chamadas e mantém a negação de toda resposta não 2xx, inclusive redirecionamentos 3xx e respostas opacas (status 0). O JWT continua restrito à origem Supabase e nenhuma condição de identidade ou perfil foi relaxada.
- Reprodução local com transporte fictício que simula a incompatibilidade: 401 antes, 200 depois. Ambos os handlers rejeitam ausência de sessão, perfil sem verificação e redirecionamentos; os testes não chamam serviços externos.
- Integração do ponto de entrada real askAgent com handler real, sessão e respostas fictícias: sucesso com sessão válida, 401 sem alcançar o provedor quando inválida.
- Não há comprovação de que o incidente original no ambiente hospedado teve essa causa exclusiva. A homologação usa fixture, não navegador autenticado em produção.
- Nenhum deploy, alteração no banco, envio WhatsApp ou mudança de credencial foi executado. A publicação depende de autorização expressa e a verificação em produção é uma etapa separada.
