# Arquitetura de Armazenamento, Junções NTFS & OneDrive (1 TB) — Governança Multi-IDE

> **Data de Implantação**: 2026-11-05  
> **Última extensão**: 2026-12-03 — saneamento amplo do `C:`, novas junções e desidratação geral do OneDrive (Seção 5).  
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

**Lições para a próxima vez**:

- Com a Inicialização Rápida ativa, "Desligar" não recria o arquivo de paginação; só "Reiniciar" devolve esse espaço. Com a hibernação desligada desde 2026-12-03, a Inicialização Rápida deixou de existir nesta máquina.
- Ao reabrir, o VS Code apaga sozinho as pastas listadas em `.vscode\extensions\.obsolete`. As pastas temporárias `.<GUID>` de instalações interrompidas ele não apaga: não constam em `extensions.json` e nunca são carregadas.
- O `--nocache` do instalador do Visual Studio só limpa o cache quando há operação real: `setup.exe modify --installPath <instância> --nocache --quiet` sem mudanças devolve 0 e não remove nada. Ficou gravado `KeepDownloadedPayloads=0` em `HKLM\SOFTWARE\Microsoft\VisualStudio\Setup`; pela documentação, os `8,5 GB` de `C:\ProgramData\Microsoft\VisualStudio\Packages` saem na próxima atualização de cada instalação.
- `DISM /Online /Cleanup-Image /StartComponentCleanup` falha com `0x800f0806` enquanto houver atualização do Windows aguardando reinício.

**Como medir de novo** (cerca de 5 min para o `C:` inteiro):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File C:\Users\Eliez\.gemini\scripts\diskscan.ps1 -Root C: -OutFile $env:TEMP\diskscan-c.txt
```

**Como desfazer uma junção** (exemplo `C:\Drivers`): `cmd /c rmdir C:\Drivers` remove só a junção; depois mova a pasta de volta de `OneDrive\Artefatos_IDEs\Instaladores_Sistema\Drivers`.

**Pendências**: as que dependem de decisão do operador ou de terminal elevado estão na nota local de sessão `saneamento-disco-c-2026-12-03.md`, em `memories\session\` do workspace (fora do repositório). Depois do próximo reinício, rodar em terminal elevado `C:\Users\Eliez\.gemini\scripts\saneamento-pos-reinicio.ps1` (cache de download do Windows Update e limpeza de componentes).
