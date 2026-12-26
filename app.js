"use strict";
/* GitCinema — turn a GitHub repo into an animated tree-growth video.
   100% frontend: GitHub Public REST API + Canvas + MediaRecorder.
   Idea/requirements: Abdul Hanan. Built with AI-assisted development. */

const DURATION = 16; // seconds at 1x
const MAX_NODES = 380;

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

/* Radial layout: leaves get equal angles, parents sit at their children's centre. */
function layoutTree(root) {
  let leafCount = 0;
  (function count(node) {
    if (!node.children.length) { node.leafIndex = leafCount++; return; }
    node.children.forEach(count);
  })(root);
  const totalLeaves = Math.max(leafCount, 1);
  const RING = 190;
  (function place(node) {
    if (!node.children.length) {
      node.angle = (node.leafIndex / totalLeaves) * Math.PI * 2 - Math.PI / 2;
    } else {
      node.children.forEach(place);
      node.angle = node.children.reduce((s, c) => s + c.angle, 0) / node.children.length;
    }
    const r = node.depth * RING;
    node.x = Math.cos(node.angle) * r;
    node.y = Math.sin(node.angle) * r;
  })(root);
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

/* v1.1: tuned so a 16s export lands around 3–5 MB (crisp, fast to share)
   instead of the old 9 Mbps (~15 MB). Same pixel count both aspects;
   portrait gets slightly less since its HUD text area is narrower. */
function pickVideoBitrate(aspect) {
  return aspect === "9:16" ? 2200000 : 2500000;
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

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    parseRepoUrl, languageForPath, colorForLanguage, buildTree, clusterTree,
    layoutTree, scheduleSpawns, commitAtProgress, pickMimeType, pickVideoBitrate, formatCount,
    truncate, countNodes, countFiles, dataFromApi, DURATION, MAX_NODES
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
  data: null, root: null, nodes: [],
  progress: 0, playing: true, speed: 1, theme: "neon", aspect: "16:9",
  sound: false, exporting: false, lastTs: null,
  cam: { x: 0, y: 0, scale: 0.6 },
  spawnedBefore: new Set(), audioCtx: null, lastBlip: 0
};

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
  const root = buildTree(data.files, data.name);
  clusterTree(root, MAX_NODES);
  layoutTree(root);
  state.root = root;
  state.nodes = scheduleSpawns(root, data.commits);
  state.progress = 0;
  state.playing = true;
  state.spawnedBefore = new Set();
  state.cam = { x: 0, y: 0, scale: 0.55 };
  $("playBtn").textContent = "⏸ Pause";
  $("stageBadge").style.display = data.isDemo ? "" : "none";
  renderStats();
}

function renderStats() {
  const d = state.data;
  $("statsTitle").textContent = d.fullName || d.name;
  $("statsDesc").textContent = d.description || "";
  let folders = 0;
  (function walk(n) { if (n.type === "folder") folders++; n.children.forEach(walk); })(state.root);
  $("statFiles").textContent = formatCount(d.files.length);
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
  if (state.nodes.length < d.files.length) notes.push("Deep folders are grouped into cluster nodes so the animation stays smooth.");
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
  const progress = state.progress;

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

  // camera: fit spawned nodes
  let minX = -60, maxX = 60, minY = -60, maxY = 60, spawned = 0;
  for (const n of state.nodes) {
    if (n.spawnAt <= progress) {
      spawned++;
      if (n.x < minX) minX = n.x; if (n.x > maxX) maxX = n.x;
      if (n.y < minY) minY = n.y; if (n.y > maxY) maxY = n.y;
    }
  }
  const padX = portrait ? 70 : 130, padTop = portrait ? 210 : 150, padBottom = portrait ? 250 : 170;
  const bw = Math.max(maxX - minX, 160), bh = Math.max(maxY - minY, 160);
  const targetScale = Math.min((W - padX * 2) / bw, (H - padTop - padBottom) / bh, 1.5);
  const targetX = (minX + maxX) / 2;
  const targetY = (minY + maxY) / 2 - (padTop - padBottom) / 2 / Math.max(targetScale, 0.01) * 0.5;
  const k = state.exporting ? 0.08 : 0.05;
  state.cam.scale += (targetScale - state.cam.scale) * k;
  state.cam.x += (targetX - state.cam.x) * k;
  state.cam.y += (targetY - state.cam.y) * k;

  const toScreen = n => ({
    x: W / 2 + (n.x - state.cam.x) * state.cam.scale,
    y: H / 2 + (n.y - state.cam.y) * state.cam.scale
  });

  // edges
  ctx.lineCap = "round";
  for (const n of state.nodes) {
    if (!n.parent || n.spawnAt > progress) continue;
    const age = Math.min(1, (progress - n.spawnAt) / 0.03);
    const a = toScreen(n.parent), b = toScreen(n);
    const mx = a.x + (b.x - a.x) * easeOut(age), my = a.y + (b.y - a.y) * easeOut(age);
    ctx.strokeStyle = theme.edge;
    ctx.globalAlpha = 0.25 + 0.55 * age;
    ctx.lineWidth = n.type === "folder" ? 2.4 : 1.4;
    ctx.beginPath(); ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo((a.x + mx) / 2, (a.y + my) / 2 - 14 * state.cam.scale, mx, my);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // nodes
  const showLabels = state.nodes.length <= 170;
  for (const n of state.nodes) {
    if (n.spawnAt > progress) continue;
    const age = Math.min(1, (progress - n.spawnAt) / 0.035);
    const p = toScreen(n);
    const color = nodeColor(n, theme);
    const r = nodeRadius(n) * (0.35 + 0.65 * easeOut(age)) * Math.max(0.55, Math.min(1.15, state.cam.scale));
    // spawn pulse
    if (age < 1) {
      ctx.strokeStyle = color; ctx.globalAlpha = (1 - age) * 0.8; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, r + age * 30, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.save();
    ctx.shadowColor = color; ctx.shadowBlur = theme.glow;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.beginPath(); ctx.arc(p.x - r * 0.3, p.y - r * 0.3, Math.max(1.4, r * 0.28), 0, Math.PI * 2); ctx.fill();
    if (n.type === "root" || n.type === "folder" || n.cluster || (showLabels && n.depth <= 2)) {
      ctx.font = (n.type === "root" ? "700 21px " : "600 14px ") + theme.font;
      ctx.textAlign = "center";
      ctx.fillStyle = theme.text;
      ctx.shadowColor = "rgba(0,0,0,0.8)"; ctx.shadowBlur = 6;
      ctx.fillText(truncate(n.name, 26), p.x, p.y - r - 9);
      ctx.shadowBlur = 0;
    }
  }

  drawHud(theme, W, H, portrait, spawned);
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

function drawHud(theme, W, H, portrait, spawned) {
  const d = state.data;
  const m = portrait ? 30 : 36;
  // top-left panel
  ctx.fillStyle = theme.hudBg; ctx.strokeStyle = theme.hudLine; ctx.lineWidth = 1;
  const title = truncate(d.fullName || d.name, portrait ? 30 : 42);
  ctx.font = "800 " + (portrait ? 34 : 36) + "px " + theme.font;
  const titleW = Math.min(ctx.measureText(title).width + 44, W - m * 2);
  roundRect(m, m, titleW, portrait ? 128 : 118, 18); ctx.fill(); ctx.stroke();
  ctx.textAlign = "left"; ctx.fillStyle = theme.text;
  ctx.fillText(title, m + 22, m + (portrait ? 52 : 50));
  ctx.font = "600 " + (portrait ? 23 : 22) + "px " + theme.font;
  ctx.fillStyle = theme.muted;
  const bits = [];
  if (d.stars != null) bits.push("★ " + formatCount(d.stars));
  if (d.forks != null) bits.push("⑂ " + formatCount(d.forks));
  bits.push(d.files.length + " files");
  bits.push(d.commits.length + " commits");
  ctx.fillText(bits.join("   "), m + 22, m + (portrait ? 96 : 90));

  // language bar (bottom)
  const langs = Object.entries(d.languages || {}).filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1]).slice(0, 7);
  const total = langs.reduce((s, [, v]) => s + v, 0) || 1;
  const barY = H - (portrait ? 118 : 96), barH = 14;
  let bx = m;
  const barW = W - m * 2;
  ctx.save();
  roundRect(m, barY, barW, barH, 7); ctx.clip();
  for (const [lang, bytes] of langs) {
    const w = barW * bytes / total;
    ctx.fillStyle = colorForLanguage(lang);
    ctx.fillRect(bx, barY, Math.max(w, 2), barH);
    bx += w;
  }
  ctx.restore();
  ctx.font = "600 19px " + theme.font;
  let lx = m;
  for (const [lang, bytes] of langs.slice(0, portrait ? 4 : 6)) {
    const label = lang + " " + Math.round(bytes / total * 100) + "%";
    ctx.fillStyle = colorForLanguage(lang);
    ctx.beginPath(); ctx.arc(lx + 6, barY + 36, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = theme.muted;
    ctx.fillText(label, lx + 20, barY + 43);
    lx += ctx.measureText(label).width + 52;
    if (lx > W - 170) break;
  }

  // commit ticker
  const commit = commitAtProgress(d.commits, state.progress);
  if (commit) {
    const ty = barY - 58;
    ctx.fillStyle = theme.hudBg; ctx.strokeStyle = theme.hudLine;
    const text = (commit.date ? commit.date + "  ·  " : "") + truncate(commit.message, portrait ? 44 : 76);
    ctx.font = "600 " + (portrait ? 23 : 22) + "px " + theme.font;
    const tw = Math.min(ctx.measureText(text).width + 76, W - m * 2);
    roundRect(m, ty, tw, 46, 13); ctx.fill(); ctx.stroke();
    ctx.fillStyle = theme.root;
    ctx.beginPath(); ctx.arc(m + 26, ty + 23, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = theme.text;
    ctx.fillText(text, m + 46, ty + 31);
  }

  // progress line + watermark
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fillRect(0, H - 5, W, 5);
  ctx.fillStyle = theme.root;
  ctx.fillRect(0, H - 5, W * state.progress, 5);
  ctx.font = "600 18px " + theme.font;
  ctx.textAlign = "right"; ctx.fillStyle = theme.muted;
  ctx.fillText("Made with GitCinema", W - m, m + 26);
  ctx.textAlign = "left";
}

/* ---------- playback + sound ---------- */
function blip() {
  if (!state.sound || state.exporting) return;
  const now = performance.now();
  if (now - state.lastBlip < 140) return;
  state.lastBlip = now;
  try {
    if (!state.audioCtx) state.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const ac = state.audioCtx, osc = ac.createOscillator(), gain = ac.createGain();
    osc.type = "sine";
    osc.frequency.value = 520 + Math.random() * 380;
    gain.gain.setValueAtTime(0.035, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.09);
    osc.connect(gain).connect(ac.destination);
    osc.start(); osc.stop(ac.currentTime + 0.1);
  } catch (e) { /* sound is a bonus */ }
}

function loop(ts) {
  if (state.lastTs == null) state.lastTs = ts;
  const dt = Math.min(0.05, (ts - state.lastTs) / 1000);
  state.lastTs = ts;
  if (state.playing && state.data) {
    const before = state.progress;
    state.progress += dt * state.speed / DURATION;
    if (state.progress >= 1) {
      state.progress = 1;
      if (!state.exporting) {
        state.playing = false;
        $("playBtn").textContent = "↻ Replay";
      }
    }
    // spawn sounds
    if (state.sound) {
      for (const n of state.nodes) {
        if (n.spawnAt > before && n.spawnAt <= state.progress) { blip(); break; }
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
    (state.progress * DURATION).toFixed(1) + "s / " + DURATION.toFixed(1) + "s";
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
  let recorder;
  try {
    const videoBitsPerSecond = pickVideoBitrate(state.aspect);
    recorder = new MediaRecorder(stream, mime
      ? { mimeType: mime, videoBitsPerSecond }
      : { videoBitsPerSecond });
  } catch (e) {
    setStatus("Could not start the recorder in this browser. Try Chrome or Edge.", "err");
    return;
  }
  const chunks = [];
  recorder.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const done = new Promise(res => { recorder.onstop = res; });

  state.exporting = true;
  $("exportOverlay").hidden = false;
  $("exportBtn").disabled = true;
  $("exportStatus").textContent = "Recording " + (isMp4 ? "MP4" : "WebM") +
    " at " + state.speed + "× speed (" + (DURATION / state.speed).toFixed(0) + "s). Keep this tab in front.";
  setStatus("Rendering video… the animation is playing from the start for the recording.");

  state.progress = 0;
  state.cam = { x: 0, y: 0, scale: 0.55 };
  state.playing = true;
  $("playBtn").textContent = "⏸ Pause";
  recorder.start(250);

  // wait until the timeline finishes (plus a small tail so the last frame lands)
  await new Promise(res => {
    const check = setInterval(() => {
      if (state.progress >= 1) { clearInterval(check); setTimeout(res, 450); }
    }, 100);
  });
  recorder.stop();
  await done;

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
  });
  $("soundBtn").addEventListener("click", () => {
    state.sound = !state.sound;
    $("soundBtn").textContent = state.sound ? "🔊 Sound on" : "🔇 Sound off";
    $("soundBtn").setAttribute("aria-pressed", String(state.sound));
    if (state.sound) blip();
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
