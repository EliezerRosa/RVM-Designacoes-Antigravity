import { spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const minute = 60000;
const dir = "graphify-out/cache/rvm-audit";
const state = "graphify-out/.rvm-watch.json";
const saved = dir + "/alert-state.json";

export function alerts(watch, events, previous, now) {
  const issues = {};
  if (!watch) issues.inativo = "Monitor inativo. Confira npm run graphify:status.";
  if (watch?.failures >= 3) issues.falhas = "Três ou mais atualizações consecutivas falharam.";
  if (watch?.dirtySince && now - watch.dirtySince >= 15 * minute)
    issues.atraso = "Há alterações sem sincronização há pelo menos 15 minutos.";
  const agents = new Map();
  for (const e of events) {
    const age = now - Date.parse(e.at);
    if (!(age >= 0 && age <= 60 * minute) || !["bloqueada","liberada","excecao"].includes(e.action)) continue;
    const key = String(e.actor).slice(0, 8);
    if (!agents.has(key)) agents.set(key, { total: 0, ok: 0, blocked: 0 });
    const a = agents.get(key);
    a.total++;
    if (e.action === "liberada") a.ok++;
    if (e.action === "bloqueada" && age <= 10 * minute) a.blocked++;
  }
  for (const [key, a] of agents) {
    if (a.total >= 10 && a.ok / a.total < 0.8)
      issues["taxa-" + key] = "Agente " + key + " abaixo de 80% de conformidade na última hora.";
    if (a.blocked >= 3) issues["repeticao-" + key] = "Agente " + key + " com três ou mais bloqueios em dez minutos.";
  }
  const critical = ["inativo", "falhas", "atraso"].some(k => issues[k]);
  if (previous.critical && watch?.status === "ready" && !critical)
    issues.recuperado = "Monitor recuperado e mapa sincronizado.";
  const sent = { ...previous.sent };
  const messages = [];
  for (const [key, message] of Object.entries(issues)) {
    if (previous.active?.includes(key) || (sent[key] && now - sent[key] < 30 * minute)) continue;
    messages.push(message);
    sent[key] = now;
  }
  return { messages, next: { active: Object.keys(issues), sent,
    critical: critical || Boolean(previous.critical && watch?.status !== "ready") } };
}

function notify(message) {
  const script = String.raw`
$ErrorActionPreference = 'Stop'
[Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime] | Out-Null
[Windows.UI.Notifications.ToastNotification,Windows.UI.Notifications,ContentType=WindowsRuntime] | Out-Null
$xml = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent(0x04)
$xml.GetElementsByTagName('text').Item(0).InnerText = $env:RVM_ALERT
$toast = [Windows.UI.Notifications.ToastNotification]::new($xml)
$id = (Get-StartApps | Where-Object { $_.Name -eq 'Windows PowerShell' } | Select-Object -First 1).AppID
if (!$id) { throw "PowerShell AppID ausente" }
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($id).Show($toast)
`;
  const result = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
    windowsHide: true, timeout: 20000, env: { ...process.env, RVM_ALERT: "RVM Graphify — " + message },
  });
  return result.status === 0;
}

function read(path, fallback) {
  try { return readFileSync(path, "utf8"); } catch (error) {
    if (error.code === "ENOENT") return fallback;
    throw error;
  }
}

export function check() {
  mkdirSync(dir, { recursive: true });
  const now = Date.now();
  let watch;
  try {
    const info = JSON.parse(readFileSync(state, "utf8"));
    if (info.pid > 0 && now - statSync(state).mtimeMs < 90000) {
      process.kill(info.pid, 0);
      watch = info;
    }
  } catch { /* Sem sinal de vida. */ }
  const events = read(dir + "/events.jsonl", "").split("\n").flatMap(line => {
    try { return [JSON.parse(line)]; } catch { return []; }
  });
  const previous = JSON.parse(read(saved, "{}"));
  const { messages, next } = alerts(watch, events, previous, now);
  if (messages.length) {
    const delivered = notify(messages.join(" "));
    appendFileSync(dir + "/alerts.jsonl", JSON.stringify({ at: new Date(), messages, delivered }) + "\n");
    if (!delivered) process.exitCode = 1;
  }
  writeFileSync(saved, JSON.stringify(next));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--test")) {
    if (!notify("Teste de notificações locais.")) throw new Error("Falha ao enviar notificação.");
  } else check();
}
