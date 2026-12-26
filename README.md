# GitCinema 🎬

**Your GitHub repo, as a movie.** · v1.2

[![▶ Live Demo — try GitCinema now](https://img.shields.io/badge/%E2%96%B6_Live_Demo-Try_GitCinema_Now-7c3aed?style=for-the-badge)](https://abdulhanan-ai.github.io/gitcinema/)

![GitCinema in action — the DocuKit repo growing commit by commit](preview.gif)

*Above: a real export — the DocuKit repo growing along its commit timeline.
[Make your own in one click →](https://abdulhanan-ai.github.io/gitcinema/)*

Paste any public GitHub repo URL and watch it grow as a glowing animated
tree — folders and files spawn along the commit timeline, coloured by
programming language, with a live HUD of stars, files and language breakdown.
Then export it as a video for LinkedIn, YouTube or Reels.

## Features

- **One-click samples** — or paste any public repo URL (`github.com/owner/project`)
- **Tree-growth timelapse** — spread-out radial layout with branch separation,
  glowing language-coloured nodes, spawn pulses, and a smooth auto-fit camera
  that frames the tree inside HUD-safe margins in both aspect ratios, with
  extra clearance above the commit ticker so lower nodes never clip behind it
- **Smart labels** — root and folder names stay; file names flash for 1.8s when
  they spawn or change, and nothing draws before its spawn frame. A padded
  bounding-box collision check every frame means labels never overlap into
  an unreadable blob
- **Live HUD** — repo name, stars/forks (hidden when zero), live
  `shown/total` file and commit counters, a language bar that grows with the
  timeline (biggest language first, "Other" last), and a commit ticker
  truncated by measured pixel width
- **Edit-commit pulses** — fix/update commits (and commits with no new files)
  send a glowing energy packet from the root to the changed node with an
  expanding ripple ring, so the canvas never sits dead
- **Hide Boilerplate** (on by default) — `mipmap-*`/`drawable-*`/`values-*`,
  `gradle/wrapper`, `.github`, `.vscode`, `.idea`, `node_modules`, `dist`,
  `build` and lock files step aside so core code takes centre stage.
  Toggling rebuilds instantly from cached data, no extra API calls
- **Themes** — Cyber Neon, Minimal Dark, Retro Terminal
- **Aspect ratios** — 16:9 for LinkedIn/YouTube, 9:16 for Reels/Shorts
- **Playback controls** — play/pause, timeline scrubber, 1×/2×/5× speed.
  Counters, language bar and pulses are all timeline-driven, so scrubbing
  backward and forward stays accurate
- **One-click video export** — recorded in your browser with
  `canvas.captureStream` + `MediaRecorder` at 2.5 Mbps, so an export lands
  around 3–5 MB: crisp, and fast to share on mobile/WhatsApp. Includes a
  2-second outro hold on the finished tree. MP4 when the browser supports
  it, otherwise WebM (the tool tells you which one you got, with exact size)
- **Local folder mode** — private repo or API limit hit? Drop a project
  folder in; files are read locally and never uploaded
- **Optional soft sound** — subtle spawn/commit pops via Web Audio, off by
  default; turn it on before exporting and the pops are mixed into the video

## How it works (no backend, no paid API)

Everything runs in the browser with plain HTML, CSS and vanilla JavaScript.

- Only a few GitHub Public REST API calls per repo: repo metadata, the
  recursive git tree, the latest 100 commits, and languages. Responses are
  cached in `localStorage` for an hour, so repeat views cost zero calls.
- Without a token GitHub allows about 60 requests/hour. An optional token
  box raises that to 5,000/hour; the token is kept only in tab memory and
  sent only to GitHub's API.
- Big repos stay smooth: deep folders collapse into cluster nodes
  (e.g. `src/ (240 files)`) so the canvas never drowns in nodes.
- File spawn order follows the commit timeline as a visualization. It is
  not an exact per-file history — that would need one API call per commit.

## Run locally

```bash
git clone https://github.com/abdulhanan-ai/gitcinema.git
cd gitcinema
# open index.html in a browser, or serve it:
python3 -m http.server 8000
```

## About the builder

I'm Abdul Hanan, a Software Engineering student building practical tools.
The idea and requirements are mine; I build with AI-assisted development
and test/verify every feature myself. Still learning, shipping one real
tool at a time.

## License

MIT — see [LICENSE](LICENSE).
