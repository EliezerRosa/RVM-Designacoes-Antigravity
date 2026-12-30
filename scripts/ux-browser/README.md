# Bancada browser UX real (dados fictícios)

Executar na raiz Antigravity: `npm run test:ux`. O runner usa Playwright/esbuild existentes e componentes de produção compilados em navegador real, com dados exclusivamente fictícios e toda requisição de rede bloqueada. Não executa alterações no banco, envio, deploy ou login.

- UI1: painéis, contraste, foco, guarda da configuração e aprovação individual simulada.
- UI2: diálogo nativo, Tab/Shift+Tab, Escape, retorno de foco e isolamento dos controles ao fundo.
- UI3: launcher completo em larguras 320/360/390/430 e widget de agenda, toque e texto.
- UI4: sem vínculo, vinculado vazio, falha/recuperação, positivo e confirmação da ação.

O executor precisa de Chromium Playwright já instalado ou do Microsoft Edge no Windows. Opcionalmente informe `RVM_UX_BROWSER_EXECUTABLE`. O checkout UI4 padrão é `desktop-ui`, ou informe `RVM_UX_DESKTOP_DIR`. Resultados e capturas ficam em `docs-local/ux-browser` (ou `RVM_UX_OUT`), sem versionar dados. Nenhuma conta real é usada; os serviços e painéis periféricos usam fixtures. O teste não substitui homologação em Android físico ou inspeção autenticada pós-publicação.
