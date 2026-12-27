/**
 * Signal Desk (Open-Source Edition) — zero-dependency local HTTP server.
 * Serves the SPA from ./public, manages live refresh, persistent state,
 * custom sources, gitignored BYO career profile (./data/profile.json), and exports.
 */
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  collectDigest,
  loadConfigs,
  loadProfile,
  safeUrl,
  writeDigestFiles
} from './scripts/collector.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const DIGEST_PATH = path.join(DATA_DIR, 'digest.json');
const EDITIONS_DIR = path.join(DATA_DIR, 'editions');
const STATE_PATH = path.join(DATA_DIR, 'user-state.json');
const PROFILE_OVERRIDE_PATH = path.join(DATA_DIR, 'profile.json');

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 4310);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
};

const DEFAULT_STATE = {
  bookmarks: [],
  readStoryIds: [],
  watchedVideoIds: [],
  completedActionIds: [],
  disabledSourceIds: [],
  customSources: [],
  theme: 'light',
  autoRefreshMinutes: 30,
  githubToken: ''
};

let refreshInFlight = null;

async function readJson(filePath, fallback) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

async function writeJson(filePath, value) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(value, null, 2), 'utf8');
}

async function getUserState() {
  const saved = await readJson(STATE_PATH, {});
  return {
    ...DEFAULT_STATE,
    ...saved,
    bookmarks: Array.isArray(saved.bookmarks) ? saved.bookmarks : [],
    readStoryIds: Array.isArray(saved.readStoryIds) ? saved.readStoryIds : [],
    watchedVideoIds: Array.isArray(saved.watchedVideoIds) ? saved.watchedVideoIds : [],
    completedActionIds: Array.isArray(saved.completedActionIds) ? saved.completedActionIds : [],
    disabledSourceIds: Array.isArray(saved.disabledSourceIds) ? saved.disabledSourceIds : [],
    customSources: Array.isArray(saved.customSources) ? saved.customSources : []
  };
}

function publicState(state) {
  const { githubToken, ...rest } = state;
  return {
    ...rest,
    hasGithubToken: Boolean(githubToken || process.env.GITHUB_TOKEN)
  };
}

async function mergedSources(state) {
  const { sources } = await loadConfigs();
  const disabled = new Set(state.disabledSourceIds);
  const all = [...sources, ...state.customSources];
  return all.map((s) => ({ ...s, enabled: !disabled.has(s.id) }));
}

function sendJson(res, status, data, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(JSON.stringify(data));
}

async function readBody(req, limitBytes = 512 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limitBytes) {
      const err = new Error('Request body too large');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? JSON.parse(text) : {};
}

async function listEditions() {
  try {
    const entries = await fs.readdir(EDITIONS_DIR);
    return entries
      .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
      .map((f) => f.replace(/\.json$/, ''))
      .sort()
      .reverse();
  } catch {
    return [];
  }
}

async function ensureDigest() {
  const existing = await readJson(DIGEST_PATH, null);
  const profile = await loadProfile();
  if (existing && Array.isArray(existing.stories)) {
    return { ...existing, careerProfile: profile };
  }
  const state = await getUserState();
  const digest = await collectDigest({
    sources: await mergedSources(state),
    githubToken: state.githubToken || process.env.GITHUB_TOKEN || ''
  });
  await writeDigestFiles(digest);
  return digest;
}

function validateProfile(profile) {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) {
    return 'Profile JSON must be an object.';
  }
  if (!profile.name || typeof profile.name !== 'string') {
    return 'Profile requires a string "name" field.';
  }
  const arrayKeys = ['stackReadiness', 'weeklyActions', 'careerPaths', 'upgradeRoadmap', 'predictions', 'recommendedSkills', 'projectPlaybooks'];
  for (const key of arrayKeys) {
    if (profile[key] != null && !Array.isArray(profile[key])) {
      return `"${key}" must be an array.`;
    }
  }
  return null;
}

function buildMarkdownExport(digest) {
  const lines = [
    `# Signal Desk — Daily Tech Briefing (${digest.editionDate})`,
    '',
    `Updated: ${digest.updatedAt} · Live sources: ${digest.liveSourceCount}/${digest.totalSourceCount}`,
    `Stories: ${digest.stories.length} · Videos: ${digest.videos.length} · Repos & Skills: ${digest.repos.length}`,
    '',
    '## Web Dev Pulse',
    `**${digest.webDevPulse.verdict}** — ${digest.webDevPulse.summary}`,
    '',
    '## AI Model Tracker',
    '| Model | Lab | AA v5.1 | Input | Output | Context |',
    '| --- | --- | ---: | ---: | ---: | --- |',
    ...digest.models.map((m) => `| ${m.name} | ${m.lab} | ${m.aaIndex ?? '—'} | ${m.inputPrice ?? '—'} | ${m.outputPrice ?? '—'} | ${m.context} |`),
    ''
  ];

  for (const [key, label] of [['ai', 'AI Models'], ['it', 'IT & Security'], ['web', 'Web Dev'], ['tech', 'New Tech'], ['research', 'Research']]) {
    lines.push(`## ${label}`);
    for (const s of digest.stories.filter((x) => x.category === key).slice(0, 12)) {
      lines.push(`- [${s.title}](${s.url}) — *${s.source}* (${s.publishedAt.slice(0, 10)})`);
    }
    lines.push('');
  }

  lines.push('## Active AI Provider Deals');
  for (const d of digest.deals || []) {
    lines.push(`- **${d.provider} — ${d.title}** (${d.window}): ${d.summary}`);
  }
  lines.push('', '## Underground & Early Radar');
  for (const u of digest.underground || []) {
    lines.push(`- [${u.name}](${u.url}) [${u.category}] — ${u.whyFuture}`);
  }
  if (digest.careerProfile) {
    lines.push('', `## Career Forecast (${digest.careerProfile.name})`, digest.careerProfile.summary || '');
    for (const a of digest.careerProfile.weeklyActions || []) lines.push(`- [ ] **${a.title}** — ${a.detail}`);
  }
  return `${lines.join('\n')}\n`;
}

async function handleApi(req, res, url) {
  const { pathname, searchParams } = url;

  if (pathname === '/api/health' && req.method === 'GET') {
    return sendJson(res, 200, { ok: true, time: new Date().toISOString() });
  }

  if (pathname === '/api/digest' && req.method === 'GET') {
    const dateParam = searchParams.get('date');
    if (dateParam) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
        return sendJson(res, 400, { error: 'Invalid date format (expected YYYY-MM-DD).' });
      }
      const resolved = path.resolve(EDITIONS_DIR, `${dateParam}.json`);
      if (!resolved.startsWith(EDITIONS_DIR + path.sep)) {
        return sendJson(res, 400, { error: 'Invalid edition path.' });
      }
      const edition = await readJson(resolved, null);
      if (!edition) return sendJson(res, 404, { error: `No edition archived for ${dateParam}.` });
      return sendJson(res, 200, { ...edition, careerProfile: await loadProfile() });
    }
    return sendJson(res, 200, await ensureDigest());
  }

  if (pathname === '/api/editions' && req.method === 'GET') {
    return sendJson(res, 200, { editions: await listEditions() });
  }

  if (pathname === '/api/profile' && req.method === 'GET') {
    return sendJson(res, 200, { profile: await loadProfile() });
  }

  if (pathname === '/api/profile' && req.method === 'POST') {
    const body = await readBody(req);
    const err = validateProfile(body.profile);
    if (err) return sendJson(res, 400, { error: err });
    const clean = {
      name: String(body.profile.name).slice(0, 80),
      title: String(body.profile.title || '').slice(0, 120),
      location: String(body.profile.location || '').slice(0, 120),
      sourceFile: 'data/profile.json (local, gitignored)',
      isTemplate: false,
      summary: String(body.profile.summary || '').slice(0, 1200),
      stackReadiness: body.profile.stackReadiness || [],
      weeklyActions: body.profile.weeklyActions || [],
      careerPaths: body.profile.careerPaths || [],
      upgradeRoadmap: body.profile.upgradeRoadmap || [],
      predictions: body.profile.predictions || [],
      recommendedSkills: body.profile.recommendedSkills || [],
      projectPlaybooks: body.profile.projectPlaybooks || []
    };
    await writeJson(PROFILE_OVERRIDE_PATH, clean);
    return sendJson(res, 200, { profile: clean });
  }

  if (pathname === '/api/profile' && req.method === 'DELETE') {
    try { await fs.unlink(PROFILE_OVERRIDE_PATH); } catch { /* ignore if absent */ }
    return sendJson(res, 200, { profile: await loadProfile() });
  }

  if (pathname === '/api/refresh' && req.method === 'POST') {
    if (!refreshInFlight) {
      refreshInFlight = (async () => {
        const state = await getUserState();
        const digest = await collectDigest({
          sources: await mergedSources(state),
          githubToken: state.githubToken || process.env.GITHUB_TOKEN || ''
        });
        await writeDigestFiles(digest);
        return digest;
      })().finally(() => {
        refreshInFlight = null;
      });
    }
    return sendJson(res, 200, await refreshInFlight);
  }

  if (pathname === '/api/state' && req.method === 'GET') {
    return sendJson(res, 200, publicState(await getUserState()));
  }

  if (pathname === '/api/state' && req.method === 'POST') {
    const body = await readBody(req);
    const state = await getUserState();
    if (Array.isArray(body.bookmarks)) state.bookmarks = body.bookmarks.slice(0, 500);
    if (Array.isArray(body.readStoryIds)) state.readStoryIds = body.readStoryIds.slice(0, 2000);
    if (Array.isArray(body.watchedVideoIds)) state.watchedVideoIds = body.watchedVideoIds.slice(0, 500);
    if (Array.isArray(body.completedActionIds)) state.completedActionIds = body.completedActionIds.slice(0, 200);
    if (body.theme === 'light' || body.theme === 'dark') state.theme = body.theme;
    if (Number.isFinite(body.autoRefreshMinutes)) {
      state.autoRefreshMinutes = Math.max(0, Math.min(240, Math.round(body.autoRefreshMinutes)));
    }
    await writeJson(STATE_PATH, state);
    return sendJson(res, 200, publicState(state));
  }

  if (pathname === '/api/sources' && req.method === 'GET') {
    const state = await getUserState();
    return sendJson(res, 200, {
      sources: await mergedSources(state),
      hasGithubToken: Boolean(state.githubToken || process.env.GITHUB_TOKEN)
    });
  }

  if (pathname === '/api/sources' && req.method === 'POST') {
    const body = await readBody(req);
    const state = await getUserState();

    if (body.action === 'toggle' && typeof body.id === 'string') {
      const set = new Set(state.disabledSourceIds);
      if (body.enabled) set.delete(body.id);
      else set.add(body.id);
      state.disabledSourceIds = [...set];
      await writeJson(STATE_PATH, state);
      return sendJson(res, 200, { sources: await mergedSources(state) });
    }

    if (body.action === 'add') {
      const name = String(body.name || '').trim().slice(0, 60);
      const type = ['rss', 'atom', 'youtube'].includes(body.type) ? body.type : 'rss';
      const category = ['ai', 'it', 'web', 'tech', 'research', 'videos'].includes(body.category)
        ? body.category
        : (type === 'youtube' ? 'videos' : 'it');
      let targetUrl = '';
      if (type === 'youtube') {
        const channelId = String(body.channelId || '').trim();
        if (!/^UC[a-zA-Z0-9_-]{18,28}$/.test(channelId)) {
          return sendJson(res, 400, { error: 'Enter a valid YouTube channel ID (starts with UC…).' });
        }
        targetUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;
      } else {
        targetUrl = safeUrl(String(body.url || '').trim()) || '';
        if (!targetUrl) return sendJson(res, 400, { error: 'Enter a valid http:// or https:// feed URL.' });
      }
      if (!name) return sendJson(res, 400, { error: 'Provide a source name.' });
      const id = `custom-${Date.now().toString(36)}`;
      state.customSources.push({
        id,
        name,
        type,
        category,
        url: targetUrl,
        description: String(body.description || 'Custom user source.').trim().slice(0, 140),
        custom: true,
        enabled: true
      });
      await writeJson(STATE_PATH, state);
      return sendJson(res, 201, { sources: await mergedSources(state), addedId: id });
    }

    if (body.action === 'remove' && typeof body.id === 'string') {
      state.customSources = state.customSources.filter((s) => s.id !== body.id);
      state.disabledSourceIds = state.disabledSourceIds.filter((id) => id !== body.id);
      await writeJson(STATE_PATH, state);
      return sendJson(res, 200, { sources: await mergedSources(state) });
    }

    if (body.action === 'token') {
      state.githubToken = String(body.githubToken || '').trim();
      await writeJson(STATE_PATH, state);
      return sendJson(res, 200, { hasGithubToken: Boolean(state.githubToken || process.env.GITHUB_TOKEN) });
    }

    return sendJson(res, 400, { error: 'Unsupported source action.' });
  }

  if (pathname === '/api/export' && req.method === 'GET') {
    const format = searchParams.get('format') === 'json' ? 'json' : 'md';
    const digest = await ensureDigest();
    if (format === 'json') {
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="signal-desk-${digest.editionDate}.json"`,
        'X-Content-Type-Options': 'nosniff'
      });
      return res.end(JSON.stringify(digest, null, 2));
    }
    res.writeHead(200, {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Content-Disposition': `attachment; filename="signal-desk-${digest.editionDate}.md"`,
      'X-Content-Type-Options': 'nosniff'
    });
    return res.end(buildMarkdownExport(digest));
  }

  return sendJson(res, 404, { error: 'API route not found.' });
}

async function handleStatic(req, res, url) {
  let reqPath = decodeURIComponent(url.pathname);
  if (reqPath === '/') reqPath = '/index.html';
  const normalized = path.normalize(reqPath).replace(/^(\.\.(\/|\\|$))+/, '');
  const fullPath = path.resolve(PUBLIC_DIR, `.${normalized.startsWith(path.sep) ? normalized : path.sep + normalized}`);
  if (!fullPath.startsWith(PUBLIC_DIR + path.sep) && fullPath !== path.join(PUBLIC_DIR, 'index.html')) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Forbidden');
  }
  try {
    const data = await fs.readFile(fullPath);
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300'
    });
    res.end(data);
  } catch {
    if (!path.extname(reqPath)) {
      const indexData = await fs.readFile(path.join(PUBLIC_DIR, 'index.html'));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
      return res.end(indexData);
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || `${HOST}:${PORT}`}`);
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    return await handleStatic(req, res, url);
  } catch (err) {
    return sendJson(res, err?.statusCode || 500, { error: err?.message || 'Internal server error.' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Signal Desk running at http://${HOST}:${PORT}`);
});
