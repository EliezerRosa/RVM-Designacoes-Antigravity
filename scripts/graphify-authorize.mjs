import { spawnSync } from "node:child_process";
import { authorize } from "./graphify-audit.mjs";

const [id, file, evidence] = process.argv.slice(2);
const accepted = authorize(process.cwd(), id, file, evidence, message => {
  const result = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
    "$answer = (New-Object -ComObject WScript.Shell).Popup($env:RVM_CONFIRM,90,'RVM Graphify',292); if ($answer -ne 6) { exit 1 }"],
  { windowsHide: true, timeout: 95000, env: { ...process.env, RVM_CONFIRM: message } });
  return result.status === 0;
});
console.log(accepted ? "Uma leitura autorizada." : "Leitura recusada ou confirmação indisponível.");
if (!accepted) process.exitCode = 1;
