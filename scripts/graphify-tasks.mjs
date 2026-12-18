import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const normalize = s => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const code = /\.(?:[cm]?[jt]sx?|sql|py|css|sh|ps1)$/i;
const docs = /^(?:_ESTADO-ATUAL\.md|AGENTS\.md|(?:memories|docs|\.agents)\/.*\.md)$/i;
export const isTaskSource = file => docs.test(file.replaceAll("\\", "/"));

export function extractTasks(path, text) {
  const tasks = [];
  let fence = false;
  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    if (!code.test(path) && /^\s*(?:~~~|```)/.test(raw)) { fence = !fence; continue; }
    if (fence) continue;
    const item = { id: path + ":" + (index + 1), source_file: path, status: "revisar", files: [], depends: [] };
    if (code.test(path)) {
      const match = raw.match(/^\s*(?:\/\/|\/\*+|\*|--|#)\s*(TODO|FIXME|HACK)\b[:\s-]*(.+)/);
      if (!match) continue;
      item.title = match[1] + " " + match[2];
      item.files = [path];
    } else {
      const wave = raw.match(/^\|\s*\*\*([UF]\d+) — (.+?)\*\*\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|$/);
      const box = raw.match(/^\s*[-*] \[([ xX])\]\s+(.+)/);
      const tag = raw.match(/^\s*(?:[-*] )?(PENDENTE|BLOQUEAD[OA]|CONCLU[IÍ]D[AO]|DECIS[ÃA]O|PR[ÓO]XIMA ETAPA):\s*(.+)/i);
      if (wave) {
        item.title = wave[1] + " — " + wave[2];
        const [targets, details] = wave[1].startsWith("F") ? [wave[4], wave[3]] : [wave[3], wave[4]];
        item.status = /✅.*CONCLU/i.test(details) ? "concluida" : /opcional/i.test(wave[2]) ? "opcional" : "pendente";
        item.key = wave[1];
        item.files = [...targets.matchAll(/`(src\/[^ `]+)`/g)].map(m => m[1]);
        item.criteria = wave[5].split(" | ")[0];
        item.details = details.slice(0, 500);
      } else if (box || tag) {
        const [title, ...fields] = (box ?? tag)[2].split(/\s+\|\s+/);
        item.title = title;
        const state = tag && normalize(tag[1]);
        if (box && box[1] !== " ") item.status = "concluida";
        if (state) item.status = state.startsWith("bloque") ? "bloqueada" : state.startsWith("conclu") ? "concluida" : state === "proxima etapa" ? "proxima" : state;
        for (const field of fields) {
          const [key, ...rest] = field.split("=");
          const value = rest.join("=").trim();
          if (!value) continue;
          if (key === "id") item.key = value;
          if (key === "prioridade") item.priority = value;
          if (key === "depende") item.depends = value.split(/,\s*/);
          if (key === "arquivos") item.files = value.split(/,\s*/);
          if (key === "aceite") item.criteria = value;
        }
      } else continue;
    }
    tasks.push(item);
  }
  return tasks;
}

export function buildTasks() {
  const paths = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
    encoding: "utf8", windowsHide: true, maxBuffer: 16 * 1024 * 1024,
  }).split("\0");
  const tasks = [];
  let plan, next;
  for (const path of paths) {
    if (path === "memories/repo/_ESTADO-ATUAL.md" || (!docs.test(path) &&
        !(/^(src|scripts|api|backend|database|supabase|tests)\//.test(path) && code.test(path)))) continue;
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat?.isFile() || stat.size > 4000000) continue;
    const text = readFileSync(path, "utf8");
    if (path === "_ESTADO-ATUAL.md") {
      const current = text.match(/Próxima etapa do Plano Mestre.*?Onda ([UF]\d+).*?\]\((memories\/repo\/[^)]+)\)/i);
      next = current?.[1];
      plan = current?.[2];
    }
    tasks.push(...extractTasks(path, text));
  }
  const links = [];
  const graph = JSON.parse(readFileSync("graphify-out/graph.json", "utf8"));
  const files = new Set(graph.nodes.map(n => n.source_file?.replaceAll("\\", "/")).filter(Boolean));
  const keys = new Map(tasks.filter(t => t.key).map(t => [t.key, t.id]));
  for (const t of tasks) {
    if (t.source_file === plan && t.title.startsWith(next + " —") && t.status === "pendente") t.status = "proxima";
    for (const dep of t.depends) links.push({ source: t.id, target: keys.get(dep) ?? dep, relation: "depende" });
    for (const path of t.files) {
      const targets = path.endsWith("/") ? [...files].filter(f => f.startsWith(path)) : [path];
      for (const file of targets) links.push({ source: t.id, target: file, relation: "arquivo", indexed: files.has(file) });
    }
  }
  const order = ["proxima", "bloqueada", "pendente", "opcional", "revisar", "decisao", "concluida"];
  tasks.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) ||
    (a.priority ?? "zz").localeCompare(b.priority ?? "zz") || a.id.localeCompare(b.id));
  const data = { nodes: tasks, links };
  const file = "graphify-out/pendencias.json";
  const tmp = file + "." + process.pid + ".tmp";
  writeFileSync(tmp, JSON.stringify(data, null, 2));
  renameSync(tmp, file);
  return data;
}

export function filterTasks(nodes, terms) {
  const words = normalize(terms.join(" ")).split(/\s+/).filter(Boolean);
  const statuses = new Set(["proxima", "bloqueada", "pendente", "opcional", "revisar", "decisao", "concluida"]);
  return nodes.filter(t => words.every(w => {
    if (statuses.has(w)) return w === t.status;
    if (/^[uf]\d+$/.test(w)) return t.key?.toLowerCase() === w;
    return normalize(Object.values(t).join(" ")).includes(w);
  }));
}

export function queryTasks(terms) {
  const matches = filterTasks(buildTasks().nodes, terms);
  console.log("Resultados locais", matches.length, "· limite de exibição 10");
  for (const t of matches.slice(0, 10)) {
    console.log("[" + [t.status, t.priority, t.key && !t.title.startsWith(t.key + " —") && t.key].filter(Boolean).join(" ") + "] " + t.title.slice(0, 160) + " (" + t.id + ")");
    if (t.files.length) console.log("  Arquivos", t.files.join(", "));
    if (t.depends.length) console.log("  Depende de", t.depends.join(", "));
    if (t.criteria) console.log("  Aceite", t.criteria);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  queryTasks(process.argv.slice(2));
}
