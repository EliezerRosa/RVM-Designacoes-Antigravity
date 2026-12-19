# Proposta U4 para o celular

Em 19/12/2026, levantamento para discussão. Sem implementação. O Plano 2 continua na U4.

O manifesto móvel e ActionRunnerSheet.tsx (linhas 1616–1864) incluem nove ações com entrada manual de identificadores de publicadores. Grupos, Emergência, Liberar UI, Escalar A/V, Indicadores, Limpeza e Designar Terr. usam escolha individual. Gerir FDS precisa de escolhas separadas para presidente, dirigente e leitor. Test. Público precisa de seleção múltipla sem duplicatas.

Proposta de interação

1. Abrir a busca na própria tela. Filtrar por partes do nome, sem distinguir acentos ou maiúsculas. Consultar todo o conjunto permitido, mesmo além dos 30 nomes exibidos na consulta atual.
2. Mostrar nome e grupo autorizado para diferenciar homônimos. Bloquear escolhas indistinguíveis. Exigir toque explícito em ações sobre terceiros. Em ações pessoais, usar a identidade autenticada.
3. Exibir os escolhidos com opção de trocar ou remover. Revisar nomes, função, data e efeito da ação antes de confirmar. Invalidar a revisão se houver edição. Manter os identificadores internos e a execução pelo DAV.
4. Testar homônimos, busca sem acento, registro além do 30º, falha de rede, revogação de acesso e seleção múltipla. Preservar números funcionais como prazos e esboços.

A consulta directory.listUnified exige congregation.view_all (actionRegistry.ts, linha 26). Validar cada perfil antes de implementar. Onde necessário, propor consulta restrita pelo servidor à ação e à congregação, sem ampliar o acesso ao diretório. Produção não consultada.

Para cumprir a meta geral de zero IDs técnicos, prever também grupo de limpeza por nome, ponto por local, ausência por período e escala por data e posto. Verificar as consultas autorizadas para esses registros separadamente.
