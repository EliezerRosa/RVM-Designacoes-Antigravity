# Sessão — Evolução das 4 UIs: UI 4 Produção Diária, Hub Cross-UI V-7 & Painel `governance.ui.*` (2026-12-02)

## 1. Objetivo
Consolidar a ergonomia de produção nas **4 UIs oficiais** sobre o núcleo soberano DAV (`V-6` / `V-7`), preservando impacto zero no motor determinístico `M-0…M-12` e na aba Apostila (`V-3`):
1. Glossário rápido (`DAV`, `V-7`, `M-0…M-12`, `UI 1…4`) no cabeçalho de `actionRegistry.ts` e no topo de `_ESTADO-ATUAL.md`.
2. Evolução da **UI 4 (Console Desktop Modular)** de MVP para uso diário (sem IDs crus, tema claro/escuro, `UiSwitcher` e formulários DAV completos).
3. Navegação Cross-UI V-7 nas **UIs 1, 2 e 3**, painel visual isolado `governance.ui.*` no Admin da UI 1 e rota limpa `/mobile/` no GitHub Pages.

## 2. Entregas Realizadas

### A. Glossário Canônico (`7e5842f` / `9ae7a98`)
- `src/core/actions/actionRegistry.ts`: expansão por extenso de **DAV (*Deterministic Action Vocabulary*)** no cabeçalho.
- `_ESTADO-ATUAL.md` + `memories/repo/_ESTADO-ATUAL.md`: seção `## 0. Glossário Rápido do Projeto`.
- `desktop-ui/vendor/rvm-core/CORE_LOCK.json`: ressincronizado para `7e5842f` (`46/46` SHA-256).

### B. UI 4 — Console Desktop Modular (`EliezerRosa/rvm-desktop-ui`, `23165d5` / `bfdde39`)
- **Novos componentes & utilitários**:
  - `src/domain/pickerUtils.ts`: busca acento-insensível (`normalizeSearch`, `filterPublishers`), gerador de semanas (`buildWeekOptions`) e links Cross-UI sob V-7 (`getVisibleCrossUiLinks`).
  - `src/ui/PublisherPicker.tsx`, `src/ui/WeekPicker.tsx`, `src/ui/UiSwitcher.tsx`.
  - `src/styles/desktop.css`: paleta completa `:root[data-theme='dark']`, popover pesquisável, sub-abas e grids de checkboxes.
  - `src/ui/DesktopShell.tsx`: cache único do diretório soberano (`directory.listUnified`), alternância Claro/Escuro em `localStorage` e `UiSwitcher` no cabeçalho.
- **Módulos completados com DAVs + seletores humanos**:
  - `PublishersModule.tsx`: cadastro (`directory.upsertPublisher`), sub-abas de Grupo/Emergência, Privilégios (`directory.setPrivileges`), Papéis (`directory.setRoles`), Delegação Familiar (`directory.setFamilyDelegation`) e Destinatários (`directory.setNotificationRecipient`).
  - `MidweekModule.tsx`: `WeekPicker` substituindo campo texto cru de `weekId`.
  - `WeekendSupportModule.tsx`: `PublisherPicker` para Presidente/Leitor/Orador/Postos de Apoio, clique-para-editar, cadastro de Oradores (`weekend.upsertSpeaker`), Catálogo de Esboços (`weekend.upsertOutline`), templates semânticos de A/V/Indicadores/Limpeza e turno de Testemunho Público (`pw.assignShift`).
  - `TerritoriesModule.tsx`: checkout com `PublisherPicker` (`territory.checkout`), painel de endereços (`territory.listAddresses`), marcação Não Visitar (`territory.markDoNotCall`) e registro de visitas (`territory.recordVisit`).
  - `MessagingGovernanceModule.tsx`: `PublisherPicker` + revogação direta por linha (sempre via `ConfirmActionModal`).
- **Deploy & CI**: `5/5` testes PASS, `tsc --noEmit && vite build` Exit 0, CI Linux **`success`**, Vercel produção `dpl_6CoH8stDZ66fmauTGEfQi7Ycm25h` **`READY`** (`HTTP 200` em `https://rvm-desktop-ui.vercel.app`).

### C. Hub Cross-UI & Painel `governance.ui.*` nas UIs 1–3 (Repo Público)
- `src/components/ui/CrossUiSwitcher.tsx` + `src/components/ui/__tests__/CrossUiSwitcher.test.ts` (`2/2` PASS): seletor compacto filtrado por V-7 Nível 1 (`getAccessibleUiShells`), integrado no cabeçalho da UI 1 (`src/App.tsx`) e da UI 2 (`ConversaShell.tsx` / `ConversaApp.tsx`).
- `src/components/admin/UiAccessManager.tsx` + sub-aba `🌐 Acesso 4 UIs` em `src/pages/AdminDashboard.tsx`: gestão visual de `governance.ui.*` via DAV (`runGovernanceListUiAccess` / `runGovernanceSetUiAccess`) com confirmação explícita.
- `src/features/mobile/` (`types.ts`, `schema.ts`, `defaultRvmManifest.ts`, `MobileApp.tsx`): atalho `Desktop UI 4` (`requiredShell: 'desktop_suite'`) reconciliado de forma *fail-closed*.
- `.github/workflows/deploy.yml`: publicação da rota limpa `dist/mobile/index.html` no GitHub Pages.

## 3. Verificações
- `npm run test:gate`: **9/9 PASS**
- `npm test`: **248/248 PASS** (`0` falhas, incluindo fronteiras de UI 2 e UI 3 e `CrossUiSwitcher.test.ts`)
- `npm run build`: **Exit 0** (`index.html`, `conversa.html`, `mobile.html`)
- `node scripts/deterministic-gate.mjs --worktree`: **`✅ [GATE-OK]`** (custo `$0`)
