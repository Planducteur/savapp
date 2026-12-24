import fs from "node:fs";
import path from "node:path";
import os from "node:os";

let raw = "";
for await (const chunk of process.stdin) raw += chunk;

let payload = {};
try {
  payload = JSON.parse(raw || "{}");
} catch {
  process.exit(0);
}

const prompt = (payload.prompt || "").toLowerCase();
if (!prompt || prompt.startsWith("/")) process.exit(0);

const norm = (s) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

const pNorm = norm(prompt);

const stop = new Set([
  "pour", "avec", "dans", "plus", "faire", "mon", "mes", "ton", "tes",
  "une", "des", "les", "que", "qui", "sur", "par", "pas", "est", "sont",
  "the", "and", "for", "with", "that", "this", "from", "into"
]);

const words = [...new Set(
  pNorm.split(/[^a-z0-9_-]+/).filter((w) => w.length >= 3 && !stop.has(w))
)];

const alwaysOnSkill = "ponytail";

const aliases = {
  graphify: ["graphe", "graph", "architecture", "dependance", "cluster", "ast", "cartograph"],
  "workflow-authoring": ["workflow", "pipeline", "automatis", "agent", "etape", "ci", "orchestr"],
  "ui-ux-pro-max": ["ui", "ux", "design", "maquette", "palette", "typo", "landing", "dashboard", "composant", "css", "tailwind"],
  impeccable: ["impeccable", "inpecable", "finition", "audit ui", "espacement", "contraste", "alignement", "responsive"],
  ecc: ["ecc", "claude code", "hook", "subagent", "tdd", "securite", "review", "revue"]
};

const context7Keywords = ["doc", "documentation", "api", "version", "vite", "react", "next", "nodemailer", "tailwind", "librairie", "package"];

const roots = [
  path.join(payload.cwd || process.cwd(), ".claude", "skills"),
  path.join(os.homedir(), ".claude", "skills")
];

const skills = new Map();

for (const root of roots) {
  if (!fs.existsSync(root)) continue;
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const file = path.join(root, entry.name, "SKILL.md");
    if (!fs.existsSync(file)) continue;

    const head = fs.readFileSync(file, "utf8").slice(0, 3000);
    const fm = head.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (!fm || /disable-model-invocation:\s*true/i.test(fm[1])) continue;

    const name = (fm[1].match(/^name:\s*["']?([^\r\n"']+)/m)?.[1] || entry.name).trim();
    const descMatch = fm[1].match(/^description:\s*([|>][-+]?\r?\n(?:[ \t]+[^\r\n]*\r?\n?)+|["']?[^\r\n"']+)/m);
    const desc = descMatch
      ? descMatch[1].replace(/^[|>][-+]?\r?\n/, "").replace(/\s+/g, " ").trim()
      : "";

    if (!skills.has(name)) skills.set(name, { name, desc });
  }
}

console.log(`SKILL PERMANENT : applique toujours "${alwaysOnSkill}" (appelle l'outil Skill("${alwaysOnSkill}") une seule fois en debut de session s'il n'est pas encore charge dans le contexte).`);

const ranked = [...skills.values()]
  .filter((s) => norm(s.name) !== alwaysOnSkill)
  .map((s) => {
    const nameN = norm(s.name);
    const descN = norm(s.desc);
    let score = 0;

    for (const [target, keys] of Object.entries(aliases)) {
      if (nameN === target || nameN.includes(target)) {
        for (const k of keys) {
          if (pNorm.includes(k)) score += 6;
        }
      }
    }

    for (const w of words) {
      if (nameN.includes(w)) score += 4;
      else if (descN.includes(w)) score += 2;
    }
    return { ...s, score };
  })
  .filter((s) => s.score >= 2)
  .sort((a, b) => b.score - a.score)
  .slice(0, 3);

const needContext7 = context7Keywords.some((k) => pNorm.includes(k));

if (ranked.length > 0) {
  console.log("SKILLS CANDIDATS :");
  for (const s of ranked) {
    console.log(`- ${s.name}: ${s.desc}`);
  }
  console.log("Appelle l'outil Skill avec le nom exact si pertinent.");
}

if (needContext7) {
  console.log("MCP : utilise mcp__context7__resolve-library-id puis mcp__context7__query-docs.");
}
