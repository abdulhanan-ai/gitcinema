# GitCinema 🎬

**Your GitHub repo, as a movie.**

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
- **Tree-growth timelapse** — radial layout, glowing language-coloured nodes,
  spawn pulses, smooth auto camera that zooms out as the repo grows
- **Live HUD** — repo name, stars, forks, file/commit counts, language bar,
  and a commit-message ticker with dates
- **Themes** — Cyber Neon, Minimal Dark, Retro Terminal
- **Aspect ratios** — 16:9 for LinkedIn/YouTube, 9:16 for Reels/Shorts
- **Playback controls** — play/pause, timeline scrubber, 1×/2×/5× speed
- **One-click video export** — recorded in your browser with
  `canvas.captureStream` + `MediaRecorder` at a tuned bitrate, so a 16-second
  export lands around 3–5 MB: crisp, and fast to share on mobile/WhatsApp.
  MP4 when the browser supports it, otherwise WebM (the tool tells you which
  one you got, with the exact size)
- **Local folder mode** — private repo or API limit hit? Drop a project
  folder in; files are read locally and never uploaded
- **Optional soft sound** — subtle spawn blips via Web Audio, off by default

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
