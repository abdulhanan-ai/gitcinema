"use strict";
/* GitCinema — turn a GitHub repo into an animated tree-growth video.
   100% frontend: GitHub Public REST API + Canvas + MediaRecorder.
   Idea/requirements: Abdul Hanan. Built with AI-assisted development. */

const DURATION = 16; // seconds of tree growth at 1x
const OUTRO = 2; // seconds the finished tree holds/breathes at the end (v1.2)
const TOTAL_DURATION = DURATION + OUTRO;
const MAX_NODES = 380;
const LABEL_FADE_SECS = 1.8; // file label lifetime after spawn/modify (v1.2)
const LABEL_COLLISION_PAD = 6; // px breathing room between label boxes
const BOTTOM_SAFE_EXTRA = 52; // extra px above the commit ticker (micro-polish)

const LANG_COLORS = {
  JavaScript: "#f7df1e", TypeScript: "#3178c6", HTML: "#ff7b3f", CSS: "#4da3ff",
  Dart: "#00d4ff", Python: "#3dff9e", Java: "#f89820", Kotlin: "#b07bff",
  Swift: "#ff5c39", "C++": "#ff4d8d", C: "#a8b8d8", "C#": "#9b4dff",
  Go: "#00c2d8", Rust: "#ff8a5c", PHP: "#8b9dff", Ruby: "#ff4d4d",
  Shell: "#a6ff7a", Vue: "#41d99a", SCSS: "#ff6bb5", JSON: "#ffd479",
  Markdown: "#c9d6f2", YAML: "#ff9e9e", XML: "#ffb86b", SQL: "#6be8ff",
  Gradle: "#7ee787", Dockerfile: "#58a6ff", Other: "#93a4c4"
};
const EXT_LANG = {
  js: "JavaScript", mjs: "JavaScript", cjs: "JavaScript", jsx: "JavaScript",
  ts: "TypeScript", tsx: "TypeScript", html: "HTML", htm: "HTML",
  css: "CSS", scss: "SCSS", sass: "SCSS", less: "CSS", dart: "Dart",
  py: "Python", java: "Java", kt: "Kotlin", kts: "Kotlin", swift: "Swift",
  cpp: "C++", cc: "C++", cxx: "C++", hpp: "C++", c: "C", h: "C", cs: "C#",
  go: "Go", rs: "Rust", php: "PHP", rb: "Ruby", sh: "Shell", bash: "Shell",
  vue: "Vue", json: "JSON", md: "Markdown", markdown: "Markdown",
  yml: "YAML", yaml: "YAML", xml: "XML", sql: "SQL", gradle: "Gradle"
};
const THEMES = {
  neon: {
    bg1: "#050914", bg2: "#0a1230", grid: "rgba(0,229,255,0.055)",
    edge: "rgba(88,166,255,0.5)", text: "#eaf6ff", muted: "rgba(180,205,240,0.75)",
    hudBg: "rgba(4,10,24,0.62)", hudLine: "rgba(0,229,255,0.35)",
    root: "#00e5ff", folder: "#7c5cff", glow: 16, font: "'Segoe UI', system-ui, sans-serif"
  },
  minimal: {
    bg1: "#0b0d10", bg2: "#14181d", grid: "rgba(255,255,255,0.035)",
    edge: "rgba(210,220,235,0.35)", text: "#f2f5f9", muted: "rgba(190,200,215,0.7)",
    hudBg: "rgba(10,12,15,0.6)", hudLine: "rgba(255,255,255,0.16)",
    root: "#ffffff", folder: "#c8d2e0", glow: 5, font: "'Segoe UI', system-ui, sans-serif"
  },
  retro: {
    bg1: "#021207", bg2: "#041f0d", grid: "rgba(61,255,158,0.06)",
    edge: "rgba(61,255,158,0.45)", text: "#baffd9", muted: "rgba(140,255,190,0.7)",
    hudBg: "rgba(2,18,7,0.68)", hudLine: "rgba(61,255,158,0.4)",
    root: "#3dff9e", folder: "#1fd67a", glow: 12, font: "'Consolas','Courier New',monospace"
  }
};

/* ---------- pure helpers (also unit-tested in Node) ---------- */

function parseRepoUrl(input) {
  if (!input) return null;
  let s = String(input).trim();
  s = s.replace(/^https?:\/\//i, "").replace(/^www\./i, "");
  s = s.replace(/^github\.com\//i, "");
  s = s.replace(/[?#].*$/, "").replace(/\/+$/, "").replace(/\.git$/i, "");
  const parts = s.split("/").filter(Boolean);
  if (parts.length < 2) return null;
  const owner = parts[0], repo = parts[1];
  if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo)) return null;
  return { owner, repo };
}

function languageForPath(path) {
  const name = path.split("/").pop().toLowerCase();
  if (name === "dockerfile") return "Dockerfile";
  if (name === "makefile") return "Shell";
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return "Other";
  return EXT_LANG[name.slice(dot + 1)] || "Other";
}
function colorForLanguage(lang) { return LANG_COLORS[lang] || LANG_COLORS.Other; }

function buildTree(files, rootName) {
  const root = { name: rootName, path: "", type: "root", depth: 0, children: [], parent: null };
  const byPath = new Map([["", root]]);
  const sorted = files.slice().sort((a, b) => a.path.localeCompare(b.path));
  for (const f of sorted) {
    const parts = f.path.split("/").filter(Boolean);
    let parent = root, cur = "";
    for (let i = 0; i < parts.length - 1; i++) {
      cur = cur ? cur + "/" + parts[i] : parts[i];
      if (!byPath.has(cur)) {
        const folder = { name: parts[i], path: cur, type: "folder", depth: i + 1, children: [], parent };
        byPath.set(cur, folder); parent.children.push(folder);
      }
      parent = byPath.get(cur);
    }
    parent.children.push({
      name: parts[parts.length - 1], path: f.path, type: "file",
      depth: parts.length, size: f.size || 0, lang: languageForPath(f.path),
      children: [], parent
    });
  }
  return root;
}

function countNodes(node) {
  let n = 1;
  for (const c of node.children) n += countNodes(c);
  return n;
}
function countFiles(node) {
  if (node.type === "file") return node.clusterCount || 1;
  let n = 0;
  for (const c of node.children) n += countFiles(c);
  return n;
}

/* Collapse deep folders into cluster nodes so big repos stay smooth. */
function collapseFolder(folder) {
  const hidden = countFiles(folder);
  const langs = {};
  (function tally(node) {
    if (node.type === "file") langs[node.lang] = (langs[node.lang] || 0) + (node.clusterCount || 1);
    node.children.forEach(tally);
  })(folder);
  folder.type = "file";
  folder.cluster = true;
  folder.clusterCount = hidden;
  folder.lang = Object.keys(langs).sort((a, b) => langs[b] - langs[a])[0] || "Other";
  folder.name = folder.name + "/ (" + hidden + " files)";
  folder.children = [];
}
function clusterTree(root, maxNodes) {
  let guard = 0;
  while (countNodes(root) > maxNodes && guard++ < 40) {
    // collapse every folder at the deepest level that still has children
    let maxDepth = 0;
    (function walk(node) {
      for (const c of node.children) {
        if (c.type === "folder" && c.children.length) {
          if (c.depth > maxDepth) maxDepth = c.depth;
          walk(c);
        }
      }
    })(root);
    if (!maxDepth) break;
    (function collapse(node) {
      for (const c of node.children.slice()) {
        if (c.type === "folder" && c.children.length) {
          if (c.depth === maxDepth) collapseFolder(c);
          else collapse(c);
        }
      }
    })(root);
  }
  // still too many (huge flat repo): group surplus root-level files into one cluster
  if (countNodes(root) > maxNodes) {
    const files = root.children.filter(c => c.type === "file" && !c.cluster);
    const excess = countNodes(root) - maxNodes;
    if (files.length > excess && excess > 0) {
      const grouped = files.slice(0, excess + 1);
      const langs = {};
      grouped.forEach(f => { langs[f.lang] = (langs[f.lang] || 0) + 1; });
      root.children = root.children.filter(c => !grouped.includes(c));
      root.children.push({
        name: "(" + grouped.length + " more files)", path: "__cluster__", type: "file",
        depth: 1, cluster: true, clusterCount: grouped.length, children: [], parent: root,
        lang: Object.keys(langs).sort((a, b) => langs[b] - langs[a])[0] || "Other", size: 0
      });
    }
  }
  return root;
}

/* Radial layout (v1.2): each subtree gets an angular wedge proportional to
   its leaf count, with a real gap between sibling branches (bigger at the
   top level) so branches separate instead of clumping in the middle.
   Ring spacing grows with depth because outer rings need more circumference. */
function leafWeight(node) {
  if (!node.children.length) return 1;
  return node.children.reduce((s, c) => s + leafWeight(c), 0);
}
function layoutTree(root) {
  const RING = 235;
  (function place(node, a0, a1) {
    node.angle = (a0 + a1) / 2;
    const r = node.depth * RING + 20 * node.depth * Math.max(0, node.depth - 1) / 2;
    node.x = Math.cos(node.angle) * r;
    node.y = Math.sin(node.angle) * r;
    if (!node.children.length) return;
    const weights = node.children.map(leafWeight);
    const total = weights.reduce((s, w) => s + w, 0);
    // gap between sibling wedges, as a fraction of the parent's wedge
    const gapFrac = node.depth === 0 ? 0.035 : 0.02;
    const usable = (a1 - a0) * (1 - gapFrac * Math.max(0, node.children.length - 1));
    const gap = (a1 - a0) * gapFrac;
    let cur = a0;
    node.children.forEach((child, i) => {
      const span = usable * weights[i] / total;
      place(child, cur, cur + span);
      cur += span + gap;
    });
  })(root, -Math.PI / 2, Math.PI * 1.5);
  root.x = 0; root.y = 0;
  relaxLayout(root);
  return root;
}

/* Gentle deterministic repulsion so neighbouring nodes keep breathing room.
   A spring back to the radial position preserves the tree structure;
   the root never moves. Runs once per load, O(n^2) with n <= MAX_NODES. */
function relaxLayout(root, iterations) {
  const nodes = [];
  (function walk(n) { nodes.push(n); n.children.forEach(walk); })(root);
  nodes.forEach(n => { n.homeX = n.x; n.homeY = n.y; });
  const iters = iterations == null ? 26 : iterations;
  for (let it = 0; it < iters; it++) {
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      if (a === root) continue;
      let fx = (a.homeX - a.x) * 0.045;
      let fy = (a.homeY - a.y) * 0.045;
      for (let j = 0; j < nodes.length; j++) {
        if (i === j) continue;
        const b = nodes[j];
        const dx = a.x - b.x, dy = a.y - b.y;
        const d2 = dx * dx + dy * dy;
        const minD = (a.type === "file" && b.type === "file") ? 74 : 96;
        if (d2 > minD * minD || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const push = (minD - d) / minD * 7;
        fx += dx / d * push;
        fy += dy / d * push;
      }
      a.x += Math.max(-14, Math.min(14, fx));
      a.y += Math.max(-14, Math.min(14, fy));
    }
  }
  root.x = 0; root.y = 0;
  return root;
}

/* Spawn schedule: root first, then breadth-ish order spread over the timeline.
   Commit i is "active" at progress i/(n-1); files appear along the way. */
function scheduleSpawns(root, commits) {
  const nodes = [];
  (function walk(node) { nodes.push(node); node.children.forEach(walk); })(root);
  const rest = nodes.filter(n => n !== root)
    .sort((a, b) => (a.depth - b.depth) || a.path.localeCompare(b.path));
  root.spawnAt = 0;
  const n = rest.length;
  rest.forEach((node, i) => {
    // ease: a little slower at the very start so the root moment lands
    const p = n <= 1 ? 0.5 : i / (n - 1);
    node.spawnAt = 0.03 + 0.9 * p;
  });
  return nodes;
}

function commitAtProgress(commits, progress) {
  if (!commits || !commits.length) return null;
  const idx = Math.min(commits.length - 1, Math.floor(progress * commits.length));
  return commits[idx];
}

function pickMimeType(isSupported) {
  const candidates = [
    'video/mp4;codecs="avc1.42E01E,mp4a.40.2"',
    "video/mp4",
    'video/webm;codecs="vp9,opus"',
    "video/webm"
  ];
  for (const c of candidates) { if (isSupported(c)) return c; }
  return "";
}

/* v1.1/v1.2: tuned so an export lands around 3–5 MB (crisp, fast to
   share) instead of the old 9 Mbps (~15 MB). 2.5 Mbps both aspects,
   inside the 2.5–3.5 Mbps crisp range even with the 2s outro hold. */
function pickVideoBitrate(aspect) {
  return 2500000;
}

function formatCount(n) {
  if (n == null || isNaN(n)) return "–";
  if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, "") + "M";
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "k";
  return String(n);
}

function truncate(s, max) {
  s = String(s || "").replace(/\s+/g, " ").trim();
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

/* ---------- v1.2 pure helpers ---------- */

/* Fit text into a pixel width using a measure function (ctx.measureText
   bound by the caller). No fixed character cutoff: binary-searches the
   longest prefix that fits with an ellipsis. */
function fitText(measure, text, maxWidth) {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  if (!s || maxWidth <= 0) return "";
  if (measure(s) <= maxWidth) return s;
  if (measure("…") > maxWidth) return "";
  let lo = 0, hi = s.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measure(s.slice(0, mid).trimEnd() + "…") <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return s.slice(0, lo).trimEnd() + "…";
}

/* Hide Boilerplate: repetitive scaffolding that steals the stage. */
const BOILERPLATE_DIRS = new Set([
  ".github", ".vscode", ".idea", "node_modules", "dist", "build"
]);
function isBoilerplatePath(path) {
  const parts = String(path || "").split("/").filter(Boolean);
  if (!parts.length) return false;
  const base = parts[parts.length - 1].toLowerCase();
  if (base === "package-lock.json" || base.endsWith(".lock")) return true;
  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i].toLowerCase();
    if (BOILERPLATE_DIRS.has(seg)) return true;
    if (/^(mipmap|drawable|values)-/.test(seg)) return true;
    if (seg === "gradle" && (parts[i + 1] || "").toLowerCase() === "wrapper") return true;
  }
  return false;
}
function filterBoilerplate(files) {
  return files.filter(f => !isBoilerplatePath(f.path));
}

/* Label collision: candidates carry a screen rect + priority
   (0 root, 1 active file, 2 folder/cluster). Higher priority wins;
   lower ones may nudge vertically before being skipped. The accepted
   set is guaranteed pairwise non-overlapping. */
function rectsOverlap(a, b, pad) {
  const p = pad || 0;
  return a.x < b.x + b.w + p && a.x + a.w + p > b.x &&
         a.y < b.y + b.h + p && a.y + a.h + p > b.y;
}
function pickLabels(candidates) {
  const sorted = candidates.slice().sort((a, b) =>
    (a.priority - b.priority) || ((b.alpha || 0) - (a.alpha || 0)));
  const accepted = [];
  for (const c of sorted) {
    const offsets = c.priority === 0 ? [0] : [0, -17, 17, -34, 34];
    for (const dy of offsets) {
      const rect = { x: c.x, y: c.y + dy, w: c.w, h: c.h };
      if (!accepted.some(a => rectsOverlap(rect, a.rect, LABEL_COLLISION_PAD))) {
        accepted.push(Object.assign({}, c, { dy, rect }));
        break;
      }
    }
  }
  return accepted;
}

/* File-label alpha from seconds since spawn/modify: quick fade-in,
   hold, smooth fade-out, gone after LABEL_FADE_SECS. */
function labelAlpha(ageSecs) {
  if (ageSecs < 0 || ageSecs > LABEL_FADE_SECS) return 0;
  if (ageSecs < 0.25) return ageSecs / 0.25;
  const fadeStart = LABEL_FADE_SECS - 0.65;
  if (ageSecs > fadeStart) return Math.max(0, 1 - (ageSecs - fadeStart) / 0.65);
  return 1;
}

/* A node exists on screen only from its spawn frame onward. Before
   that it must not draw a node, edge, pulse or label anywhere —
   not even a stray at the canvas edge at 00:00. */
function isSpawned(node, progress) {
  return !!node && typeof node.spawnAt === "number" && node.spawnAt <= progress;
}

/* Language-bar order: biggest share first, "Other" always last even
   when its share beats a named language. */
function sortedLanguageEntries(languages, limit) {
  const entries = Object.entries(languages || {})
    .filter(([, v]) => v > 0)
    .sort((a, b) => {
      if (a[0] === "Other") return 1;
      if (b[0] === "Other") return -1;
      return (b[1] - a[1]) || a[0].localeCompare(b[0]);
    });
  return limit ? entries.slice(0, limit) : entries;
}

function commitIndexAtProgress(commits, progress) {
  if (!commits || !commits.length) return -1;
  return Math.min(commits.length - 1, Math.floor(progress * commits.length));
}

/* Live HUD numbers at a scene progress (0..1 over the growth phase).
   Deterministic in progress, so scrubbing either way stays accurate. */
function sceneStatsAt(nodes, commits, progress) {
  let filesShown = 0, totalFiles = 0;
  const languages = {};
  for (const n of nodes) {
    if (n.type !== "file") continue;
    const count = n.clusterCount || 1;
    totalFiles += count;
    if (isSpawned(n, progress)) {
      filesShown += count;
      languages[n.lang] = (languages[n.lang] || 0) + count;
    }
  }
  const idx = commitIndexAtProgress(commits, progress);
  return {
    filesShown, totalFiles,
    commitShown: idx < 0 ? 0 : idx + 1,
    totalCommits: commits ? commits.length : 0,
    languages
  };
}

const EDIT_COMMIT_RE = /\b(fix|fixes|fixed|bug|bugfix|hotfix|update|updates|updated|refactor|polish|improve|improved|tweak|adjust|cleanup|clean|rename|patch|revert|docs?|readme|typo|style|format|lint)\b/i;

/* Plan edit-commit pulses: a commit pulses when its message sounds like
   an edit/fix OR when no new file spawns during its slice of the
   timeline (otherwise the canvas would sit dead). Target is a
   deterministic pick among files already spawned; root if none yet.
   No per-commit file data exists without extra API calls, so the
   target is a visualization choice, like spawn order itself. */
function planCommitPulses(nodes, commits, root) {
  const events = [];
  if (!commits || !commits.length) return events;
  const files = nodes.filter(n => n.type === "file");
  for (let i = 0; i < commits.length; i++) {
    const start = i / commits.length;
    const end = (i + 1) / commits.length;
    const spawnsHere = files.some(f => f.spawnAt >= start && f.spawnAt < end);
    const isEdit = EDIT_COMMIT_RE.test(commits[i].message || "");
    if (!isEdit && spawnsHere) continue;
    const spawned = files.filter(f => f.spawnAt <= end);
    let target = root;
    if (spawned.length) {
      let hash = 0;
      const seed = (commits[i].message || "") + "#" + i;
      for (let k = 0; k < seed.length; k++) hash = (hash * 31 + seed.charCodeAt(k)) >>> 0;
      target = spawned[hash % spawned.length];
    }
    events.push({ index: i, start, target, isEdit });
  }
  return events;
}

/* HUD geometry + camera safe area. Pure so both aspects are testable:
   nodes framed inside [left, W-right] x [topSafe, H-bottomSafe] can
   never touch the title panel, watermark, ticker or language bar. */
function hudLayout(W, H, portrait) {
  const m = portrait ? 30 : 36;
  const titleY = portrait ? 52 : m; // portrait: watermark gets its own top line
  const titleH = portrait ? 128 : 118;
  const barY = H - (portrait ? 118 : 96);
  const tickerY = barY - 58;
  return {
    m, titleY, titleH, barY, tickerY,
    topSafe: titleY + titleH + 16,
    // +52px over the old margin: lower nodes/labels (assets,
    // theme_controller.dart…) must never touch or clip behind the
    // commit ticker bar in either aspect.
    bottomSafe: H - tickerY + 14 + BOTTOM_SAFE_EXTRA,
    leftSafe: Math.round(W * 0.09),
    rightSafe: Math.round(W * 0.09)
  };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    parseRepoUrl, languageForPath, colorForLanguage, buildTree, clusterTree,
    layoutTree, scheduleSpawns, commitAtProgress, pickMimeType, pickVideoBitrate, formatCount,
    truncate, countNodes, countFiles, dataFromApi, DURATION, MAX_NODES,
    OUTRO, TOTAL_DURATION, LABEL_FADE_SECS, fitText, isBoilerplatePath,
    filterBoilerplate, rectsOverlap, pickLabels, labelAlpha,
    commitIndexAtProgress, sceneStatsAt, planCommitPulses, hudLayout,
    relaxLayout, leafWeight, isSpawned, sortedLanguageEntries,
    LABEL_COLLISION_PAD, BOTTOM_SAFE_EXTRA
  };
}

/* ---------- demo data (shown instantly, labelled as demo) ---------- */
const DEMO = {
  owner: "demo", name: "sample-project", fullName: "demo/sample-project",
  description: "Demo data so you can see the animation instantly. Load any public repo above.",
  stars: 128, forks: 14, isDemo: true,
  files: [
    ["README.md", 4200], ["LICENSE", 1100], ["index.html", 6800], ["style.css", 5400],
    ["app.js", 18900], ["src/main.js", 9200], ["src/router.js", 6100], ["src/api.js", 7400],
    ["src/utils/format.js", 2800], ["src/utils/validate.js", 3400], ["src/components/Header.js", 4600],
    ["src/components/Footer.js", 3100], ["src/components/Card.js", 5200], ["src/components/Modal.js", 5800],
    ["src/pages/Home.js", 8900], ["src/pages/About.js", 4300], ["src/pages/Contact.js", 3900],
    ["styles/theme.css", 2600], ["styles/layout.css", 4700], ["data/config.json", 900],
    ["data/messages.json", 1500], ["tests/app.test.js", 3600], ["tests/api.test.js", 4100],
    ["docs/guide.md", 7200], ["docs/faq.md", 3800], [".github/workflows/ci.yml", 800],
    ["package.json", 1200], ["assets/logo.svg", 2400]
  ].map(([path, size]) => ({ path, size })),
  commits: [
    ["Initial commit", "2026-11-02"], ["Add landing page and styles", "2026-11-05"],
    ["Build router and API layer", "2026-11-09"], ["Add header, footer and cards", "2026-11-14"],
    ["Home, About and Contact pages", "2026-11-20"], ["Theme and layout polish", "2026-11-27"],
    ["Add tests for app and API", "2026-12-03"], ["Docs: guide and FAQ", "2026-12-08"],
    ["CI workflow and final fixes", "2026-12-12"]
  ].map(([message, date]) => ({ message, date, author: "demo" })),
  languages: { JavaScript: 68400, CSS: 12700, HTML: 6800, Markdown: 15300, JSON: 3600, YAML: 800 }
};

/* ---------- app state ---------- */
const state = {
  data: null, root: null, nodes: [], commitEvents: [],
  progress: 0, playing: true, speed: 1, theme: "neon", aspect: "16:9",
  sound: false, hideBoilerplate: true, exporting: false, lastTs: null,
  frameDt: 1 / 60, snapCam: true,
  cam: { x: 0, y: 0, scale: 0.6 },
  audioCtx: null, audioMaster: null, lastBlip: 0
};

/* Scene progress: growth phase only. The last OUTRO seconds hold the
   finished tree, so scene progress pins at 1 while total progress
   keeps running to the end of the timeline. */
function sceneProgress() {
  return Math.min(1, state.progress * TOTAL_DURATION / DURATION);
}
function inOutro() {
  return state.progress * TOTAL_DURATION >= DURATION;
}

const $ = id => document.getElementById(id);
let canvas, ctx;

function setStatus(msg, kind) {
  const el = $("status");
  el.textContent = msg || "";
  el.className = "status" + (kind ? " " + kind : "");
}

/* ---------- GitHub API (few calls + cache) ---------- */
const CACHE_PREFIX = "gitcinema:";
const CACHE_TTL = 60 * 60 * 1000;

function cacheGet(key) {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const hit = JSON.parse(raw);
    if (Date.now() - hit.at > CACHE_TTL) return null;
    return hit.data;
  } catch (e) { return null; }
}
function cacheSet(key, data) {
  try { localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ at: Date.now(), data })); }
  catch (e) { /* storage full — caching is optional */ }
}

async function ghFetch(path, token) {
  const headers = { Accept: "application/vnd.github+json" };
  if (token) headers.Authorization = "Bearer " + token;
  const res = await fetch("https://api.github.com" + path, { headers });
  if (res.status === 404) throw new Error("Repo not found. Check the URL — it must be a public repository.");
  if (res.status === 401) throw new Error("GitHub rejected that token. Remove it or paste a valid read-only token.");
  if ((res.status === 403 || res.status === 429) && res.headers.get("x-ratelimit-remaining") === "0") {
    const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000;
    const when = reset ? new Date(reset).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "later";
    throw new Error("GitHub API rate limit reached (about 60 requests/hour without a token). It resets around " +
      when + ". Add a token below, drop the project folder, or try a sample you already loaded (cached).");
  }
  if (!res.ok) throw new Error("GitHub API error (" + res.status + "). Please try again in a moment.");
  return res.json();
}

function dataFromApi(owner, meta, tree, commitsRaw, languages) {
  const files = (tree.tree || [])
    .filter(t => t.type === "blob")
    .map(t => ({ path: t.path, size: t.size || 0 }));
  const commits = (Array.isArray(commitsRaw) ? commitsRaw : []).slice().reverse().map(c => ({
    message: (c.commit && c.commit.message || "").split("\n")[0],
    date: (c.commit && c.commit.author && c.commit.author.date || "").slice(0, 10),
    author: (c.commit && c.commit.author && c.commit.author.name) || ""
  }));
  return {
    owner, name: meta.name, fullName: meta.full_name,
    description: meta.description || "", stars: meta.stargazers_count,
    forks: meta.forks_count, files, commits, languages: languages || {},
    truncated: !!tree.truncated, isDemo: false
  };
}

async function loadFromGitHub(owner, repo) {
  const key = (owner + "/" + repo).toLowerCase();
  const cached = cacheGet(key);
  if (cached) return { data: cached, fromCache: true };
  const token = $("tokenInput").value.trim();
  const meta = await ghFetch("/repos/" + owner + "/" + repo, token);
  const branch = meta.default_branch || "HEAD";
  const [tree, commitsRaw, languages] = await Promise.all([
    ghFetch("/repos/" + owner + "/" + repo + "/git/trees/" + encodeURIComponent(branch) + "?recursive=1", token),
    ghFetch("/repos/" + owner + "/" + repo + "/commits?per_page=100", token).catch(() => []),
    ghFetch("/repos/" + owner + "/" + repo + "/languages", token).catch(() => ({}))
  ]);
  const data = dataFromApi(owner, meta, tree, commitsRaw, languages);
  if (!data.files.length) throw new Error("That repo looks empty — no files found on its default branch.");
  cacheSet(key, data);
  return { data, fromCache: false };
}

/* ---------- local folder ---------- */
const SKIP_DIRS = new Set([".git", "node_modules", ".idea", ".vscode", "__pycache__", "dist", "build", ".next", "vendor"]);
function filesFromList(fileList) {
  const out = [];
  let rootName = "local-project";
  for (const f of fileList) {
    const rel = f.webkitRelativePath || f.name;
    const parts = rel.split("/").filter(Boolean);
    if (parts.length > 1) rootName = parts[0];
    const inner = parts.length > 1 ? parts.slice(1) : parts;
    if (inner.some(p => SKIP_DIRS.has(p))) continue;
    if (inner.length) out.push({ path: inner.join("/"), size: f.size || 0 });
  }
  return { rootName, files: out };
}
function languagesFromFiles(files) {
  const langs = {};
  for (const f of files) {
    const lang = languageForPath(f.path);
    langs[lang] = (langs[lang] || 0) + Math.max(f.size, 200);
  }
  return langs;
}
async function readDroppedFolder(dataTransfer) {
  const items = Array.from(dataTransfer.items || [])
    .map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  if (!items.length) return null;
  const collected = [];
  async function walk(entry, prefix) {
    if (entry.isFile) {
      const file = await new Promise(res => entry.file(res, () => res(null)));
      if (file) collected.push({ path: prefix + entry.name, size: file.size });
    } else if (entry.isDirectory) {
      if (SKIP_DIRS.has(entry.name)) return;
      const reader = entry.createReader();
      let batch;
      do {
        batch = await new Promise(res => reader.readEntries(res, () => res([])));
        for (const child of batch) await walk(child, prefix + entry.name + "/");
      } while (batch.length);
    }
  }
  let rootName = "local-project";
  for (const entry of items) {
    if (entry.isDirectory) {
      rootName = entry.name;
      const reader = entry.createReader();
      let batch;
      do {
        batch = await new Promise(res => reader.readEntries(res, () => res([])));
        for (const child of batch) await walk(child, "");
      } while (batch.length);
    } else {
      await walk(entry, "");
    }
  }
  return { rootName, files: collected };
}

/* ---------- scene setup ---------- */
function setData(data) {
  state.data = data;
  state.progress = 0;
  state.playing = true;
  $("playBtn").textContent = "⏸ Pause";
  $("stageBadge").style.display = data.isDemo ? "" : "none";
  buildScene();
}

/* (Re)build the visible tree from already-loaded data. The Hide
   Boilerplate toggle calls this with cached data — zero API calls —
   and keeps the current playback position. */
function buildScene() {
  const data = state.data;
  let files = data.files;
  state.hiddenCount = 0;
  if (state.hideBoilerplate) {
    const filtered = filterBoilerplate(files);
    if (filtered.length) {
      state.hiddenCount = files.length - filtered.length;
      files = filtered;
    }
  }
  state.visibleFiles = files;
  const root = buildTree(files, data.name);
  clusterTree(root, MAX_NODES);
  layoutTree(root);
  state.root = root;
  state.nodes = scheduleSpawns(root, data.commits);
  state.commitEvents = planCommitPulses(state.nodes, data.commits, root);
  state.cam = { x: 0, y: 0, scale: 0.55 };
  state.snapCam = true;
  renderStats();
}

function renderStats() {
  const d = state.data;
  $("statsTitle").textContent = d.fullName || d.name;
  $("statsDesc").textContent = d.description || "";
  let folders = 0;
  (function walk(n) { if (n.type === "folder") folders++; n.children.forEach(walk); })(state.root);
  $("statFiles").textContent = formatCount(state.visibleFiles ? state.visibleFiles.length : d.files.length);
  $("statFolders").textContent = formatCount(folders);
  $("statCommits").textContent = formatCount(d.commits.length);
  $("statStars").textContent = d.stars == null ? "–" : formatCount(d.stars);
  const langs = Object.entries(d.languages || {}).filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1]).slice(0, 6);
  const total = langs.reduce((s, [, v]) => s + v, 0) || 1;
  $("langList").innerHTML = langs.map(([lang, bytes]) => {
    const pct = Math.round(bytes / total * 100);
    const color = colorForLanguage(lang);
    return '<div class="lang-row"><span class="lang-dot" style="background:' + color + '"></span>' +
      "<span>" + escapeHtml(lang) + "</span><span>" + pct + "%</span>" +
      '<div class="lang-bar"><div style="width:' + pct + "%;background:" + color + '"></div></div></div>';
  }).join("");
  const notes = [];
  if (d.truncated) notes.push("Very large repo: GitHub truncated the file list, so this shows part of the tree.");
  if (state.hiddenCount) notes.push(state.hiddenCount + " boilerplate files hidden (mipmap/drawable/values, .github, lock files…). Toggle Hide Boilerplate off to see the full tree.");
  if (state.nodes.length < (state.visibleFiles || d.files).length) notes.push("Deep folders are grouped into cluster nodes so the animation stays smooth.");
  if (d.local) notes.push("Local folder mode: files were read on this device only, nothing was uploaded.");
  $("statsNote").textContent = notes.join(" ");
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* ---------- rendering ---------- */
function nodeRadius(node) {
  if (node.type === "root") return 17;
  if (node.type === "folder") return 10;
  const base = 5 + Math.min(6, Math.log10((node.size || 200) + 10));
  return node.cluster ? base + 4 : base;
}
function nodeColor(node, theme) {
  if (node.type === "root") return theme.root;
  if (node.type === "folder") return theme.folder;
  return colorForLanguage(node.lang);
}
function easeOut(t) { return 1 - Math.pow(1 - t, 3); }

function draw(now) {
  const theme = THEMES[state.theme];
  const W = canvas.width, H = canvas.height;
  const portrait = state.aspect === "9:16";
  const sp = sceneProgress();
  const outro = inOutro();
  const hud = hudLayout(W, H, portrait);
  ctx.imageSmoothingEnabled = true;
  if ("imageSmoothingQuality" in ctx) ctx.imageSmoothingQuality = "high";
  try { ctx.textRendering = "optimizeLegibility"; } catch (e) { /* older canvas */ }

  // background
  const bg = ctx.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, Math.max(W, H) * 0.75);
  bg.addColorStop(0, theme.bg2); bg.addColorStop(1, theme.bg1);
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // grid
  ctx.strokeStyle = theme.grid; ctx.lineWidth = 1;
  const step = 64, ox = (W / 2 - state.cam.x * state.cam.scale) % step, oy = (H / 2 - state.cam.y * state.cam.scale) % step;
  ctx.beginPath();
  for (let x = ox; x < W; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
  for (let y = oy; y < H; y += step) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
  ctx.stroke();
  // vignette stars/dust
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  for (let i = 0; i < 70; i++) {
    const sx = (i * 197.3) % W, sy = (i * 311.7) % H;
    ctx.globalAlpha = 0.12 + 0.1 * Math.sin(now / 900 + i);
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.globalAlpha = 1;

  // --- auto-fit camera (v1.2): frame spawned nodes inside the HUD-safe
  // rectangle with smooth lerped zoom + pan. Snaps after load/scrub/
  // toggle/aspect changes so a jump can never leave nodes under the HUD.
  let minX = -70, maxX = 70, minY = -70, maxY = 70;
  for (const n of state.nodes) {
    if (isSpawned(n, sp)) {
      if (n.x < minX) minX = n.x; if (n.x > maxX) maxX = n.x;
      if (n.y < minY) minY = n.y; if (n.y > maxY) maxY = n.y;
    }
  }
  const margin = 46; // world units: node radius + label headroom
  const bw = Math.max(maxX - minX + margin * 2, 200);
  const bh = Math.max(maxY - minY + margin * 2, 200);
  const availW = W - hud.leftSafe - hud.rightSafe;
  const availH = H - hud.topSafe - hud.bottomSafe;
  const targetScale = Math.max(0.04, Math.min(availW / bw, availH / bh, 1.5));
  const targetX = (minX + maxX) / 2;
  const targetY = (minY + maxY) / 2;
  if (state.snapCam) {
    state.cam.scale = targetScale; state.cam.x = targetX; state.cam.y = targetY;
    state.snapCam = false;
  } else {
    const k = 1 - Math.exp(-state.frameDt * (state.exporting ? 4.2 : 3.2));
    state.cam.scale += (targetScale - state.cam.scale) * k;
    state.cam.x += (targetX - state.cam.x) * k;
    state.cam.y += (targetY - state.cam.y) * k;
  }
  // outro breathing: the finished tree gently pulses instead of freezing
  const breathe = outro ? 1 + 0.012 * Math.sin(now / 650) : 1;
  const effScale = state.cam.scale * breathe;
  const safeCx = (hud.leftSafe + (W - hud.rightSafe)) / 2;
  const safeCy = (hud.topSafe + (H - hud.bottomSafe)) / 2;
  const toScreen = n => ({
    x: safeCx + (n.x - state.cam.x) * effScale,
    y: safeCy + (n.y - state.cam.y) * effScale
  });

  // screen positions once per frame (edges, pulses, nodes, labels share them)
  for (const n of state.nodes) {
    if (!isSpawned(n, sp)) { n._sx = null; n._sy = null; n._age = 0; continue; }
    const p = toScreen(n);
    n._sx = p.x; n._sy = p.y;
    n._age = Math.min(1, (sp - n.spawnAt) / 0.035);
    n._r = nodeRadius(n) * (0.35 + 0.65 * easeOut(n._age)) *
      Math.max(0.55, Math.min(1.15, effScale)) *
      (outro ? 1 + 0.05 * Math.sin(now / 650 + n.depth) : 1);
  }

  // edges
  ctx.lineCap = "round";
  for (const n of state.nodes) {
    if (!n.parent || !isSpawned(n, sp) || !isSpawned(n.parent, sp) ||
        n._sx == null || n.parent._sx == null) continue;
    const mx = n.parent._sx + (n._sx - n.parent._sx) * easeOut(n._age);
    const my = n.parent._sy + (n._sy - n.parent._sy) * easeOut(n._age);
    ctx.strokeStyle = theme.edge;
    ctx.globalAlpha = 0.25 + 0.55 * n._age;
    ctx.lineWidth = n.type === "folder" ? 2.4 : 1.4;
    ctx.beginPath(); ctx.moveTo(n.parent._sx, n.parent._sy);
    ctx.quadraticCurveTo((n.parent._sx + mx) / 2, (n.parent._sy + my) / 2 - 14 * effScale, mx, my);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // --- edit-commit pulses (v1.2): ripple rings + energy packet from the
  // root to the modified node. Pure function of scene progress, so
  // scrubbing backward/forward shows the same state as playback.
  const activePulses = [];
  for (const ev of state.commitEvents) {
    const ageSecs = (sp - ev.start) * DURATION;
    if (ageSecs < 0 || ageSecs > 1.6) continue;
    if (!ev.target || !isSpawned(ev.target, sp) || ev.target._sx == null) continue;
    activePulses.push({ ev, ageSecs });
  }
  for (const { ev, ageSecs } of activePulses.slice(-6)) {
    const t = ev.target;
    const color = nodeColor(t, theme);
    // expanding ripple rings
    for (let ring = 0; ring < 2; ring++) {
      const rp = (ageSecs - ring * 0.28) / 1.15;
      if (rp < 0 || rp > 1) continue;
      ctx.strokeStyle = color;
      ctx.globalAlpha = (1 - rp) * 0.75;
      ctx.lineWidth = 2.6 - rp * 1.4;
      ctx.beginPath();
      ctx.arc(t._sx, t._sy, t._r + 6 + rp * 58, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // energy packet travelling root -> ... -> target along the branch
    const path = [];
    for (let cur = t; cur; cur = cur.parent) path.unshift(cur);
    if (path.length > 1 && path.every(n => isSpawned(n, sp) && n._sx != null)) {
      const travel = Math.min(1, ageSecs / 0.75);
      const segs = [];
      let totalLen = 0;
      for (let i = 1; i < path.length; i++) {
        const dx = path[i]._sx - path[i - 1]._sx;
        const dy = path[i]._sy - path[i - 1]._sy;
        const len = Math.hypot(dx, dy);
        segs.push(len); totalLen += len;
      }
      let want = totalLen * easeOut(travel);
      let px = path[0]._sx, py = path[0]._sy;
      for (let i = 1; i < path.length; i++) {
        if (want <= segs[i - 1] || i === path.length - 1) {
          const f = segs[i - 1] ? Math.min(1, want / segs[i - 1]) : 1;
          px = path[i - 1]._sx + (path[i]._sx - path[i - 1]._sx) * f;
          py = path[i - 1]._sy + (path[i]._sy - path[i - 1]._sy) * f;
          break;
        }
        want -= segs[i - 1];
      }
      const fade = ageSecs > 1.1 ? Math.max(0, 1 - (ageSecs - 1.1) / 0.5) : 1;
      ctx.save();
      ctx.shadowColor = color; ctx.shadowBlur = 18;
      ctx.fillStyle = color; ctx.globalAlpha = 0.95 * fade;
      ctx.beginPath(); ctx.arc(px, py, 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.95)";
      ctx.beginPath(); ctx.arc(px, py, 2.2, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }

  // nodes
  for (const n of state.nodes) {
    if (!isSpawned(n, sp) || n._sx == null) continue;
    const color = nodeColor(n, theme);
    if (n._age < 1) { // spawn pulse
      ctx.strokeStyle = color; ctx.globalAlpha = (1 - n._age) * 0.8; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(n._sx, n._sy, n._r + n._age * 30, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.save();
    ctx.shadowColor = color; ctx.shadowBlur = theme.glow;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(n._sx, n._sy, n._r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.beginPath();
    ctx.arc(n._sx - n._r * 0.3, n._sy - n._r * 0.3, Math.max(1.4, n._r * 0.28), 0, Math.PI * 2);
    ctx.fill();
  }

  // --- labels (v1.2): root + folders permanent; files only flash their
  // name for 1.8s after spawning or being pulse-modified. Every label
  // passes a bounding-box collision check, priority root > file > folder.
  const pulseTargets = new Map();
  for (const { ev, ageSecs } of activePulses) {
    const a = labelAlpha(ageSecs);
    if (a > 0) pulseTargets.set(ev.target, Math.max(pulseTargets.get(ev.target) || 0, a));
  }
  const candidates = [];
  for (const n of state.nodes) {
    if (!isSpawned(n, sp) || n._sx == null) continue;
    let priority, alpha;
    if (n.type === "root") { priority = 0; alpha = 1; }
    else if (n.type === "folder" || n.cluster) { priority = 2; alpha = 1; }
    else {
      priority = 1;
      alpha = Math.max(
        labelAlpha((sp - n.spawnAt) * DURATION),
        pulseTargets.get(n) || 0
      );
      if (alpha <= 0.02) continue;
    }
    const fontSize = n.type === "root" ? 21 : (priority === 1 ? 13.5 : 14);
    ctx.font = (n.type === "root" ? "700 " : "600 ") + fontSize + "px " + theme.font;
    const text = truncate(n.name, 26);
    const w = ctx.measureText(text).width;
    const baseline = n._sy - n._r - 9;
    candidates.push({
      node: n, text, priority, alpha, fontSize,
      x: n._sx - w / 2, y: baseline - fontSize, w, h: fontSize + 5,
      cx: n._sx, baseline
    });
  }
  ctx.textAlign = "center";
  for (const label of pickLabels(candidates)) {
    ctx.font = (label.node.type === "root" ? "700 " : "600 ") +
      label.fontSize + "px " + theme.font;
    ctx.globalAlpha = label.alpha;
    ctx.fillStyle = theme.text;
    ctx.shadowColor = "rgba(0,0,0,0.85)"; ctx.shadowBlur = 6;
    ctx.fillText(label.text, label.cx, label.baseline + label.dy);
    ctx.shadowBlur = 0;
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = "left";

  drawHud(theme, W, H, portrait, hud, sp);
}


function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawHud(theme, W, H, portrait, hud, sp) {
  const d = state.data;
  const m = hud.m;
  const stats = sceneStatsAt(state.nodes, d.commits, sp);
  const measure = s => ctx.measureText(s).width;

  // watermark (top-right), shrunk to fit its corner in portrait
  const watermark = "GitCinema • abdulhanan-ai.github.io/gitcinema";
  let wmSize = portrait ? 17 : 18;
  ctx.font = "600 " + wmSize + "px " + theme.font;
  const wmMax = portrait ? W - m * 2 : W * 0.44;
  while (measure(watermark) > wmMax && wmSize > 11) {
    wmSize -= 1;
    ctx.font = "600 " + wmSize + "px " + theme.font;
  }
  const wmW = measure(watermark);
  ctx.textAlign = "right";
  ctx.fillStyle = theme.muted;
  ctx.globalAlpha = 0.85;
  ctx.fillText(watermark, W - m, portrait ? 34 : m + 24);
  ctx.globalAlpha = 1;
  ctx.textAlign = "left";

  // top-left panel: title + live counters
  ctx.fillStyle = theme.hudBg; ctx.strokeStyle = theme.hudLine; ctx.lineWidth = 1;
  ctx.font = "800 " + (portrait ? 34 : 36) + "px " + theme.font;
  const titleMaxW = portrait
    ? W - m * 2 - 44
    : W - m * 2 - wmW - 64;
  const title = fitText(measure, d.fullName || d.name, Math.max(120, titleMaxW));
  const titleW = Math.min(measure(title) + 44, W - m * 2);
  roundRect(m, hud.titleY, titleW, hud.titleH, 18); ctx.fill(); ctx.stroke();
  ctx.fillStyle = theme.text;
  ctx.fillText(title, m + 22, hud.titleY + (portrait ? 52 : 50));
  ctx.font = "600 " + (portrait ? 23 : 22) + "px " + theme.font;
  ctx.fillStyle = theme.muted;
  const bits = [];
  if (d.stars != null && d.stars > 0) bits.push("★ " + formatCount(d.stars));
  if (d.forks != null && d.forks > 0) bits.push("⑂ " + formatCount(d.forks));
  bits.push(stats.filesShown + "/" + stats.totalFiles + " files");
  if (stats.totalCommits) bits.push(stats.commitShown + "/" + stats.totalCommits + " commits");
  const bitsText = fitText(measure, bits.join("   "), titleW - 36);
  ctx.fillText(bitsText, m + 22, hud.titleY + (portrait ? 96 : 90));

  // language bar (bottom): driven by files spawned so far, so it grows
  // and rebalances with the timeline and stays right when scrubbing.
  const langs = sortedLanguageEntries(stats.languages, 7);
  const total = langs.reduce((s, [, v]) => s + v, 0);
  const barY = hud.barY, barH = 14, barW = W - m * 2;
  ctx.fillStyle = "rgba(255,255,255,0.10)";
  roundRect(m, barY, barW, barH, 7); ctx.fill();
  if (total > 0) {
    let bx = m;
    ctx.save();
    roundRect(m, barY, barW, barH, 7); ctx.clip();
    for (const [lang, count] of langs) {
      const w = barW * count / total;
      ctx.fillStyle = colorForLanguage(lang);
      ctx.fillRect(bx, barY, Math.max(w, 2), barH);
      bx += w;
    }
    ctx.restore();
    ctx.font = "600 19px " + theme.font;
    let lx = m;
    for (const [lang, count] of langs.slice(0, portrait ? 4 : 6)) {
      const label = lang + " " + Math.round(count / total * 100) + "%";
      const labelW = measure(label);
      if (lx + labelW + 26 > W - m) break;
      ctx.fillStyle = colorForLanguage(lang);
      ctx.beginPath(); ctx.arc(lx + 6, barY + 36, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = theme.muted;
      ctx.fillText(label, lx + 20, barY + 43);
      lx += labelW + 52;
    }
  }

  // commit ticker: truncated by measured pixel width, never by a
  // fixed character count, so long messages use the full bar.
  const commit = commitAtProgress(d.commits, sp);
  if (commit) {
    const ty = hud.tickerY;
    ctx.font = "600 " + (portrait ? 23 : 22) + "px " + theme.font;
    const prefix = commit.date ? commit.date + "  ·  " : "";
    const avail = W - m * 2 - 76; // dot + panel padding
    const text = fitText(measure, prefix + (commit.message || ""), avail);
    const tw = Math.min(measure(text) + 76, W - m * 2);
    ctx.fillStyle = theme.hudBg; ctx.strokeStyle = theme.hudLine;
    roundRect(m, ty, tw, 46, 13); ctx.fill(); ctx.stroke();
    ctx.fillStyle = theme.root;
    ctx.beginPath(); ctx.arc(m + 26, ty + 23, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = theme.text;
    ctx.fillText(text, m + 46, ty + 31);
  }

  // progress line (whole timeline, outro included)
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fillRect(0, H - 5, W, 5);
  ctx.fillStyle = theme.root;
  ctx.fillRect(0, H - 5, W * state.progress, 5);
}


/* ---------- playback + sound ---------- */
/* Optional subtle sound (default OFF). One master gain feeds the
   speakers and, during export, a MediaStreamDestination mixed into
   the recording. Every step is guarded: audio can never break the
   silent export path. */
function ensureAudio() {
  try {
    if (!state.audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      state.audioCtx = new AC();
      state.audioMaster = state.audioCtx.createGain();
      state.audioMaster.gain.value = 0.9;
      state.audioMaster.connect(state.audioCtx.destination);
    }
    if (state.audioCtx.state === "suspended") state.audioCtx.resume();
    return state.audioCtx;
  } catch (e) { return null; }
}
function blip(freqBase) {
  if (!state.sound) return;
  const now = performance.now();
  if (now - state.lastBlip < 140) return;
  state.lastBlip = now;
  try {
    const ac = ensureAudio();
    if (!ac) return;
    const osc = ac.createOscillator(), gain = ac.createGain();
    osc.type = "sine";
    osc.frequency.value = (freqBase || 520) + Math.random() * 380;
    gain.gain.setValueAtTime(0.032, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.09);
    osc.connect(gain).connect(state.audioMaster);
    osc.start(); osc.stop(ac.currentTime + 0.1);
  } catch (e) { /* sound is a bonus */ }
}

function loop(ts) {
  if (state.lastTs == null) state.lastTs = ts;
  const dt = Math.min(0.05, (ts - state.lastTs) / 1000);
  state.lastTs = ts;
  state.frameDt = Math.max(dt, 1 / 240);
  if (state.playing && state.data) {
    const beforeSp = sceneProgress();
    state.progress += dt * state.speed / TOTAL_DURATION;
    if (state.progress >= 1) {
      state.progress = 1;
      if (!state.exporting) {
        state.playing = false;
        $("playBtn").textContent = "↻ Replay";
      }
    }
    // spawn + edit-pulse sounds (scene-progress based)
    if (state.sound) {
      const afterSp = sceneProgress();
      for (const n of state.nodes) {
        if (n.spawnAt > beforeSp && n.spawnAt <= afterSp) { blip(); break; }
      }
      for (const ev of state.commitEvents) {
        if (ev.start > beforeSp && ev.start <= afterSp) { blip(330); break; }
      }
    }
    syncTransport();
    if (state.exporting) {
      $("exportBarFill").style.width = Math.round(state.progress * 100) + "%";
    }
  }
  if (state.data) draw(ts);
  requestAnimationFrame(loop);
}

function syncTransport() {
  $("scrub").value = Math.round(state.progress * 1000);
  $("timeLabel").textContent =
    (state.progress * TOTAL_DURATION).toFixed(1) + "s / " + TOTAL_DURATION.toFixed(1) + "s";
}

/* ---------- video export ---------- */
async function exportVideo() {
  if (state.exporting) return;
  if (!canvas.captureStream || typeof MediaRecorder === "undefined") {
    setStatus("Video export is not supported in this browser. Try Chrome or Edge on desktop/Android.", "err");
    return;
  }
  const mime = pickMimeType(t => {
    try { return MediaRecorder.isTypeSupported(t); } catch (e) { return false; }
  });
  const isMp4 = mime.includes("mp4");
  const stream = canvas.captureStream(60);
  // Optional sound: mix Web Audio into the recording. Any failure here
  // falls back to a silent export — recording must never break for audio.
  let audioDest = null;
  if (state.sound) {
    try {
      const ac = ensureAudio();
      if (ac && ac.createMediaStreamDestination) {
        audioDest = ac.createMediaStreamDestination();
        state.audioMaster.connect(audioDest);
        audioDest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
      }
    } catch (e) { audioDest = null; }
  }
  let recorder;
  try {
    const opts = { videoBitsPerSecond: pickVideoBitrate(state.aspect) };
    if (mime) opts.mimeType = mime;
    if (audioDest) opts.audioBitsPerSecond = 64000;
    recorder = new MediaRecorder(stream, opts);
  } catch (e) {
    try { // last resort: plain recorder, silent
      recorder = new MediaRecorder(canvas.captureStream(60));
      if (audioDest) { try { state.audioMaster.disconnect(audioDest); } catch (e3) {} }
      audioDest = null;
    } catch (e2) {
      setStatus("Could not start the recorder in this browser. Try Chrome or Edge.", "err");
      return;
    }
  }
  const chunks = [];
  recorder.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const done = new Promise(res => { recorder.onstop = res; });

  state.exporting = true;
  $("exportOverlay").hidden = false;
  $("exportBtn").disabled = true;
  $("exportStatus").textContent = "Recording " + (isMp4 ? "MP4" : "WebM") +
    (audioDest ? " with sound" : "") +
    " at " + state.speed + "× speed (" + (TOTAL_DURATION / state.speed).toFixed(0) +
    "s, including the 2s outro hold). Keep this tab in front.";
  setStatus("Rendering video… the animation is playing from the start for the recording.");

  state.progress = 0;
  state.cam = { x: 0, y: 0, scale: 0.55 };
  state.snapCam = true;
  state.playing = true;
  $("playBtn").textContent = "⏸ Pause";
  recorder.start(250);

  // wait until the whole timeline finishes — growth + 2s outro hold —
  // plus a small tail so the last frame lands in the file
  await new Promise(res => {
    const check = setInterval(() => {
      if (state.progress >= 1) { clearInterval(check); setTimeout(res, 300); }
    }, 100);
  });
  recorder.stop();
  await done;
  if (audioDest) {
    try { state.audioMaster.disconnect(audioDest); } catch (e) { /* already gone */ }
  }

  const blob = new Blob(chunks, { type: isMp4 ? "video/mp4" : "video/webm" });
  const ext = isMp4 ? "mp4" : "webm";
  const safeName = (state.data.name || "repo").replace(/[^A-Za-z0-9_.-]+/g, "-");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = safeName + "-gitcinema." + ext;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);

  state.exporting = false;
  state.playing = false;
  $("playBtn").textContent = "↻ Replay";
  $("exportOverlay").hidden = true;
  $("exportBtn").disabled = false;
  const mb = (blob.size / 1048576).toFixed(1);
  setStatus("Video downloaded: " + safeName + "-gitcinema." + ext + " (" + mb + " MB, " +
    (isMp4 ? "MP4 — ready for LinkedIn/Reels." : "WebM — your browser does not record MP4; most platforms accept WebM, or convert it free online.") + ")", "ok");
}

/* ---------- wiring ---------- */
function segWire(attr, apply) {
  document.querySelectorAll("[data-" + attr + "]").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-" + attr + "]").forEach(b => b.classList.toggle("active", b === btn));
      apply(btn.dataset[attr]);
    });
  });
}

async function loadRepo(owner, repo) {
  $("loadBtn").disabled = true;
  setStatus("Fetching " + owner + "/" + repo + " from GitHub…");
  try {
    const { data, fromCache } = await loadFromGitHub(owner, repo);
    setData(data);
    setStatus("Now playing: " + data.fullName + " — " + data.files.length + " files, " +
      data.commits.length + " commits" + (fromCache ? " (from your browser cache, no API calls used)." : "."), "ok");
  } catch (e) {
    setStatus(e.message, "err");
  } finally {
    $("loadBtn").disabled = false;
  }
}

function loadLocal(rootName, files) {
  if (!files.length) { setStatus("No files found in that folder.", "err"); return; }
  setData({
    owner: "local", name: rootName, fullName: rootName + " (local folder)",
    description: "Loaded from your device. Nothing was uploaded.",
    stars: null, forks: null, files, local: true, isDemo: false,
    commits: [{ message: "Local folder loaded — " + files.length + " files", date: "", author: "" }],
    languages: languagesFromFiles(files)
  });
  setStatus("Now playing your local folder: " + rootName + " — " + files.length + " files.", "ok");
}

function init() {
  canvas = $("screen");
  ctx = canvas.getContext("2d");
  setData(DEMO);
  requestAnimationFrame(loop);

  $("repoForm").addEventListener("submit", e => {
    e.preventDefault();
    const parsed = parseRepoUrl($("repoInput").value);
    if (!parsed) {
      setStatus("That does not look like a GitHub repo. Try: github.com/owner/project", "err");
      return;
    }
    loadRepo(parsed.owner, parsed.repo);
  });
  document.querySelectorAll("[data-repo]").forEach(btn => {
    btn.addEventListener("click", () => {
      const parsed = parseRepoUrl(btn.dataset.repo);
      $("repoInput").value = "github.com/" + btn.dataset.repo;
      loadRepo(parsed.owner, parsed.repo);
    });
  });

  $("playBtn").addEventListener("click", () => {
    if (state.exporting) return;
    if (state.progress >= 1) state.progress = 0;
    state.playing = !state.playing;
    $("playBtn").textContent = state.playing ? "⏸ Pause" : "▶ Play";
  });
  $("scrub").addEventListener("input", e => {
    state.progress = Number(e.target.value) / 1000;
    state.snapCam = true; // reframed instantly, nodes never sit under the HUD
    if (state.progress < 1 && $("playBtn").textContent.includes("Replay")) {
      $("playBtn").textContent = state.playing ? "⏸ Pause" : "▶ Play";
    }
    syncTransport();
  });
  segWire("speed", v => { state.speed = Number(v); });
  segWire("theme", v => { state.theme = v; });
  segWire("aspect", v => {
    state.aspect = v;
    if (v === "9:16") { canvas.width = 720; canvas.height = 1280; }
    else { canvas.width = 1280; canvas.height = 720; }
    $("stage").classList.toggle("portrait", v === "9:16");
    state.cam = { x: 0, y: 0, scale: 0.55 };
    state.snapCam = true;
  });
  $("boilerplateBtn").addEventListener("click", () => {
    state.hideBoilerplate = !state.hideBoilerplate;
    $("boilerplateBtn").textContent = state.hideBoilerplate
      ? "🙈 Boilerplate hidden" : "👀 Boilerplate shown";
    $("boilerplateBtn").setAttribute("aria-pressed", String(state.hideBoilerplate));
    if (state.data) buildScene(); // cached data, no new API call
  });
  $("soundBtn").addEventListener("click", () => {
    state.sound = !state.sound;
    $("soundBtn").textContent = state.sound ? "🔊 Sound on" : "🔇 Sound off";
    $("soundBtn").setAttribute("aria-pressed", String(state.sound));
    if (state.sound) { ensureAudio(); blip(); }
  });
  $("exportBtn").addEventListener("click", exportVideo);

  $("folderInput").addEventListener("change", e => {
    const { rootName, files } = filesFromList(Array.from(e.target.files || []));
    loadLocal(rootName, files);
    e.target.value = "";
  });
  const dz = $("dropzone");
  ["dragenter", "dragover"].forEach(ev => dz.addEventListener(ev, e => {
    e.preventDefault(); dz.classList.add("drag");
  }));
  ["dragleave", "drop"].forEach(ev => dz.addEventListener(ev, e => {
    e.preventDefault(); dz.classList.remove("drag");
  }));
  dz.addEventListener("drop", async e => {
    const result = await readDroppedFolder(e.dataTransfer);
    if (result) loadLocal(result.rootName, result.files);
    else setStatus("Could not read that drop. Use the Choose folder button instead.", "err");
  });
  // dropping anywhere on the stage also works
  const stage = $("stage");
  stage.addEventListener("dragover", e => e.preventDefault());
  stage.addEventListener("drop", async e => {
    e.preventDefault();
    const result = await readDroppedFolder(e.dataTransfer);
    if (result) loadLocal(result.rootName, result.files);
  });
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
}
