// Instalação explícita por clone. Nenhum script de login é lido da branch ativa.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";

const operation = process.argv[2];
if (process.platform !== "win32" || !["install", "remove"].includes(operation)) {
  console.error("Use install ou remove no Windows. Nos outros sistemas, use npm run graphify:watch.");
  process.exit(1);
}
const root = realpathSync(".");
const id = createHash("sha256").update(root.toLowerCase()).digest("hex").slice(0, 12);
const script = String.raw`
$ErrorActionPreference = "Stop"
$root = $env:RVM_GRAPH_ROOT
$name = $env:RVM_GRAPH_TASK
$owner = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$description = "RVM Graphify - $root - $owner"
$alertName = $name + '-Alertas'
$alertTask = Get-ScheduledTask -TaskPath '\' -TaskName $alertName -ErrorAction SilentlyContinue
if ($alertTask -and $alertTask.Description -ne $description) { throw "Tarefa de alertas pertence a outro projeto." }
$task = Get-ScheduledTask -TaskPath '\' -TaskName $name -ErrorAction SilentlyContinue
if ($task -and $task.Description -ne $description) { throw "Tarefa existente de outro projeto ou usuario." }
$watchPath = Join-Path $root '.git\rvm-graphify\graphify-watch.mjs'
function Stop-RvmGraphifyMonitor {
  Stop-ScheduledTask -InputObject $task
  # O filho iniciado com Start-Process pode sobreviver ao supervisor.
  $prefix = '"' + $env:RVM_GRAPH_NODE + '" "' + $watchPath + '" --background "'
  foreach ($child in Get-CimInstance Win32_Process -Filter "Name='node.exe'") {
    if (!$child.CommandLine -or !$child.CommandLine.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) { continue }
    if ($child.ExecutablePath -ne $env:RVM_GRAPH_NODE) { continue }
    $proc = Get-Process -Id $child.ProcessId -ErrorAction SilentlyContinue
    if (!$proc -or [Math]::Abs(($proc.StartTime - $child.CreationDate).TotalSeconds) -gt 1) { continue }
    Stop-Process -InputObject $proc -ErrorAction Stop
    if (!$proc.WaitForExit(5000)) { throw "O monitor antigo ainda esta ativo." }
  }
}
if ($env:RVM_GRAPH_OP -eq 'remove') {
  if ($alertTask) { Unregister-ScheduledTask -InputObject $alertTask -Confirm:$false }
  if ($task) {
    Stop-RvmGraphifyMonitor
    Unregister-ScheduledTask -InputObject $task -Confirm:$false
  }
  Write-Output "Monitor desinstalado. $name"
  exit 0
}
$binary = (Get-Command graphify.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
$git = Get-Item -LiteralPath (Join-Path $root '.git') -Force
if (!$git.PSIsContainer -or $git.LinkType) { throw "Use o clone principal do RVM." }
$dir = Join-Path $git.FullName 'rvm-graphify'
if (!(Test-Path -LiteralPath $dir)) { [void][IO.Directory]::CreateDirectory($dir) }
if ((Get-Item -LiteralPath $dir -Force).LinkType) { throw "Pasta de destino invalida." }
foreach ($file in 'graphify.mjs', 'graphify-watch.mjs', 'graphify-tasks.mjs', 'graphify-alerts.mjs') {
  $src = Join-Path (Join-Path $root 'scripts') $file
  $dst = Join-Path $dir $file
  if ((Test-Path -LiteralPath $dst) -and (Get-Item -LiteralPath $dst -Force).LinkType) { throw "Destino vinculado." }
  Copy-Item -LiteralPath $src -Destination $dst -Force
}
# O Agendador abre um terminal para um executavel de console interativo.
# Inicie o Node sem janela e mantenha o processo supervisor ligado a tarefa.
$shell = Join-Path $PSHOME 'powershell.exe'
$watch = Join-Path $dir 'graphify-watch.mjs'
function ConvertTo-RvmLiteral([string]$value) {
  return "'" + [System.Management.Automation.Language.CodeGeneration]::EscapeSingleQuotedStringContent($value) + "'"
}
$launch = '$ErrorActionPreference = ''Stop''; $q = [char]34; $argsNode = $q + ' + (ConvertTo-RvmLiteral $watch) +
  ' + $q + '' --background '' + $q + ' + (ConvertTo-RvmLiteral $binary) + ' + $q; ' +
  '$monitor = Start-Process -WindowStyle Hidden -Wait -PassThru -FilePath ' + (ConvertTo-RvmLiteral $env:RVM_GRAPH_NODE) +
  ' -ArgumentList $argsNode -WorkingDirectory (Get-Location).Path; exit $monitor.ExitCode'
$arguments = '-NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -Command "' + $launch + '"'
$action = New-ScheduledTaskAction -Execute $shell -Argument $arguments -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $owner
$principal = New-ScheduledTaskPrincipal -UserId $owner -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
if ($task) { Stop-RvmGraphifyMonitor }
Register-ScheduledTask -TaskName $name -Description $description -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
$started = Get-Date
Start-ScheduledTask -TaskName $name
$alertScript = Join-Path $dir 'graphify-alerts.mjs'
$alertLaunch = '& ' + (ConvertTo-RvmLiteral $env:RVM_GRAPH_NODE) + ' ' + (ConvertTo-RvmLiteral $alertScript) + '; exit $LASTEXITCODE'
$alertArgs = '-NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -Command "' + $alertLaunch + '"'
$alertAction = New-ScheduledTaskAction -Execute $shell -Argument $alertArgs -WorkingDirectory $root
$periodic = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 1)
$alertSettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Seconds 55)
Register-ScheduledTask -TaskName $alertName -Description $description -Action $alertAction -Trigger $periodic -Principal $principal -Settings $alertSettings -Force | Out-Null
$statePath = Join-Path $root 'graphify-out\.rvm-watch.json'
for ($i = 0; $i -lt 60; $i++) {
  Start-Sleep -Milliseconds 500
  if (!(Test-Path -LiteralPath $statePath)) { continue }
  try { $state = Get-Content -Raw -LiteralPath $statePath | ConvertFrom-Json } catch { continue }
  if ($state.mode -eq 'background' -and $state.pid -gt 0 -and (Get-Process -Id $state.pid -ErrorAction SilentlyContinue).StartTime -ge $started) {
    Write-Output "Monitor em segundo plano para a sessao atual e os proximos logins. $name"
    exit 0
  }
}
throw "A tarefa foi registrada mas o monitor nao confirmou o inicio. Consulte npm run graphify:status."
`;
const result = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
  windowsHide: true,
  stdio: "inherit",
  env: {
    ...process.env, RVM_GRAPH_ROOT: root, RVM_GRAPH_TASK: "RVM-Graphify-" + id,
    RVM_GRAPH_NODE: process.execPath, RVM_GRAPH_OP: operation,
  },
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
