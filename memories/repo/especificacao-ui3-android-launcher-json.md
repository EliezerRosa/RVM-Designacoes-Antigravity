# Especificação Canônica — UI 3 (UIX Launcher Android Dirigida por JSON para Micro-Funções DAV)

> **Data de Registro**: 2026-11-29 (BRT)  
> **Solicitante / Responsável Epistêmico**: Eliezer Rosa  
> **Alvo no Roadmap Mestre `v2`**: **Onda 1 — Passo 3 (`UI 3 — Celular Android`, `mobile.html`)**, protegida pelo portão de entrada Nível 1 `governance.ui.mobile` (trava dura SQL `V-6`) e filtrada internamente pelo Portão DAV (`src/core/actions/`).

---

## 1. Conceito Central (UIX Reutilizável & JSON-Driven)

A **UI 3** é construída sobre um **motor UIX genérico estilo Tela Inicial de Smartphone Android (`AndroidLauncherUIX`)** que recebe um **input declarativo em JSON** descrevendo páginas, pastas, ícones de aplicativos (**micro-funções atômicas DAV**), widgets opcionais (ex.: agenda de próximas designações) e barra fixa inferior (*dock*).

- **Micro-Funções = Apps**: cada ícone executável na tela inicial ou dentro de uma pasta corresponde a uma **Micro-Função Atômica DAV** (`AtomicActionId` de `src/core/actions/actionRegistry.ts`) — ou a um atalho de visualização determinística autorizado.
- **Reutilização & Desacoplamento**: o componente de launcher vive isolado (`src/features/mobile/launcher/`), recebendo apenas:
  - `manifestJson`: configuração JSON de layout (páginas, pastas, apps, widgets, dock, tema);
  - `catalog`: metadados visuais (ícone, cor, rótulo, badge) das micro-funções visíveis para o ator (`getVisibleActionsForShell(actor, 'mobile')`);
  - `onExecuteAction(actionId)`: callback que abre o micro-fluxo / *bottom sheet* da micro-função DAV;
  - `onLayoutChange(nextManifestJson)`: callback disparado a cada remanejamento/ajuste feito pelo usuário.

---

## 2. Anatomia Visual da Tela Inicial (Referência Android)

1. **Barra Superior de Busca & Ação Rápida (Search Pill)**:
   - Campo arredondado no topo para filtrar instantaneamente qualquer micro-função ou pasta pelo nome/sinônimo, com atalho de voz e atalho rápido para a **UI 2 (`Conversa RVM`)** quando o usuário também possuir `governance.ui.conversa`.
2. **Grade Principal Multi-Páginas (Padrão `5 colunas × 6 linhas`)**:
   - Suporta rolagem/swipe horizontal entre páginas com indicador de página (pontinhos) acima do dock.
   - **Pastas (`folder`)**: ícone quadrado arredondado (*squircle*) translúcido (*glassmorphism*) mostrando miniatura **2×2 dos até 4 primeiros apps** internos + rótulo abaixo truncado com reticências. Ao tocar, abre overlay central translúcido com grade interna paginada/rolável e título editável inline.
   - **Apps Soltos (`app`)**: ícone *squircle* com cor/ícone distinto + rótulo abaixo + badge numérico opcional (ex.: pendências de confirmação ou relatórios em falta).
   - **Widgets Multi-Célula (`widget`, ex.: `3×4` no centro do grid)**: bloco vivo encaixado na própria grade — como o **Widget de Agenda/Designações** (mês atual, botão `+` de ação rápida e lista cronológica de próximos compromissos/partes em chips coloridos por categoria).
3. **Dock Inferior Fixo (`4` a `5` slots)**:
   - Barra persistente no rodapé que acompanha todas as páginas do launcher para fixar as micro-funções ou pastas mais usadas no dia a dia.

---

## 3. Dinâmica Completa de Interação (Comportamento Nativo Android)

Todas as interações funcionam tanto por **toque (mobile)** quanto por **mouse/ponteiro (desktop/tablet)** usando Pointer Events unificados:

| Interação | Comportamento Esperado |
|---|---|
| **Toque curto em App** | Executa / abre a micro-função DAV em *bottom sheet* ou modal limpo (preview + confirmação explícita quando `requiresConfirmation = true`). |
| **Toque curto em Pasta** | Expande a pasta em overlay central exibindo os apps internos e o título editável. |
| **Pressionar e segurar (*Long-press* ~350 ms)** | Eleva o ícone com leve escala/sombra (+ `navigator.vibrate?.(15)` no mobile) e habilita arraste livre + menu contextual rápido se solto sem arrastar. |
| **Arrastar App/Pasta/Widget para célula livre** | Reposiciona imediatamente no grid, atualizando `{ page, col, row }` no JSON. |
| **Arrastar sobre célula ocupada** | Se for pasta/widget ou borda de troca, desloca suavemente os vizinhos para abrir espaço sem sobrepor. |
| **Criar Pasta (App sobre App)** | Arrastar um app e manter/soltar sobre o centro de outro app exibe anel/quadro de fusão e **cria automaticamente uma nova Pasta** contendo ambos os apps (nome padrão editável, ex.: `"Nova Pasta"`). |
| **Inserir em Pasta (App sobre Pasta)** | Arrastar um app e soltar sobre uma Pasta existente adiciona o app dentro dela, atualizando a miniatura 2×2. |
| **Reordenar dentro da Pasta** | Com a pasta aberta, arrastar ícones internamente muda sua ordem (refletindo na miniatura 2×2). |
| **Renomear Pasta** | Tocar no título da pasta aberta permite editar o nome inline e confirmar com Enter / clique fora. |
| **Retirar App da Pasta** | Arrastar um app de dentro da pasta para fora das bordas do overlay fecha a pasta e solta o app diretamente no grid da tela inicial. Se restar apenas 1 app na pasta, dissolve a pasta automaticamente devolvendo o app ao grid (comportamento padrão Android). |
| **Dock Inferior** | Arrastar apps ou pastas entre o grid e o Dock (e reordenar dentro do Dock, respeitando o limite de 5 slots). |
| **Multi-Páginas** | Arrastar um ícone até a borda esquerda/direita troca de página após ~500 ms (criando nova página automaticamente à direita se necessário); páginas vazias ao final são removidas automaticamente. |
| **Menu Contextual & Utilitários** | Opções: *Renomear*, *Detalhes da Micro-Função*, *Restaurar Layout Padrão*, *Exportar/Importar JSON*. |

---

## 4. Contrato do Input JSON (`AndroidLauncherManifest`)

```json
{
  "schemaVersion": "1.0",
  "grid": {
    "columns": 5,
    "rows": 6
  },
  "theme": {
    "wallpaper": "ocean-glass",
    "iconShape": "squircle",
    "showSearchBar": true
  },
  "pages": [
    {
      "id": "page-1",
      "items": [
        {
          "id": "folder-minhas-partes",
          "type": "folder",
          "title": "Designações",
          "col": 0,
          "row": 0,
          "items": [
            { "id": "app-my-parts", "type": "app", "actionId": "self.viewMyAssignments", "label": "Minhas Partes", "icon": "calendar-check", "color": "#2563eb" },
            { "id": "app-confirm", "type": "app", "actionId": "self.confirmMyAssignment", "label": "Confirmar S-89", "icon": "check-circle", "color": "#16a34a" },
            { "id": "app-absence", "type": "app", "actionId": "self.registerAbsence", "label": "Ausências", "icon": "plane-off", "color": "#ea580c" }
          ]
        },
        {
          "id": "folder-secretaria",
          "type": "folder",
          "title": "Secretaria",
          "col": 1,
          "row": 0,
          "items": [
            { "id": "app-s4", "type": "app", "actionId": "reports.submitMonthlyS4", "label": "Relatório S-4", "icon": "file-text", "color": "#7c3aed" },
            { "id": "app-s88", "type": "app", "actionId": "attendance.recordMeeting", "label": "Assistência", "icon": "users", "color": "#0891b2" }
          ]
        },
        {
          "id": "widget-agenda",
          "type": "widget",
          "widgetType": "upcoming-agenda",
          "title": "Próximos Compromissos",
          "col": 1,
          "row": 1,
          "colSpan": 3,
          "rowSpan": 4,
          "quickAddActionId": "self.registerAbsence"
        },
        {
          "id": "app-directory",
          "type": "app",
          "actionId": "directory.setFieldGroup",
          "label": "Grupos",
          "icon": "layers",
          "color": "#4f46e5",
          "col": 0,
          "row": 4
        }
      ]
    }
  ],
  "dock": [
    { "id": "dock-conversa", "type": "app", "actionId": "ui.openConversa", "label": "Conversa", "icon": "message-circle", "color": "#0f766e" },
    { "id": "dock-my-parts", "type": "app", "actionId": "self.viewMyAssignments", "label": "Partes", "icon": "calendar", "color": "#2563eb" },
    { "id": "dock-s4", "type": "app", "actionId": "reports.submitMonthlyS4", "label": "Campo S-4", "icon": "clipboard-list", "color": "#7c3aed" },
    { "id": "dock-absence", "type": "app", "actionId": "self.registerAbsence", "label": "Ausência", "icon": "calendar-x", "color": "#ea580c" }
  ]
}
```

---

## 5. Reconciliação de Segurança (Portão DAV em 2 Níveis) & Persistência

1. **Nível 1 (`governance.ui.mobile`)**: a entrada em `mobile.html` exige concessão explícita do Administrador Técnico (trava dura SQL `V-6`). Sem ela, o launcher não renderiza.
2. **Nível 2 (`reconcileLauncherManifestWithCapabilities`)**: função pura determinística aplicada sempre ao montar o launcher:
   - **Revogação**: qualquer `app` cujo `actionId` não esteja autorizado em `getVisibleActionsForShell(actor, 'mobile')` é removido automaticamente do grid, das pastas e do dock (jamais exibido nem executável).
   - **Higiene de Pastas**: pastas que ficarem com `0` apps após a filtragem desaparecem; pastas com `1` app podem se dissolver ou manter o ícone de forma limpa.
   - **Novas Concessões**: se o usuário ganhar uma nova micro-função DAV (ex.: Territórios na Onda 3) ainda ausente no seu JSON personalizado, o reconciliador insere automaticamente o novo ícone na pasta temática padrão (se existir) ou na primeira célula livre, preservando integralmente o restante da organização pessoal do usuário.
3. **Persistência do Layout Pessoal**:
   - Salvo localmente (`localStorage` versionado por `publisherId`) com sincronização opcional em coluna JSONB de preferências do usuário (`profiles.preferences.mobile_launcher_layout`), consumindo zero tabelas novas obrigatórias e zero Edge Functions (`$0` FinOps).

---

## 6. Critérios de Aceite na Onda 1

- [ ] Motor UIX `AndroidLauncherUIX` aceita qualquer JSON válido no schema `1.0` e renderiza grid 5×6, pastas com preview 2×2, apps soltos, widget central de agenda com botão `+` e dock inferior fixo.
- [ ] Drag-and-drop completo (touch + mouse) testado para: mover no grid, criar pasta (app sobre app), adicionar app em pasta, reordenar dentro da pasta, renomear pasta inline, arrastar app para fora da pasta (com dissolução automática), mover entre grid e dock e alternar páginas.
- [ ] Função pura `reconcileLauncherManifestWithCapabilities()` coberta por testes unitários garantindo remoção *fail-closed* de micro-funções revogadas e injeção não-destrutiva de novas capabilities.
- [ ] Execução de micro-funções DAV pelo toque no ícone passa obrigatoriamente por `executeAtomicAction()` (com preview + confirmação humana quando exigido).
- [ ] Zero impacto na UI 1 (`index.html`), na UI 2 (`conversa.html`) e no motor `M-0…M-12`.

---

## 7. Protótipo Base Oficial para Portagem (Bloco 1C — Onda 1)

- **Repositório privado de referência**: `https://github.com/EliezerRosa/clone-android-ui` (branch `main`, homologado por Eliezer em 2026-11-29 como base oficial do motor UIX do Bloco 1C).
- **Núcleo puro a aproveitar (~12 arquivos)**:
  - Lógica de grid, ocupação, colisão, dissolução de pastas e estado: `src/lib/launcher/{types,schema,layout,store}.ts`.
  - Interface e interação Android: `src/components/launcher/{launcher-app,home-screen,overlays,calendar-widget,chrome,icons,json-panel}.tsx`.
- **Boilerplate e itens a descartar integralmente (NÃO entram no RVM)**:
  - Toda a infraestrutura de scaffold do protótipo (`TanStack Start`, `Nitro`, `better-auth`, `pglite`, `.vercel/output/`, `.grok/`, `scripts/*`).
  - `attachments/`, `screenshots/`, `default-config.ts`, `MessagesApp` (contêm dados pessoais de exemplo) e `Calculator` (usa `Function()`).
- **5 Adaptações Cirúrgicas Obrigatórias na Portagem (`src/features/mobile/` + `mobile.html`)**:
  1. **Sanitização LGPD 100%**: zero dado pessoal; `defaultRvmLauncherConfig` nasce já povoado com pastas e micro-funções reais do RVM e eventos dinâmicos do Supabase.
  2. **Binding ao Portão DAV (`actionId`)**: substituir `url`/`builtin` por `actionId: AtomicActionId` executando `executeAtomicAction()` com preview + confirmação humana; conectar o Widget Central de Agenda às designações/reuniões/ausências reais do usuário (com `+` acionando micro-função rápida).
  3. **Concessão em 2 Níveis + Reconciliador Automático**: gate Nível 1 (`governance.ui.mobile`) na entrada + `reconcileLauncherManifestWithCapabilities()` no carregamento; painel lateral `Entrada JSON` restrito ao Admin Técnico / modo avançado.
  4. **Stack leve e Gate Determinístico limpo**: SPA estática pura (`mobile.html` em `vite.config.ts`, `0` Serverless Functions), CSS isolado (`src/features/mobile/mobile.css`, sem exigir Tailwind/TanStack/Nitro), reaproveitando `date-fns` e `react-icons` do RVM e eliminando `eslint-disable`/`any`.
  5. **Acabamento nativo RVM no Chrome**: substituir bateria fixa (`86%`) e logotipo externo na barra de busca por cabeçalho do RVM (identidade do usuário/congregação + filtro instantâneo de micro-funções + botão de voz/atalho para a UI 2 Conversa).
