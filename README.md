# Signal Desk

> **Zero-dependency, zero-API-key daily developer intelligence desk.**
> One calm, fast, self-hosted web app combining IT/security news, AI model pricing & deals, web dev, emerging tech, live YouTube feeds, creator directories, GitHub Trending agent skills, underground radar, and a **bring-your-own-profile Career Forecast**.
>
> **[Open Live Demo (GitHub Pages)](https://mahdikarray.github.io/signal-desk/)** — automatically rebuilt daily at 07:00 UTC with fresh live feeds. Bookmarks, theme, and custom profile edits save in your browser (`localStorage`).

![Signal Desk Today View](./docs/today.jpg)

## Why Signal Desk Exists

Most tools cover one slice of the day: RSS readers track articles, `daily.dev` focuses on social dev feeds, benchmark sites track models separately, and awesome-lists track repos statically. Signal Desk brings all of them into **one local-first, single-process Node app** with **zero runtime npm dependencies**, **zero database setup**, and **no mandatory API keys**.

## Features

- **Today (`#/today`)** — Editorial daily briefing with live category volume chart, source latency breakdown, "Is web dev dead?" pulse, top balanced stories, trending repo skills, latest videos, and active promo alerts.
- **Forecast (`#/forecast`)** — **Bring-Your-Own-Profile** career & skill advisor! Ships with a generic developer template (`config/profile.example.json`). Edit your skills, target career paths, weekly action checklist, upgrade roadmap, and project playbooks right in the browser — saved locally to `data/profile.json` (**gitignored**, so your resume is never accidentally committed).
- **Feed (`#/feed`)** — Split inbox-triage reader across Hacker News, Lobsters, Dev.to, TechCrunch AI, Simon Willison, BleepingComputer, Ars Technica, The Verge, and arXiv cs.AI. Keyboard shortcuts: `j`/`k` step, `s` save, `m` toggle read, `/` or `Ctrl+K` quick search.
- **AI Models (`#/models`)** — Benchmark chart (**Artificial Analysis v5.1**), **Quality-to-Price efficiency chart** (`AA score / blended 3:1 $/1M`), sortable/filterable model specs (input, output, blended cost, speed notes, context), plus **active provider deals, free tiers & promos** (Claude, Google Antigravity, Kling AI, DeepSeek, Windsurf/Cursor, OpenAI, OpenRouter).
- **Repo Skills & Radar (`#/repos`)** — Live GitHub Trending scraper + curated agent skills & MCP servers with one-click copyable `npx skills add` / `git clone` commands, plus an **Underground Radar** tab tracking early high-upside repos and protocol specs.
- **Videos & Creators (`#/videos`)** — Live YouTube Atom feeds across 8 channels with a click-to-play `youtube-nocookie` modal (zero autoplay), plus a filterable **Influencers & Instagram Reels** directory.
- **Sources & Settings (`#/sources`)** — Toggle built-in feeds, add custom RSS/Atom feeds or YouTube channel IDs, optional `GITHUB_TOKEN` for live `topic:agent-skills` Search API queries, light/dark neutral themes, edition archive browser, and one-click **Markdown / JSON export**.

## Screenshots

| Career Forecast (BYO Profile) | AI Models, Quality/Price & Deals |
| :---: | :---: |
| ![Forecast](./docs/forecast.jpg) | ![AI Models](./docs/models.jpg) |

## Quick Start

Requires **Node.js 20+**. No `npm install` needed!

```bash
git clone https://github.com/mahdikarray/signal-desk.git
cd signal-desk

# Fetch your first live daily edition (18 public sources)
npm run refresh

# Start the local web app
npm start
```

Open **`http://127.0.0.1:4310`**.

### Optional: Personalize Your Forecast Tab

1. Open **`#/forecast`** and click **Edit profile**.
2. Paste or edit your JSON (or import a file matching `config/profile.example.json`).
3. Changes persist locally to `data/profile.json` (gitignored). You can download or reset anytime.

### Optional: Docker

```bash
cp .env.example .env
docker compose up --build
```

### Optional: GitHub Token

GitHub Trending works without any token. To also query the GitHub Search API for `topic:agent-skills` without hitting shared IP rate limits, add `GITHUB_TOKEN` in `.env` or under **Sources** in the UI (stored server-side only and never echoed back to the browser).

## Repository Layout

```text
signal-desk/
├── config/                 # PR-friendly JSON data (sources, models, deals, radar, influencers, profile template)
├── scripts/collector.mjs   # Zero-dependency RSS/Atom/JSON/YouTube/GitHub Trending collector
├── server.mjs              # Lightweight local HTTP API + static server
├── public/                 # Modular ES-module SPA, SVG charts, light/dark CSS tokens
├── tests/                  # Built-in node:test unit tests
├── .github/workflows/      # CI tests + optional daily refresh workflow
├── docs/                   # Screenshots for README
├── Dockerfile
└── docker-compose.yml
```

## Scripts

| Command | Description |
| --- | --- |
| `npm start` | Starts Signal Desk on `http://127.0.0.1:4310` |
| `npm run refresh` | Pulls all enabled live feeds and writes `data/digest.json` + dated archive |
| `npm test` | Runs unit tests for parsers, sanitization, classification, and deduplication |

## Privacy & Security

- Binds to `127.0.0.1` by default.
- `data/profile.json`, `data/user-state.json`, and `.env` are gitignored.
- All feed titles, summaries, repo descriptions, and user text are HTML-escaped before rendering.
- External URLs are restricted to `http:` and `https:` schemes.
- GitHub tokens saved via the UI are stored server-side and never returned in GET API responses.
- YouTube embeds use `youtube-nocookie.com` and load only on click (zero autoplay).

## License

MIT — see [LICENSE](./LICENSE).
