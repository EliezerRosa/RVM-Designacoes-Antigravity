# Arquitetura de Armazenamento, Junções NTFS & OneDrive (1 TB) — Governança Multi-IDE

> **Data de Implantação**: 2026-11-05  
> **Última extensão**: 2026-12-03 — saneamento amplo do `C:`, novas junções e desidratação geral do OneDrive (Seção 5); roteiro pós-reinício e linha de base final em 2026-12-04.  
> **Escopo**: Global para todos os IDEs (Antigravity, VS Code, Cursor, Claude Code, Roo Code, GitHub Copilot, Windsurf) no computador `DELL-PESSOAL` (`C:\Users\Eliez`).  
> **Responsável Epistêmico**: Eliezer Rosa  
> **Resumos para outras IDEs (atualizar junto com este documento)**: `C:\Users\Eliez\.gemini\GEMINI.md`, `C:\Users\Eliez\OneDrive\Artefatos_IDEs\README-ARQUITETURA-ONEDRIVE.md` e `MAPA-PROJETOS-E-ONEDRIVE.md` na raiz de `C:\IDE IDD Claude-VS Code` e de `C:\Antigravity - IDD Refrigeração`.

---

## 1. Os 3 Únicos Projetos Ativos em Curso

Apenas **3 projetos** estão em desenvolvimento ativo no disco local `C:\`:

| # | Projeto Ativo | Caminho Canônico no Disco `C:\` | Observações |
| :-: | :--- | :--- | :--- |
| **1** | **RVM Designações** | `C:\Antigravity - RVM Designações\rvm-designacoes-unified` | Aplicação principal (+ módulos locais não versionados). |
| **2** | **idd-ide** | `C:\IDE IDD Claude-VS Code\idd-ide` | IDE / Extensão de Governança IDD & Verificador Jev (TypeSafe). |
| **3** | **IDD Refrigeração** | `C:\Antigravity - IDD Refrigeração` | Projeto IDD Refrigeração, vídeos e renderização visual. |

Todos os demais ~50 projetos antigos, protótipos (`C:\app-rvm-*`, `C:\app-relatorio-mensal*`, `C:\Antigravity - Gestão Reforma`, `C:\Claude WhatsApp*`, etc.) e pastas de estudo que antes ficavam soltos em `C:\` e `C:\Users\Eliez\` foram **limpos de `node_modules`/`.venv` e arquivados na nuvem do OneDrive** em:
- `C:\Users\Eliez\OneDrive\Artefatos_IDEs\Projetos_Arquivados_Raiz_C\`
- `C:\Users\Eliez\OneDrive\Artefatos_IDEs\Projetos_Arquivados_Usuario\`

---

## 2. Esquema de Junções Transparentes (`mklink /J`) + OneDrive Sob Demanda (1 TB)

Para impedir que artefatos pesados (vídeos `.mp4`, áudios `.wav`, renders, acervos documentais e backups) esgotem o SSD `C:\` (`457 GB`), as pastas de artefatos pesados dos 3 projetos ativos foram movidas fisicamente para **`C:\Users\Eliez\OneDrive\Artefatos_IDEs\`** e substituídas no caminho original por **Junções de Diretório NTFS (`mklink /J`)**:

| Projeto | Caminho Original (Junção NTFS Transparente p/ IDEs) | Caminho Físico Real no OneDrive (1 TB Nuvem) | Volume Aprox. |
| :--- | :--- | :--- | :---: |
| **idd-ide** | `C:\IDE IDD Claude-VS Code\idd-ide\paradigma` | `C:\Users\Eliez\OneDrive\Artefatos_IDEs\IDE_IDD_Claude\idd-ide_paradigma` | `24,00 GB` |
| **idd-ide** | `C:\IDE IDD Claude-VS Code\IDD Paradigma` | `C:\Users\Eliez\OneDrive\Artefatos_IDEs\IDE_IDD_Claude\IDD Paradigma` | `4,45 GB` |
| **idd-ide** | *(Arquivo)* `idd-ide.zip` | `C:\Users\Eliez\OneDrive\Artefatos_IDEs\IDE_IDD_Claude\idd-ide.zip` | `18,23 GB` |
| **IDD Refrigeração** | `C:\Antigravity - IDD Refrigeração\producao_yt` | `C:\Users\Eliez\OneDrive\Artefatos_IDEs\IDD_Refrigeracao\producao_yt` | `13,23 GB` |
| **IDD Refrigeração** | `C:\Antigravity - IDD Refrigeração\motion_graphics_renderer` | `C:\Users\Eliez\OneDrive\Artefatos_IDEs\IDD_Refrigeracao\motion_graphics_renderer` | `7,00 GB` |
| **IDD Refrigeração** | `C:\Antigravity - IDD Refrigeração\IDD Paradigma` | `C:\Users\Eliez\OneDrive\Artefatos_IDEs\IDD_Refrigeracao\IDD Paradigma` | `4,44 GB` |
| **IDD Refrigeração** | `C:\Antigravity - IDD Refrigeração\apresentacao` | `C:\Users\Eliez\OneDrive\Artefatos_IDEs\IDD_Refrigeracao\apresentacao` | `2,64 GB` |
| **IDD Refrigeração** | `C:\Antigravity - IDD Refrigeração\artefatos` | `C:\Users\Eliez\OneDrive\Artefatos_IDEs\IDD_Refrigeracao\artefatos` | `0,62 GB` |
| **RVM Designações** | `C:\Antigravity - RVM Designações\_render_work` | `C:\Users\Eliez\OneDrive\Artefatos_IDEs\RVM_Designacoes\_render_work` | `0,47 GB` |
| **RVM Designações** | `S-89 RVM Designações`, `CRUD RVM Dsignações`, `Form RVM Designações` | `C:\Users\Eliez\OneDrive\Artefatos_IDEs\RVM_Designacoes\Legados_Arquivados\*` | `0,39 GB` |
| **Sistema / Usuário** | `C:\Users\Eliez\.git_backup_20251204` | `C:\Users\Eliez\OneDrive\Artefatos_IDEs\Backups_Usuario\.git_backup_20251204` | `10,22 GB` |
| **Android (emuladores parados)** | `C:\Users\Eliez\.android\avd` | `C:\Users\Eliez\OneDrive\Artefatos_IDEs\Android_Emuladores\android_avd` | `8,22 GB` |
| **Android (emuladores parados)** | `C:\Users\Eliez\AppData\Roaming\AppInventor\avd` | `C:\Users\Eliez\OneDrive\Artefatos_IDEs\Android_Emuladores\AppInventor_avd` | `6,21 GB` |
| **Sistema / Instaladores** | `C:\Drivers` | `C:\Users\Eliez\OneDrive\Artefatos_IDEs\Instaladores_Sistema\Drivers` | `2,88 GB` |
| **Sistema / Instaladores** | `C:\SQL2019` | `C:\Users\Eliez\OneDrive\Artefatos_IDEs\Instaladores_Sistema\SQL2019` | `1,56 GB` |

As quatro últimas linhas foram criadas em 2026-12-03. Antes de mover, foi conferido que nenhum serviço, driver ou processo em execução apontava para esses caminhos e que estavam parados desde 2021–2024. Android Studio, Android SDK e MIT App Inventor foram desinstalados na mesma data; os emuladores seguem arquivados na nuvem e as duas junções foram mantidas para o caso de reinstalação.

---

## 3. Automação de Desidratação (`attrib +U -P`) e Energia

1. **Tarefa Agendada `\OneDrive-AutoDehydrate-Artefatos`**:
   - Script executado pela tarefa: `C:\Users\Eliez\.gemini\scripts\dehydrate-artefatos.cmd` (cópia de referência em `C:\Users\Eliez\OneDrive\Artefatos_IDEs\dehydrate-artefatos.cmd`).
   - Frequência: Executa automaticamente a cada **15 minutos** aplicando `attrib +U -P "C:\Users\Eliez\OneDrive\Artefatos_IDEs\*" /S /D`.
   - Comportamento: Assim que o cliente `OneDrive.exe` conclui o upload de qualquer arquivo novo ou modificado para a nuvem de 1 TB, o arquivo é desidratado localmente (passa a ocupar **`0 bytes` no disco `C:\`** e fica disponível sob demanda).
2. **Tarefa Agendada `\OneDrive-AutoDehydrate-Geral`** (2026-12-03 — cobre o restante do OneDrive, fora de `Artefatos_IDEs`):
   - Script: `C:\Users\Eliez\.gemini\scripts\dehydrate-onedrive-geral.ps1 -OlderThanDays 14 -MinKB 1024 -Apply -Quiet` (cópia de referência em `C:\Users\Eliez\OneDrive\Artefatos_IDEs\`).
   - Frequência: diária às 12:40; se o computador estiver desligado, roda na primeira oportunidade.
   - Regra: só torna "somente na nuvem" o arquivo que já está sincronizado, tem 1 MB ou mais, não foi gravado nem aberto nos últimos 14 dias e não está fixado. Nada é apagado.
   - Isenção: marcar o arquivo ou a pasta como **"Sempre manter neste dispositivo"** o tira da regra.
   - Simulação sem alterar nada: rodar o script sem `-Apply`. Histórico em `%LOCALAPPDATA%\OneDriveDehydrate\dehydrate-geral.log`.
3. **Sensor de Armazenamento do Windows (Storage Sense)**:
   - Está ligado para arquivos temporários e Lixeira (30 dias) e roda quando o disco fica baixo. A conferência de 2026-12-03 mostrou que **não há regra de conteúdo de nuvem configurada** no registro (`HKCU\Software\Microsoft\Windows\CurrentVersion\StorageSense\Parameters\StoragePolicy`); a desidratação do OneDrive geral é feita pela tarefa do item 2.
4. **Política de Energia e Suspensão**:
   - Na tomada (`AC`): **Nunca suspender/hibernar** (`standby-timeout-ac = 0`), apenas desligar a tela após 3 minutos, e modo de energia destravado para **Equilibrado / 100% CPU** (sem throttling de *Best Power Efficiency*).
   - Hibernação desligada em 2026-12-03 (`powercfg /h off`): não há `hiberfil.sys` nem Inicialização Rápida, então todo desligamento é completo. Para religar: `powercfg /h on` em terminal elevado.

---

## 4. Regras Obrigatórias para Todos os Agentes e IDEs

1. **NUNCA coloque `node_modules`, `.venv`, `venv` ou `.git` de projetos ativos dentro de pastas sincronizadas pelo OneDrive**:
   - Ambientes virtuais e `node_modules` possuem dezenas de milhares de microarquivos que travam o indexador do OneDrive. Se um agente precisar de `node_modules` ou `.venv`, ele deve ficar em pasta local fora das junções do OneDrive.
2. **Novos Artefatos Pesados (Vídeos, Áudios, Renders, Datasets, Backups `.zip`)**:
   - Devem sempre ser gravados dentro das pastas já mapeadas por Junção NTFS (ex.: `producao_yt`, `motion_graphics_renderer`, `paradigma`, `_render_work`, `artefatos`) ou diretamente em subpastas de `C:\Users\Eliez\OneDrive\Artefatos_IDEs\`. Assim, já nascem protegidos na nuvem de 1 TB e têm seu espaço local liberado automaticamente.
3. **Preservação das Junções NTFS (`ReparsePoint`)**:
   - Nenhum agente deve remover ou recriar como pasta comum as junções listadas na Seção 2. Para verificar se uma pasta é uma junção no PowerShell: `(Get-Item $path -Force).Attributes -band [IO.FileAttributes]::ReparsePoint`.
4. **Cuidado com Varreduras Recursivas (`grep` / `find_by_name`) em Pastas Desidratadas**:
   - Ler o **conteúdo** de arquivos desidratados (`.mp4`, `.wav`, `.zip`) força o OneDrive a baixá-los da nuvem para o disco local. Agentes de código **NÃO** devem fazer `grep` ou leitura de conteúdo em pastas de mídia/vídeo (`producao_yt`, `paradigma\50-comunicacao`, `motion_graphics_renderer\outputs`); inspecione apenas metadados/nomes de arquivos (`Get-ChildItem`) quando necessário.
5. **Medição de Disco Só por Metadados**:
   - Use `C:\Users\Eliez\.gemini\scripts\diskscan.ps1`: não abre conteúdo, não segue junções e separa o que está local do que está só na nuvem. `Get-ChildItem -Recurse` em pastas grandes é lento e atravessa junções.
6. **Não Apagar `C:\OneDriveTemp`**:
   - Contém um disco virtual usado pelo próprio OneDrive (ao que tudo indica, o Cofre Pessoal). Não é pasta temporária descartável.
7. **Caches Só com o Dono Parado**:
   - Não apague pastas de extensões de IDEs abertas nem o cache `_npx` com servidores MCP em execução; limpe apenas o que se recria sozinho e não está em uso (por exemplo, `npm cache clean --force`).
8. **Desligue a Junção Antes de Desinstalar o Programa Dono da Pasta**:
   - Desinstaladores apagam a pasta de dados recursivamente e podem atravessar a junção até o OneDrive. Remova só a junção (`cmd /c rmdir <caminho>`), rode o desinstalador e recrie com `mklink /J`. Em 2026-12-03, o desinstalador do MIT App Inventor apagou `AppData\Roaming\AppInventor` inteiro, onde ficava a junção `avd`.
   - Para apagar árvores, prefira `cmd /c rd /s /q`, que remove a junção sem atravessá-la, e confira antes se há junções dentro (`dir /AL /S /B <pasta>`).

---

## 5. Extensão Ampla de 2026-12-03 (Saneamento do `C:`)

**Contexto**: o SSD chegou a `13,3 GB` livres. A medição mostrou que o OneDrive já estava 98% só na nuvem (`293 GB` na nuvem contra `4,65 GB` locais) e que as junções e a tarefa de 15 min estavam íntegras; o consumo estava fora do esquema.

**O que foi feito (sem apagar dado do usuário)**:

| Ação | Efeito |
| :--- | :---: |
| Desidratação geral do OneDrive (36 vídeos antigos, já sincronizados) | `3,8 GB` |
| Caches que se recriam sozinhos: `npm` (`_cacache`), VSIX do VS Code e Gradle | `14,1 GB` |
| Snapshots de inicialização rápida dos emuladores Android (de 2024) | `7,1 GB` |
| Junções novas da Seção 2 (liberadas conforme o upload termina) | `18,9 GB` |

Resultado: de `13,3 GB` para `38,4 GB` livres de imediato, `50,9 GB` com o upload das junções novas concluído e **`88,4 GB` (19%) após reiniciar o Windows** na mesma noite. O reinício recriou o `pagefile.sys` (de `44,6` para `25,2 GB`) e deixou o VS Code remover as versões antigas de extensões (`.vscode\extensions` de `14,5` para `9,8 GB`).

**Segunda rodada, na mesma noite (itens escolhidos pelo operador)**: de `87,1 GB`, medidos no início da rodada, para **`115,4 GB` livres (25%)**.

| Ação | Efeito |
| :--- | :---: |
| Android SDK, Android Studio e MIT App Inventor desinstalados (parados desde 2024) | `14,4 GB` |
| Hibernação desligada (`powercfg /h off`) | `6,3 GB` |
| 20 pastas temporárias órfãs em `.vscode\extensions` | `3,2 GB` |
| Backup local antigo do Antigravity e instalador já usado em `Downloads` | `4,0 GB` |
| Logs antigos de instalação do Windows (`C:\Windows\Panther`) | `0,5 GB` |

**Roteiro pós-reinício (2026-12-04)**: com o Windows reiniciado e sem operação pendente, `saneamento-pos-reinicio.ps1` rodou em 9 min e saiu com código 0. O cache de download do Windows Update já estava vazio (21 itens removidos, ganho nulo) e a limpeza de componentes liberou `0,24 GB`. O disco ficou com **`102,4 GB` livres (22%)**, e não com os `115,4 GB` da véspera, porque o reinício recriou o `pagefile.sys` com `34,8 GB` (eram `25,2 GB`).

**Lições para a próxima vez**:

- Com a Inicialização Rápida ativa, "Desligar" não recria o arquivo de paginação; só "Reiniciar" devolve esse espaço. Com a hibernação desligada desde 2026-12-03, a Inicialização Rápida deixou de existir nesta máquina.
- Ao reabrir, o VS Code apaga sozinho as pastas listadas em `.vscode\extensions\.obsolete`. As pastas temporárias `.<GUID>` de instalações interrompidas ele não apaga: não constam em `extensions.json` e nunca são carregadas.
- O `--nocache` do instalador do Visual Studio só limpa o cache quando há operação real: `setup.exe modify --installPath <instância> --nocache --quiet` sem mudanças devolve 0 e não remove nada. Ficou gravado `KeepDownloadedPayloads=0` em `HKLM\SOFTWARE\Microsoft\VisualStudio\Setup`; pela documentação, os `8,5 GB` de `C:\ProgramData\Microsoft\VisualStudio\Packages` saem na próxima atualização de cada instalação.
- `DISM /Online /Cleanup-Image /StartComponentCleanup` falha com `0x800f0806` enquanto houver atualização do Windows aguardando reinício.
- O espaço livre depois de um reinício varia com o `pagefile.sys`, que o Windows redimensiona sozinho: `44,6 GB` antes do saneamento, `25,2 GB` no reinício de 2026-12-03 e `34,8 GB` no de 2026-12-04. Ao comparar medições, desconte esse arquivo.
- O roteiro pós-reinício rende pouco. Em 2026-12-04 o cache de download já estava vazio depois do reinício que instalou a atualização pendente, e a limpeza de componentes devolveu `0,24 GB`. Vale como higiene, não como fonte de espaço.

**Como medir de novo** (cerca de 5 min para o `C:` inteiro):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File C:\Users\Eliez\.gemini\scripts\diskscan.ps1 -Root C: -OutFile $env:TEMP\diskscan-c.txt
```

**Como desfazer uma junção** (exemplo `C:\Drivers`): `cmd /c rmdir C:\Drivers` remove só a junção; depois mova a pasta de volta de `OneDrive\Artefatos_IDEs\Instaladores_Sistema\Drivers`.

**Pendências**: as que dependem de decisão do operador ou de terminal elevado estão na nota local de sessão `saneamento-disco-c-2026-12-03.md`, em `memories\session\` do workspace (fora do repositório). O roteiro pós-reinício rodou em 2026-12-04; não resta roteiro a executar.

---

## 6. Protocolo de Saneamento do `C:` (Como Repetir)

Roteiro seguido em 2026-12-03, escrito para ser repetido por qualquer agente ou IDE. A ordem é fixa: medir, classificar, agir do menos para o mais arriscado, conferir e registrar.

### 6.1 Regras que valem o tempo todo

1. Medir só por metadados (`diskscan.ps1`). Nunca ler conteúdo em pasta desidratada.
2. Sem pedir, só se limpa o que se recria sozinho e está com o dono parado. Todo o resto é decisão do operador, apresentada com tamanho, risco e se exige administrador.
3. Medir o espaço livre antes e depois de cada etapa e registrar o ganho de cada uma.
4. Antes de apagar uma árvore, confirmar que ela não é junção e que não há junção dentro (`cmd /c dir /AL /S /B <pasta>`). Apagar com `cmd /c rd /s /q`.
5. Antes de desinstalar, desligar as junções da pasta de dados do programa e religar depois (Seção 4, regra 8), conferindo o alvo no OneDrive antes e depois.
6. Se o Windows negar uma ação mesmo com administrador (ACL de proteção), parar e levar ao operador. Não trocar de conta nem alterar permissões por conta própria.
7. A varredura completa do `C:` e a limpeza de componentes do Windows ocupam o disco por vários minutos. Avisar o operador antes de rodá-las com serviços locais ativos: em 2026-12-04, uma automação local sensível a tempo de resposta falhou por timeout durante a varredura.

### 6.2 Fase 1: diagnóstico, sem alterar nada

| O que levantar | Como |
| :--- | :--- |
| Pastas e arquivos que pesam | `diskscan.ps1 -Root C: -MB -OutFile <relatório>`; olhar as pastas com 2 GB ou mais e a lista de maiores arquivos |
| Arquivos de sistema | `Get-ChildItem C:\ -Force -File` (`pagefile.sys`, `hiberfil.sys`), `Win32_PageFileUsage` e a data do último boot |
| OneDrive | seção `ONEDRIVE` do relatório (hidratado contra só na nuvem); junções com `(Get-Item <caminho> -Force).LinkType` e `.Target` |
| Reinício pendente | chaves `HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending` e `HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired` |

Classificar cada consumidor em uma destas categorias: recria sozinho; arquivável por junção (parado, com poucos arquivos grandes); desidratável (já está no OneDrive); programa a desinstalar; sistema (exige administrador); não tocar.

### 6.3 Fase 2: ações sem administrador

1. Desidratar o OneDrive: `dehydrate-onedrive-geral.ps1 -OlderThanDays 14 -MinKB 1024 -Apply` (sem `-Apply`, só simula).
2. Limpar caches que se recriam: `npm cache clean --force` (preservar `_npx` com servidores MCP rodando), `%APPDATA%\Code\CachedExtensionVSIXs` com mais de 1 dia, `%USERPROFILE%\.gradle\caches` se estiver parado e snapshots de inicialização rápida de emuladores.
3. Extensões do VS Code: as pastas listadas em `.obsolete` saem sozinhas ao reabrir. As pastas `.<GUID>` são órfãs quando têm mais de 1 dia e não constam em `extensions.json`; conferir o hash de `extensions.json` antes e depois de apagar.
4. Arquivar por junção o que está parado: conferir que nenhum serviço, driver ou processo usa o caminho, mover para `OneDrive\Artefatos_IDEs\<grupo>`, criar o `mklink /J` e acrescentar a linha na Seção 2. O espaço volta quando o upload termina.
5. Reiniciar o Windows para recriar o `pagefile.sys` e deixar o VS Code remover as extensões antigas.

### 6.4 Fase 3: itens que dependem do operador

Apresentar uma lista de múltipla escolha, em ordem de ganho por risco, com o tamanho de cada item e a marca dos que exigem administrador. Deixar pré-marcado só o que não tem risco. Executar apenas o que foi marcado, no escopo descrito.

Antes de executar, levantar os fatos de cada item:

- entrada de desinstalação no registro e tipo do desinstalador;
- processos em uso, variáveis de ambiente e projetos ativos que dependem do programa;
- junções dentro das árvores a apagar;
- linha de base dos alvos no OneDrive, com `diskscan.ps1 -Root <alvo> -MaxDepth 1 -MinDirMB 0 -MB` (MB na nuvem e número de arquivos);
- ACL das pastas protegidas.

### 6.5 Fase 4: execução com administrador

1. Escrever um roteiro único, só com caracteres ASCII (o Windows PowerShell 5.1 lê arquivo sem BOM como ANSI), com log por etapa, ganho medido por etapa e tempo limite para cada processo externo.
2. Validar a sintaxe sem executar: `[System.Management.Automation.Language.Parser]::ParseFile(<roteiro>, [ref]$tokens, [ref]$errors)`.
3. Iniciar com `Start-Process powershell -Verb RunAs -ArgumentList '-NoProfile -ExecutionPolicy Bypass -File <roteiro>'` e acompanhar pelo log. O operador aprova uma vez.

| Item | Comando ou regra | Observado em 2026-12-03 |
| :--- | :--- | :--- |
| Hibernação | `powercfg /h off` | removeu o `hiberfil.sys` na hora (`6,3 GB`) |
| Desinstalador NSIS | `uninstall.exe /S _?=<pasta>`; apagar a sobra só se sair com código 0 | Android Studio e MIT App Inventor, cerca de 3 s cada |
| Logs de instalação | `C:\Windows\Panther`, com mais de 30 dias: `*.log`, `*.etl`, `MigLog.xml` e `*_APPRAISER_*` | 41 arquivos apagados |
| Cache do Visual Studio | gravar `KeepDownloadedPayloads=0` em `HKLM\SOFTWARE\Microsoft\VisualStudio\Setup` | `modify --nocache` sem mudanças devolveu 0 e não limpou; os pacotes devem sair na próxima atualização |
| Componentes do Windows | `DISM /Online /Cleanup-Image /StartComponentCleanup` | falhou com `0x800f0806` por reinício pendente; em 2026-12-04, após reiniciar, concluiu em 9 min e liberou `0,24 GB` |
| Cache do Windows Update | parar `wuauserv` e `bits`, esvaziar `C:\Windows\SoftwareDistribution\Download` e religar os serviços | executado em 2026-12-04 pelo roteiro pós-reinício: 21 itens removidos, ganho nulo (o cache de `1,75 GB` já estava vazio depois do reinício) |
| Logs do antivírus | protegidos por ACL até contra administrador | exclusão negada nos 156 arquivos; mantidos por decisão do operador |

### 6.6 Fase 5: conferência

Conferir o espaço livre, `pagefile.sys` e `hiberfil.sys`, a saída de `powercfg /a`, as junções (tipo e alvo corretos, com o alvo no OneDrive igual à linha de base), o hash de `extensions.json` e as sobras do que foi desinstalado (pasta do programa, atalhos no Menu Iniciar e entrada de desinstalação). Por fim, rodar a varredura completa de novo e guardá-la como linha de base. A linha de base vigente é a de 2026-12-04, feita depois do roteiro pós-reinício: `registros\diskscan-c-2026-12-04-linha-de-base.txt` (`101,3 GB` livres).

### 6.7 Fase 6: registro

Nesta ordem: nota de sessão, este documento, `_ESTADO-ATUAL.md` e seu espelho, estado do workspace, os quatro resumos listados no cabeçalho, commit e push. Pendência anotada em mais de um lugar leva a instrução de removê-la quando for resolvida.

### 6.8 Ferramentas e registros

| Arquivo em `C:\Users\Eliez\.gemini\scripts\` | Papel |
| :--- | :--- |
| `diskscan.ps1` | medição só por metadados |
| `dehydrate-onedrive-geral.ps1` | desidratação geral do OneDrive |
| `saneamento-pos-reinicio.ps1` | cache do Windows Update e limpeza de componentes, depois de reiniciar |
| `registros\saneamento-elevado-2026-12-03.ps1` e `registros\saneamento-elevado-2-2026-12-03.ps1` | roteiros elevados que rodaram, com guarda contra execução acidental; servem de modelo para as funções auxiliares |
| `registros\saneamento-elevado-2026-12-03.log`, `registros\saneamento-elevado-2-2026-12-03.log` e `registros\diskscan-c-2026-12-03-pos-reinicio.txt` | logs dessas execuções e a varredura feita após o reinício de 2026-12-03 |
| `registros\saneamento-pos-reinicio-2026-12-04.log` e `registros\diskscan-c-2026-12-04-linha-de-base.txt` | log do roteiro pós-reinício e a varredura final de 2026-12-04, que é a linha de base para a próxima medição |
