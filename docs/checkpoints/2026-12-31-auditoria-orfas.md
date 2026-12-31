# Auditoria de referências nominais sem vínculo

- Base: cd92fd1a. Em sessão real, Admin / Auditoria de Órfãs falhava com coluna inexistente `workbook_parts.titulo_parte`; simultaneamente exibia zero e a mensagem de ausência de órfãs. O schema vigente usa `part_title`.
- Consulta agregada em leitura: três referências nominais não vazias sem ID, todas concluídas, uma marcada como derivada do presidente. Não se deduz falha de identificação individual para uma parte derivada, nem se reabre o histórico.
- O painel consulta as colunas vigentes, pagina com ordenação estável e contagem exata, invalida todo o resultado em erro, duplicação ou mudança de contagem. Dados antigos não ficam acionáveis após falha ou recarregamento. Uma consulta vazia válida não afirma que todas as partes têm designado.
- Mantém a inspeção e o mecanismo de limpeza existente, mas só permite nomes sintaticamente inválidos em registros PENDENTE, atuais/futuros, não derivados. As mesmas condições são verificadas na atualização; respostas parciais/erro não são apresentadas como sucesso. Histórico e registros derivados ficam somente para inspeção. Sem migração, alterações de acesso, mensagens ou limpeza real.
- Teste do componente com rede bloqueada: página adicional, erro em segunda página, contagem inconsistente, registro repetido, recuperação, erro após sucesso, vazio confirmado, proteção dos status e datas e atualização fictícia restrita.
- Edge com OAuth, permissões e REST simulados: navegação Admin, falha, dois registros históricos fictícios, inspeção, botões de limpeza bloqueados, nova falha e resultado vazio. Nenhuma escrita. Não equivale ao teste autenticado em produção.
- Regressão completa e gates executados, TypeScript, build e privacidade verificados. Nenhum dado privado no documento.
