/**
 * Signal Desk (Open-Source Edition) — live feed collector.
 * Loads curated public datasets from ./config/*.json and optional private
 * user career profile from ./data/profile.json (falls back to config/profile.example.json).
 * Zero external runtime dependencies.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_DIR = path.join(ROOT, 'config');
const DATA_DIR = path.join(ROOT, 'data');
const DIGEST_PATH = path.join(DATA_DIR, 'digest.json');
const EDITIONS_DIR = path.join(DATA_DIR, 'editions');
const PROFILE_OVERRIDE_PATH = path.join(DATA_DIR, 'profile.json');
const SEED_JS_PATH = path.join(ROOT, 'public', 'js', 'seed-data.js');

const USER_AGENT = 'Mozilla/5.0 (compatible; SignalDesk/1.0; +https://github.com/signal-desk)';

async function loadJson(filePath, fallback) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export async function loadConfigs() {
  const [sources, models, deals, underground, influencers, curatedSkills, webDevPulse, profile] = await Promise.all([
    loadJson(path.join(CONFIG_DIR, 'sources.json'), []),
    loadJson(path.join(CONFIG_DIR, 'models.json'), []),
    loadJson(path.join(CONFIG_DIR, 'deals.json'), []),
    loadJson(path.join(CONFIG_DIR, 'underground.json'), []),
    loadJson(path.join(CONFIG_DIR, 'influencers.json'), []),
    loadJson(path.join(CONFIG_DIR, 'curated-skills.json'), []),
    loadJson(path.join(CONFIG_DIR, 'web-pulse.json'), { verdict: '', summary: '', pillars: [] }),
    loadProfile()
  ]);
  return { sources, models, deals, underground, influencers, curatedSkills, webDevPulse, profile };
}

export async function loadProfile() {
  const custom = await loadJson(PROFILE_OVERRIDE_PATH, null);
  if (custom && typeof custom === 'object') {
    return { ...custom, isTemplate: false };
  }
  return await loadJson(path.join(CONFIG_DIR, 'profile.example.json'), null);
}

export function decodeEntities(str = '') {
  return String(str)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, '&');
}

export function stripHtml(str = '') {
  return decodeEntities(String(str))
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripEmoji(str = '') {
  return String(str)
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function clampSummary(text = '', maxLen = 220) {
  const clean = stripEmoji(stripHtml(text));
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;
  const slice = clean.slice(0, maxLen);
  const lastSpace = slice.lastIndexOf(' ');
  return `${slice.slice(0, lastSpace > 120 ? lastSpace : maxLen).trim()}…`;
}

function getTagContent(block, tag) {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = block.match(re);
  return m ? m[1] : '';
}

function getTagAttr(block, tag, attr) {
  const re = new RegExp(`<${tag}[^>]*\\s${attr}=["']([^"']+)["'][^>]*\\/?>`, 'i');
  const m = block.match(re);
  return m ? decodeEntities(m[1]) : '';
}

export function safeUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}

function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function normalizeDate(val) {
  if (!val) return new Date().toISOString();
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

function makeId(prefix, key) {
  const slug = String(key || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  let hash = 0;
  for (const ch of String(key || '')) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return `${prefix}-${slug}-${hash.toString(36)}`;
}

export function classifyCategory(title = '', summary = '', fallback = 'it') {
  const text = `${title} ${summary}`.toLowerCase();
  if (/\b(arxiv|paper|preprint|theorem|dataset|ablation)\b/.test(text) && fallback === 'research') {
    return 'research';
  }
  if (/\b(claude|gpt-?\d|openai|anthropic|gemini|deepmind|llm|mistral|qwen|deepseek|llama|muse glimmer|transformer|reasoning model|inference|fine-tun|benchmark|agentic|ai model|diffusion|multimodal|open-weight|open weight|ai chatbot|ai-powered|ai coding|ai agent|copilot)\b/.test(text)) {
    return 'ai';
  }
  if (/\b(cve-|breach|ransomware|malware|zero-day|0-day|vulnerability|exploit|outage|patch|cyber|phishing|ddos|hacked|security|collision attack|sha-?512|cryptanalysis|leaked|source code|40c3|chaos communication|linux|kernel|cloud|aws|azure|gcp|kubernetes|docker|postgres|sqlite|database|dns|bgp|firewall|auth)\b/.test(text)) {
    return 'it';
  }
  if (/\b(react|next\.?js|vite|rolldown|svelte|vue|angular|astro|css|html|javascript|typescript|bun|deno|node\.?js|webpack|tailwind|browser|webgpu|wasm|webassembly|frontend|backend|fullstack|tanstack|htmx|dom|http|svg|web dev|web framework|coding|developer|programming|rust|python|go\b)\b/.test(text)) {
    return 'web';
  }
  if (/\b(quantum|robot|humanoid|chip|semiconductor|nvidia|amd|intel|tsmc|risc-v|silicon|euv|fusion|battery|satellite|space|spacex|hardware|photonic|npu|solid-state|drone|bci|biotech|ev\b|evs|deep-sea|mining|gadget|iphone|android|vr|ar)\b/.test(text)) {
    return 'tech';
  }
  return fallback;
}

export function parseRssOrAtom(xml, source) {
  const items = [];
  const isAtom = /<entry[\s>]/i.test(xml);
  const blocks = xml.match(isAtom ? /<entry[\s>][\s\S]*?<\/entry>/gi : /<item[\s>][\s\S]*?<\/item>/gi) || [];

  for (const block of blocks) {
    const title = stripEmoji(stripHtml(getTagContent(block, 'title')));
    if (!title) continue;
    let url = '';
    if (isAtom) {
      const alt = block.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["'][^>]*\/?>/i);
      const any = block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
      url = decodeEntities((alt && alt[1]) || (any && any[1]) || '');
    } else {
      url = decodeEntities(getTagContent(block, 'link')).trim();
    }
    const cleanUrl = safeUrl(url);
    if (!cleanUrl) continue;

    const rawSummary = getTagContent(block, 'description')
      || getTagContent(block, 'summary')
      || getTagContent(block, 'content:encoded')
      || getTagContent(block, 'content')
      || '';
    const pubDate = getTagContent(block, 'pubDate')
      || getTagContent(block, 'published')
      || getTagContent(block, 'updated')
      || getTagContent(block, 'dc:date');
    const author = stripHtml(getTagContent(block, 'author') || getTagContent(block, 'dc:creator'));
    const summary = clampSummary(rawSummary);
    const category = source.category === 'research'
      ? 'research'
      : classifyCategory(title, summary, source.category);

    items.push({
      id: makeId(source.id, cleanUrl),
      title,
      url: cleanUrl,
      domain: domainOf(cleanUrl),
      source: source.name,
      sourceId: source.id,
      category,
      summary: summary || `Reported by ${source.name}. Open the source link for full coverage.`,
      author: author || source.name,
      publishedAt: normalizeDate(pubDate),
      score: null,
      comments: null,
      commentsUrl: null,
      tags: []
    });
  }
  return items.slice(0, 16);
}

export function parseYouTubeFeed(xml, source) {
  const videos = [];
  const entries = xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  for (const entry of entries) {
    const videoId = stripHtml(getTagContent(entry, 'yt:videoId'));
    const title = stripEmoji(stripHtml(getTagContent(entry, 'title')));
    if (!videoId || !title) continue;
    const channel = (stripHtml(getTagContent(entry, 'name')) || source.name).replace(/․/g, '.');
    const publishedAt = normalizeDate(getTagContent(entry, 'published') || getTagContent(entry, 'updated'));
    const rawDesc = getTagContent(entry, 'media:description') || '';
    const thumbAttr = getTagAttr(entry, 'media:thumbnail', 'url');
    const thumb = safeUrl(thumbAttr) || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    const viewsMatch = entry.match(/<media:statistics[^>]*views=["'](\d+)["']/i);
    const views = viewsMatch ? parseInt(viewsMatch[1], 10) : null;
    const url = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;

    const fallbackCat = source.id === 'yt-traversy' || source.id === 'yt-theo' || source.id === 'yt-syntax'
      ? 'web'
      : source.id === 'yt-fireship' || source.id === 'yt-primeagen'
        ? 'it'
        : 'ai';
    videos.push({
      id: `yt-${videoId}`,
      videoId,
      title,
      channel,
      sourceId: source.id,
      url,
      embedUrl: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?rel=0`,
      thumbnail: thumb,
      publishedAt,
      views,
      summary: clampSummary(rawDesc, 190) || `New upload from ${channel}.`,
      category: classifyCategory(title, rawDesc, fallbackCat)
    });
  }
  return videos.slice(0, 6);
}

export function parseGitHubTrending(html) {
  const repos = [];
  const articles = html.match(/<article[^>]*class=["'][^"']*Box-row[^"']*["'][^>]*>[\s\S]*?<\/article>/gi) || [];
  for (const art of articles) {
    const linkMatch = art.match(/<h2[^>]*>[\s\S]*?<a[^>]*href=["']\/([^"'/?#]+\/[^"'/?#]+)["']/i);
    if (!linkMatch) continue;
    const slug = linkMatch[1].trim();
    const [owner, repo] = slug.split('/');
    if (!owner || !repo) continue;

    const descMatch = art.match(/<p[^>]*class=["'][^"']*col-9[^"']*["'][^>]*>([\s\S]*?)<\/p>/i);
    const description = descMatch ? stripEmoji(clampSummary(descMatch[1], 220)) : '';
    const langMatch = art.match(/itemprop=["']programmingLanguage["'][^>]*>([^<]+)</i);
    const language = langMatch ? stripHtml(langMatch[1]) : null;
    const totalMatch = art.match(/href=["']\/[^"']+\/stargazers["'][^>]*>[\s\S]*?([0-9,]+)\s*<\/a>/i);
    const stars = totalMatch ? parseInt(totalMatch[1].replace(/,/g, ''), 10) : null;
    const todayMatch = art.match(/([0-9,]+)\s+stars?\s+today/i);
    const starsToday = todayMatch ? parseInt(todayMatch[1].replace(/,/g, ''), 10) : null;

    const hay = `${slug} ${description}`.toLowerCase();
    let kind = 'Trending';
    if (/\b(mcp|model context protocol)\b/.test(hay)) kind = 'MCP Server';
    else if (/\b(skill|skills|skill\.md)\b/.test(hay)) kind = 'Skill Pack';
    else if (/\b(agent|agentic|claude code|codex|harness|swarm|copilot)\b/.test(hay)) kind = 'Agent Harness';
    else if (/\b(security|scanner|vuln|pentest|sandbox|auth)\b/.test(hay)) kind = 'Security';
    else if (/\b(llm|inference|transformer|model|rag|embedding)\b/.test(hay)) kind = 'AI Tooling';
    else if (/\b(react|vite|css|next\.js|web|browser|ui)\b/.test(hay)) kind = 'Web Dev';

    const installCmd = kind === 'Skill Pack'
      ? `npx skills add ${slug}`
      : `git clone https://github.com/${slug}.git`;

    repos.push({
      id: slug,
      name: slug,
      owner,
      repo,
      kind,
      language,
      stars,
      starsLabel: stars != null ? stars.toLocaleString('en-US') : null,
      starsToday,
      description: description || 'Trending repository on GitHub today.',
      installCmd,
      url: `https://github.com/${slug}`,
      source: 'GitHub Trending'
    });
  }
  return repos.slice(0, 20);
}

async function fetchText(url, timeoutMs = 9000, extraHeaders = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': USER_AGENT, Accept: '*/*', ...extraHeaders }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJson(url, timeoutMs = 9000, extraHeaders = {}) {
  const txt = await fetchText(url, timeoutMs, { Accept: 'application/json', ...extraHeaders });
  return JSON.parse(txt);
}

async function fetchHackerNews(source) {
  const ids = await fetchJson(source.url, 8000);
  const top = (Array.isArray(ids) ? ids : []).slice(0, 22);
  const settled = await Promise.allSettled(
    top.map((id) => fetchJson(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, 6000))
  );
  const items = [];
  for (const r of settled) {
    if (r.status !== 'fulfilled' || !r.value || !r.value.title) continue;
    const it = r.value;
    const targetUrl = safeUrl(it.url) || `https://news.ycombinator.com/item?id=${it.id}`;
    const summary = it.text
      ? clampSummary(it.text)
      : `Ranked on Hacker News with ${it.score ?? 0} points and ${it.descendants ?? 0} comments.`;
    items.push({
      id: `hn-${it.id}`,
      title: stripEmoji(stripHtml(it.title)),
      url: targetUrl,
      domain: domainOf(targetUrl),
      source: source.name,
      sourceId: source.id,
      category: classifyCategory(it.title, summary, source.category),
      summary,
      author: it.by || 'HN',
      publishedAt: it.time ? new Date(it.time * 1000).toISOString() : new Date().toISOString(),
      score: typeof it.score === 'number' ? it.score : null,
      comments: typeof it.descendants === 'number' ? it.descendants : null,
      commentsUrl: `https://news.ycombinator.com/item?id=${it.id}`,
      tags: []
    });
  }
  return items;
}

async function fetchLobsters(source) {
  const rows = await fetchJson(source.url, 8000);
  if (!Array.isArray(rows)) return [];
  return rows.slice(0, 14).map((r) => {
    const cleanUrl = safeUrl(r.url) || safeUrl(r.comments_url);
    if (!cleanUrl) return null;
    const tags = Array.isArray(r.tags) ? r.tags.slice(0, 3) : [];
    const summary = r.description
      ? clampSummary(r.description)
      : `Discussed on Lobsters${tags.length ? ` under ${tags.join(', ')}` : ''} (${r.score ?? 0} pts).`;
    return {
      id: `lob-${r.short_id || makeId('lob', cleanUrl)}`,
      title: stripEmoji(stripHtml(r.title || '')),
      url: cleanUrl,
      domain: domainOf(cleanUrl),
      source: source.name,
      sourceId: source.id,
      category: classifyCategory(`${r.title} ${tags.join(' ')}`, summary, source.category),
      summary,
      author: typeof r.submitter_user === 'string' ? r.submitter_user : (r.submitter_user?.username || 'Lobsters'),
      publishedAt: normalizeDate(r.created_at),
      score: typeof r.score === 'number' ? r.score : null,
      comments: typeof r.comment_count === 'number' ? r.comment_count : null,
      commentsUrl: safeUrl(r.comments_url),
      tags
    };
  }).filter(Boolean);
}

async function fetchDevTo(source) {
  const rows = await fetchJson(source.url, 8000);
  if (!Array.isArray(rows)) return [];
  return rows.slice(0, 14).map((r) => {
    const cleanUrl = safeUrl(r.url);
    if (!cleanUrl) return null;
    const tags = Array.isArray(r.tag_list) ? r.tag_list.slice(0, 3) : [];
    const summary = clampSummary(r.description || '') || `Article on Dev.to (${r.reading_time_minutes || '?'} min read).`;
    return {
      id: `devto-${r.id}`,
      title: stripEmoji(stripHtml(r.title || '')),
      url: cleanUrl,
      domain: domainOf(cleanUrl),
      source: source.name,
      sourceId: source.id,
      category: classifyCategory(`${r.title} ${tags.join(' ')}`, summary, source.category),
      summary,
      author: r.user?.name || r.user?.username || 'Dev.to',
      publishedAt: normalizeDate(r.published_timestamp || r.published_at),
      score: typeof r.positive_reactions_count === 'number' ? r.positive_reactions_count : null,
      comments: typeof r.comments_count === 'number' ? r.comments_count : null,
      commentsUrl: cleanUrl,
      tags
    };
  }).filter(Boolean);
}

async function fetchGitHubSearchSkills(token) {
  if (!token) return [];
  const q = encodeURIComponent('(topic:agent-skills OR topic:mcp-server OR "SKILL.md") pushed:>2026-10-01');
  const data = await fetchJson(
    `https://api.github.com/search/repositories?q=${q}&sort=updated&per_page=10`,
    9000,
    { Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' }
  );
  const rows = Array.isArray(data.items) ? data.items : [];
  return rows.map((r) => ({
    id: r.full_name,
    name: r.full_name,
    owner: r.owner?.login || '',
    repo: r.name,
    kind: (r.topics || []).includes('mcp-server') ? 'MCP Server' : 'Skill Pack',
    language: r.language || null,
    stars: typeof r.stargazers_count === 'number' ? r.stargazers_count : null,
    starsLabel: typeof r.stargazers_count === 'number' ? r.stargazers_count.toLocaleString('en-US') : null,
    starsToday: null,
    description: clampSummary(r.description || '') || 'Recently updated agent skill or MCP repository.',
    installCmd: `npx skills add ${r.full_name}`,
    url: safeUrl(r.html_url) || `https://github.com/${r.full_name}`,
    source: 'GitHub Search API'
  }));
}

export function dedupeByUrl(items) {
  const seen = new Set();
  const out = [];
  for (const it of items) {
    const key = String(it.url || '').replace(/#.*$/, '').replace(/\/$/, '').toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(it);
  }
  return out;
}

export async function collectDigest({ sources, githubToken = process.env.GITHUB_TOKEN || '' } = {}) {
  const cfg = await loadConfigs();
  const activeSources = (sources || cfg.sources).filter((s) => s.enabled !== false);
  const status = [];
  const stories = [];
  const videos = [];
  let trendingRepos = [];

  const tasks = activeSources.map(async (source) => {
    const started = Date.now();
    try {
      let count = 0;
      if (source.type === 'hn') {
        const res = await fetchHackerNews(source);
        stories.push(...res);
        count = res.length;
      } else if (source.type === 'lobsters') {
        const res = await fetchLobsters(source);
        stories.push(...res);
        count = res.length;
      } else if (source.type === 'devto') {
        const res = await fetchDevTo(source);
        stories.push(...res);
        count = res.length;
      } else if (source.type === 'youtube') {
        const xml = await fetchText(source.url, 9000);
        const res = parseYouTubeFeed(xml, source);
        videos.push(...res);
        count = res.length;
      } else if (source.type === 'github-trending') {
        const html = await fetchText(source.url, 12000);
        const res = parseGitHubTrending(html);
        trendingRepos.push(...res);
        count = res.length;
      } else {
        const xml = await fetchText(source.url, 10000);
        const res = parseRssOrAtom(xml, source);
        stories.push(...res);
        count = res.length;
      }
      status.push({
        id: source.id,
        name: source.name,
        type: source.type,
        ok: true,
        count,
        latencyMs: Date.now() - started,
        error: null
      });
    } catch (err) {
      status.push({
        id: source.id,
        name: source.name,
        type: source.type,
        ok: false,
        count: 0,
        latencyMs: Date.now() - started,
        error: err?.message || 'Fetch failed'
      });
    }
  });

  await Promise.allSettled(tasks);

  let tokenSkills = [];
  if (githubToken) {
    try {
      tokenSkills = await fetchGitHubSearchSkills(githubToken);
    } catch (err) {
      status.push({ id: 'gh-api', name: 'GitHub Skills API', type: 'api', ok: false, count: 0, latencyMs: 0, error: err?.message || 'API error' });
    }
  }

  const dedupedStories = dedupeByUrl(stories)
    .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
  const dedupedVideos = dedupeByUrl(videos)
    .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());

  const seenRepos = new Set();
  const repos = [];
  for (const r of [...trendingRepos, ...tokenSkills, ...cfg.curatedSkills]) {
    const key = r.id.toLowerCase();
    if (seenRepos.has(key)) continue;
    seenRepos.add(key);
    repos.push(r);
  }

  const updatedAt = new Date().toISOString();
  const editionDate = updatedAt.slice(0, 10);

  return {
    editionDate,
    updatedAt,
    liveSourceCount: status.filter((s) => s.ok).length,
    totalSourceCount: status.length,
    sourceStatus: status.sort((a, b) => a.name.localeCompare(b.name)),
    webDevPulse: cfg.webDevPulse,
    models: cfg.models,
    deals: cfg.deals,
    underground: cfg.underground,
    influencers: cfg.influencers,
    careerProfile: cfg.profile,
    stories: dedupedStories,
    videos: dedupedVideos,
    repos
  };
}

export async function writeDigestFiles(digest) {
  await fs.mkdir(EDITIONS_DIR, { recursive: true });
  await fs.mkdir(path.dirname(SEED_JS_PATH), { recursive: true });
  await fs.writeFile(DIGEST_PATH, JSON.stringify(digest, null, 2), 'utf8');
  await fs.writeFile(path.join(EDITIONS_DIR, `${digest.editionDate}.json`), JSON.stringify(digest, null, 2), 'utf8');
  await fs.writeFile(
    SEED_JS_PATH,
    `// Auto-generated local snapshot (${digest.updatedAt}).\nwindow.__SIGNAL_DESK_SEED__ = ${JSON.stringify(digest)};\n`,
    'utf8'
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const shouldWrite = process.argv.includes('--write');
  const digest = await collectDigest();
  if (shouldWrite) {
    await writeDigestFiles(digest);
    console.log(`Wrote digest for ${digest.editionDate}: ${digest.stories.length} stories, ${digest.videos.length} videos, ${digest.repos.length} repos (${digest.liveSourceCount}/${digest.totalSourceCount} sources OK).`);
  } else {
    console.log(JSON.stringify({ editionDate: digest.editionDate, liveSourceCount: digest.liveSourceCount, totalSourceCount: digest.totalSourceCount, stories: digest.stories.length, videos: digest.videos.length, repos: digest.repos.length }, null, 2));
  }
}
