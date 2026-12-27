/**
 * Signal Desk client application controller.
 * Hash-routed SPA with server persistence (and seamless seed-data fallback).
 */
import { icons } from './icons.js';
import {
  CATEGORY_LABELS,
  esc,
  fmtDateTime,
  renderFeed,
  renderForecast,
  renderModels,
  renderRepos,
  renderSources,
  renderToday,
  renderVideos,
  safeHref
} from './views.js';

const LS_KEY = 'signal_desk_local_state_v1';
const LS_PROFILE_KEY = 'signal_desk_local_profile_v1';
const VALID_ROUTES = new Set(['today', 'forecast', 'feed', 'models', 'repos', 'videos', 'sources']);

const app = {
  digest: null,
  sources: [],
  editions: [],
  selectedEdition: null,
  offlineMode: false,
  refreshing: false,
  addSourceError: '',
  confirmReset: false,
  autoRefreshTimer: null,
  activeVideoId: null,
  lastFocusedEl: null,
  state: {
    bookmarks: [],
    readStoryIds: [],
    watchedVideoIds: [],
    completedActionIds: [],
    theme: 'light',
    autoRefreshMinutes: 30,
    hasGithubToken: false
  },
  forecastState: {
    pathTag: 'All',
    projectGroup: 'All',
    skillRole: 'All'
  },
  modelState: {
    tier: 'All',
    sort: 'score',
    dealType: 'All'
  },
  feedState: {
    cat: 'all',
    query: '',
    sort: 'latest',
    selectedId: null,
    mobileDetailOpen: false
  },
  repoState: {
    tab: 'trending',
    kind: 'All',
    language: 'All',
    sort: 'today',
    query: ''
  },
  videoState: {
    tab: 'youtube',
    channel: 'All',
    unwatchedOnly: false,
    query: '',
    limit: 12,
    platform: 'All',
    topic: 'All'
  }
};

function loadLocalFallbackState() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveLocalFallbackState() {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify({
      bookmarks: app.state.bookmarks,
      readStoryIds: app.state.readStoryIds,
      watchedVideoIds: app.state.watchedVideoIds,
      completedActionIds: app.state.completedActionIds,
      theme: app.state.theme,
      autoRefreshMinutes: app.state.autoRefreshMinutes
    }));
  } catch {
    // ignore quota issues
  }
}

async function persistState(partial = {}) {
  Object.assign(app.state, partial);
  saveLocalFallbackState();
  if (app.offlineMode) return;
  try {
    const res = await fetch('/api/state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookmarks: app.state.bookmarks,
        readStoryIds: app.state.readStoryIds,
        watchedVideoIds: app.state.watchedVideoIds,
        completedActionIds: app.state.completedActionIds,
        theme: app.state.theme,
        autoRefreshMinutes: app.state.autoRefreshMinutes
      })
    });
    if (res.ok) {
      app.state = await res.json();
    }
  } catch {
    // keep local state silently
  }
}

function applyTheme() {
  const theme = app.state.theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', theme);
  const btn = document.getElementById('theme-toggle-btn');
  const slot = document.getElementById('theme-icon-slot');
  if (slot) slot.innerHTML = theme === 'dark' ? icons.sun : icons.moon;
  if (btn) btn.setAttribute('aria-label', theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
}

function toast(msg) {
  const region = document.getElementById('toast-region');
  if (!region) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  region.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

function setBanner(message = '') {
  const banner = document.getElementById('live-banner');
  if (!banner) return;
  if (!message) {
    banner.hidden = true;
    banner.textContent = '';
    return;
  }
  banner.textContent = message;
  banner.hidden = false;
}

function updateFooter() {
  const el = document.getElementById('footer-status');
  if (!el || !app.digest) return;
  const modeLabel = app.offlineMode ? 'Saved snapshot' : `${app.digest.liveSourceCount}/${app.digest.totalSourceCount} feeds live`;
  el.textContent = `Signal Desk · Updated ${fmtDateTime(app.digest.updatedAt)} · ${modeLabel}`;
}

function scheduleAutoRefresh() {
  if (app.autoRefreshTimer) {
    clearInterval(app.autoRefreshTimer);
    app.autoRefreshTimer = null;
  }
  const mins = Number(app.state.autoRefreshMinutes || 0);
  if (!app.offlineMode && mins > 0) {
    app.autoRefreshTimer = setInterval(() => {
      if (!document.hidden && !app.refreshing) refreshFeeds(true);
    }, mins * 60_000);
  }
}

function parseRoute() {
  const raw = (location.hash || '#/today').replace(/^#\/?/, '');
  const [pathPart, queryPart] = raw.split('?');
  const route = VALID_ROUTES.has(pathPart) ? pathPart : 'today';
  const params = new URLSearchParams(queryPart || '');
  return { route, params };
}

function navigate(hash) {
  if (location.hash === hash) {
    renderCurrent();
  } else {
    location.hash = hash;
  }
}

function updateActiveNav(route) {
  document.querySelectorAll('[data-route]').forEach((el) => {
    if (el.getAttribute('data-route') === route) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  });
}

function renderCurrent() {
  if (!app.digest) return;
  const { route, params } = parseRoute();
  if (route === 'feed' && params.has('cat')) {
    const cat = params.get('cat');
    if (['all', 'ai', 'it', 'web', 'tech', 'research', 'saved', 'unread'].includes(cat)) {
      app.feedState.cat = cat;
    }
  }
  if (route === 'feed' && params.has('story')) {
    app.feedState.selectedId = params.get('story');
    app.feedState.mobileDetailOpen = true;
  }
  updateActiveNav(route);
  const root = document.getElementById('view-root');
  if (!root) return;

  const ctx = {
    digest: app.digest,
    state: app.state,
    sources: app.sources,
    editions: app.editions,
    selectedEdition: app.selectedEdition,
    offlineMode: app.offlineMode,
    addSourceError: app.addSourceError,
    confirmReset: app.confirmReset,
    feedState: app.feedState,
    forecastState: app.forecastState,
    modelState: app.modelState,
    repoState: app.repoState,
    videoState: app.videoState,
    actions: {
      navigate,
      loadEdition
    }
  };

  if (route === 'today') renderToday(root, ctx);
  else if (route === 'forecast') renderForecast(root, ctx);
  else if (route === 'feed') renderFeed(root, ctx);
  else if (route === 'models') renderModels(root, ctx);
  else if (route === 'repos') renderRepos(root, ctx);
  else if (route === 'videos') renderVideos(root, ctx);
  else if (route === 'sources') renderSources(root, ctx);

  bindViewHandlers(root, route);
  updateFooter();
}

function bindViewHandlers(root, route) {
  // Global inside view: save bookmark
  root.querySelectorAll('[data-toggle-save]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-toggle-save');
      const set = new Set(app.state.bookmarks);
      const added = !set.has(id);
      if (added) set.add(id);
      else set.delete(id);
      await persistState({ bookmarks: [...set] });
      toast(added ? 'Saved to bookmarks' : 'Removed from bookmarks');
      renderCurrent();
    });
  });

  // Global inside view: copy command or link
  root.querySelectorAll('[data-copy-cmd]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const cmd = btn.getAttribute('data-copy-cmd') || '';
      const label = btn.getAttribute('data-copy-label') || 'Copied install command';
      try {
        await navigator.clipboard.writeText(cmd);
        toast(label);
      } catch {
        toast(`Copy failed — select manually: ${cmd}`);
      }
    });
  });

  // Open story inside Feed reader from Today
  root.querySelectorAll('[data-open-story]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-open-story');
      markStoryRead(id, true);
      app.feedState.cat = 'all';
      app.feedState.selectedId = id;
      app.feedState.mobileDetailOpen = true;
      navigate(`#/feed?story=${encodeURIComponent(id)}`);
    });
  });

  // Play video modal
  root.querySelectorAll('[data-play-video]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openVideoModal(btn.getAttribute('data-play-video'));
    });
  });

  // Static fallback Markdown / JSON download if offline or on GitHub Pages
  if (app.offlineMode) {
    root.querySelectorAll('[data-export-md]').forEach((a) => {
      a.addEventListener('click', (ev) => {
        ev.preventDefault();
        downloadClientText(buildClientMarkdown(app.digest), `signal-desk-${app.digest.editionDate}.md`, 'text/markdown;charset=utf-8');
      });
    });
    root.querySelectorAll('[data-export-json]').forEach((a) => {
      a.addEventListener('click', (ev) => {
        ev.preventDefault();
        downloadClientJson(app.digest, `signal-desk-${app.digest.editionDate}.json`);
      });
    });
  }

  if (route === 'feed') {
    root.querySelectorAll('[data-feed-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        app.feedState.cat = btn.getAttribute('data-feed-cat');
        app.feedState.mobileDetailOpen = false;
        renderCurrent();
      });
    });
    const search = root.querySelector('#feed-search');
    if (search) {
      search.addEventListener('input', (ev) => {
        app.feedState.query = ev.target.value;
        const pos = ev.target.selectionStart;
        renderCurrent();
        const next = document.getElementById('feed-search');
        if (next) {
          next.focus();
          if (pos != null) next.setSelectionRange(pos, pos);
        }
      });
    }
    root.querySelector('#feed-sort')?.addEventListener('change', (ev) => {
      app.feedState.sort = ev.target.value;
      renderCurrent();
    });
    root.querySelector('#feed-clear-filters')?.addEventListener('click', () => {
      app.feedState.cat = 'all';
      app.feedState.query = '';
      renderCurrent();
    });
    root.querySelectorAll('[data-select-story]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-select-story');
        app.feedState.selectedId = id;
        app.feedState.mobileDetailOpen = true;
        markStoryRead(id, true);
        renderCurrent();
      });
    });
    root.querySelector('#reader-back-btn')?.addEventListener('click', () => {
      app.feedState.mobileDetailOpen = false;
      renderCurrent();
    });
    root.querySelectorAll('[data-toggle-read]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-toggle-read');
        const isRead = app.state.readStoryIds.includes(id);
        markStoryRead(id, !isRead);
        renderCurrent();
      });
    });
    root.querySelector('#mark-visible-read-btn')?.addEventListener('click', async () => {
      const visibleIds = [...root.querySelectorAll('[data-select-story]')].map((b) => b.getAttribute('data-select-story'));
      const set = new Set([...app.state.readStoryIds, ...visibleIds]);
      await persistState({ readStoryIds: [...set] });
      toast(`Marked ${visibleIds.length} stories read`);
      renderCurrent();
    });
  }

  if (route === 'forecast') {
    root.querySelector('#open-profile-editor-btn')?.addEventListener('click', openProfileModal);
    root.querySelectorAll('[data-toggle-action]').forEach((cb) => {
      cb.addEventListener('change', async () => {
        const id = cb.getAttribute('data-toggle-action');
        const set = new Set(app.state.completedActionIds || []);
        if (cb.checked) set.add(id);
        else set.delete(id);
        await persistState({ completedActionIds: [...set] });
        renderCurrent();
      });
    });
    root.querySelectorAll('[data-path-tag]').forEach((btn) => {
      btn.addEventListener('click', () => {
        app.forecastState.pathTag = btn.getAttribute('data-path-tag');
        renderCurrent();
      });
    });
    root.querySelectorAll('[data-project-group]').forEach((btn) => {
      btn.addEventListener('click', () => {
        app.forecastState.projectGroup = btn.getAttribute('data-project-group');
        renderCurrent();
      });
    });
    root.querySelectorAll('[data-skill-role]').forEach((btn) => {
      btn.addEventListener('click', () => {
        app.forecastState.skillRole = btn.getAttribute('data-skill-role');
        renderCurrent();
      });
    });
  }

  if (route === 'models') {
    root.querySelectorAll('[data-model-tier]').forEach((btn) => {
      btn.addEventListener('click', () => {
        app.modelState.tier = btn.getAttribute('data-model-tier');
        renderCurrent();
      });
    });
    root.querySelector('#model-sort')?.addEventListener('change', (ev) => {
      app.modelState.sort = ev.target.value;
      renderCurrent();
    });
    root.querySelectorAll('[data-deal-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        app.modelState.dealType = btn.getAttribute('data-deal-type');
        renderCurrent();
      });
    });
  }

  if (route === 'repos') {
    root.querySelectorAll('[data-repo-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        app.repoState.tab = btn.getAttribute('data-repo-tab');
        renderCurrent();
      });
    });
    root.querySelectorAll('[data-repo-kind]').forEach((btn) => {
      btn.addEventListener('click', () => {
        app.repoState.kind = btn.getAttribute('data-repo-kind');
        renderCurrent();
      });
    });
    const search = root.querySelector('#repo-search');
    if (search) {
      search.addEventListener('input', (ev) => {
        app.repoState.query = ev.target.value;
        const pos = ev.target.selectionStart;
        renderCurrent();
        const next = document.getElementById('repo-search');
        if (next) {
          next.focus();
          if (pos != null) next.setSelectionRange(pos, pos);
        }
      });
    }
    root.querySelector('#repo-lang')?.addEventListener('change', (ev) => {
      app.repoState.language = ev.target.value;
      renderCurrent();
    });
    root.querySelector('#repo-sort')?.addEventListener('change', (ev) => {
      app.repoState.sort = ev.target.value;
      renderCurrent();
    });
    root.querySelector('#repo-clear-filters')?.addEventListener('click', () => {
      app.repoState.kind = 'All';
      app.repoState.language = 'All';
      app.repoState.query = '';
      renderCurrent();
    });
  }

  if (route === 'videos') {
    root.querySelectorAll('[data-video-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        app.videoState.tab = btn.getAttribute('data-video-tab');
        renderCurrent();
      });
    });
    root.querySelectorAll('[data-inf-platform]').forEach((btn) => {
      btn.addEventListener('click', () => {
        app.videoState.platform = btn.getAttribute('data-inf-platform');
        renderCurrent();
      });
    });
    root.querySelectorAll('[data-inf-topic]').forEach((btn) => {
      btn.addEventListener('click', () => {
        app.videoState.topic = btn.getAttribute('data-inf-topic');
        renderCurrent();
      });
    });
    root.querySelectorAll('[data-video-channel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        app.videoState.channel = btn.getAttribute('data-video-channel');
        renderCurrent();
      });
    });
    root.querySelector('#video-unwatched-btn')?.addEventListener('click', () => {
      app.videoState.unwatchedOnly = !app.videoState.unwatchedOnly;
      renderCurrent();
    });
    const search = root.querySelector('#video-search');
    if (search) {
      search.addEventListener('input', (ev) => {
        app.videoState.query = ev.target.value;
        const pos = ev.target.selectionStart;
        renderCurrent();
        const next = document.getElementById('video-search');
        if (next) {
          next.focus();
          if (pos != null) next.setSelectionRange(pos, pos);
        }
      });
    }
    root.querySelector('#video-clear-filters')?.addEventListener('click', () => {
      app.videoState.channel = 'All';
      app.videoState.unwatchedOnly = false;
      app.videoState.query = '';
      app.videoState.limit = 12;
      renderCurrent();
    });
    root.querySelector('#video-load-more')?.addEventListener('click', () => {
      app.videoState.limit = (app.videoState.limit || 12) + 12;
      renderCurrent();
    });
  }

  if (route === 'sources') {
    root.querySelector('#settings-theme-toggle')?.addEventListener('click', async () => {
      await persistState({ theme: app.state.theme === 'dark' ? 'light' : 'dark' });
      applyTheme();
      renderCurrent();
    });
    root.querySelector('#settings-refresh-interval')?.addEventListener('change', async (ev) => {
      await persistState({ autoRefreshMinutes: Number(ev.target.value) });
      scheduleAutoRefresh();
      toast('Saved refresh schedule');
    });
    root.querySelectorAll('[data-open-edition]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await loadEdition(btn.getAttribute('data-open-edition'));
        navigate('#/today');
      });
    });
    root.querySelectorAll('[data-toggle-source]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (app.offlineMode) return toast('Start npm start to change sources');
        const id = btn.getAttribute('data-toggle-source');
        const currentlyOn = btn.getAttribute('aria-checked') === 'true';
        const res = await fetch('/api/sources', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'toggle', id, enabled: !currentlyOn })
        });
        if (res.ok) {
          const data = await res.json();
          app.sources = data.sources;
          renderCurrent();
          toast(`${!currentlyOn ? 'Enabled' : 'Disabled'} source`);
        }
      });
    });
    root.querySelectorAll('[data-remove-source]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-remove-source');
        const res = await fetch('/api/sources', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'remove', id })
        });
        if (res.ok) {
          const data = await res.json();
          app.sources = data.sources;
          renderCurrent();
          toast('Removed custom source');
        }
      });
    });

    const typeSel = root.querySelector('#src-type');
    typeSel?.addEventListener('change', () => {
      const lbl = root.querySelector('#src-target-label');
      const input = root.querySelector('#src-target');
      const hint = root.querySelector('#src-target-hint');
      if (typeSel.value === 'youtube') {
        lbl.textContent = 'YouTube Channel ID';
        input.placeholder = 'UC...';
        hint.textContent = '24-character channel ID starting with UC (e.g. UCsBjURrPoezykLs9EqgamOA).';
      } else {
        lbl.textContent = 'Feed URL';
        input.placeholder = 'https://css-tricks.com/feed/';
        hint.textContent = 'Accepts http:// or https:// RSS/Atom feeds.';
      }
    });

    root.querySelector('#add-source-form')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      app.addSourceError = '';
      const form = ev.target;
      const type = form.type.value;
      const payload = {
        action: 'add',
        name: form.name.value.trim(),
        type,
        category: form.category.value,
        url: type === 'youtube' ? '' : form.target.value.trim(),
        channelId: type === 'youtube' ? form.target.value.trim() : ''
      };
      const res = await fetch('/api/sources', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) {
        app.addSourceError = data.error || 'Could not add source.';
        renderCurrent();
        return;
      }
      app.sources = data.sources;
      toast(`Added ${payload.name}. Click Refresh to fetch.`);
      renderCurrent();
    });

    root.querySelector('#toggle-token-visibility')?.addEventListener('click', (ev) => {
      const inp = root.querySelector('#gh-token-input');
      const showing = inp.type === 'text';
      inp.type = showing ? 'password' : 'text';
      ev.currentTarget.innerHTML = showing ? icons.eye : icons.eyeOff;
    });

    root.querySelector('#github-token-form')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const inp = root.querySelector('#gh-token-input');
      const res = await fetch('/api/sources', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'token', githubToken: inp.value.trim() })
      });
      if (res.ok) {
        const data = await res.json();
        app.state.hasGithubToken = data.hasGithubToken;
        inp.value = '';
        toast(data.hasGithubToken ? 'GitHub token saved' : 'GitHub token cleared');
        renderCurrent();
      }
    });

    root.querySelector('#reset-history-btn')?.addEventListener('click', () => {
      app.confirmReset = true;
      renderCurrent();
    });
    root.querySelector('#cancel-reset-btn')?.addEventListener('click', () => {
      app.confirmReset = false;
      renderCurrent();
    });
    root.querySelector('#confirm-reset-btn')?.addEventListener('click', async () => {
      app.confirmReset = false;
      await persistState({ bookmarks: [], readStoryIds: [], watchedVideoIds: [] });
      toast('Reading history cleared');
      renderCurrent();
    });
  }
}

function downloadClientJson(obj, filename) {
  downloadClientText(JSON.stringify(obj, null, 2), filename, 'application/json');
}

function downloadClientText(text, filename, mime) {
  const blob = new Blob([text], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function buildClientMarkdown(digest) {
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

async function markStoryRead(id, read) {
  const set = new Set(app.state.readStoryIds);
  if (read) set.add(id);
  else set.delete(id);
  await persistState({ readStoryIds: [...set] });
}

function openVideoModal(videoId) {
  const v = app.digest?.videos.find((x) => x.id === videoId);
  if (!v) return;
  app.lastFocusedEl = document.activeElement;
  app.activeVideoId = videoId;

  const modal = document.getElementById('video-modal');
  document.getElementById('video-modal-title').textContent = v.title;
  document.getElementById('video-modal-meta').textContent = `${v.channel} · ${fmtDateTime(v.publishedAt)}${v.views ? ` · ${v.views.toLocaleString('en-US')} views` : ''}`;
  document.getElementById('video-modal-summary').textContent = v.summary || '';
  document.getElementById('video-external-link').href = safeHref(v.url);

  const frameWrap = document.getElementById('video-frame-wrap');
  const iframe = document.createElement('iframe');
  iframe.src = safeHref(v.embedUrl);
  iframe.title = v.title;
  iframe.allow = 'accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
  iframe.allowFullscreen = true;
  frameWrap.innerHTML = '';
  frameWrap.appendChild(iframe);

  syncVideoModalButtons();
  modal.hidden = false;
  modal.querySelector('[data-close-modal="video"]')?.focus();
}

function syncVideoModalButtons() {
  if (!app.activeVideoId) return;
  const watched = app.state.watchedVideoIds.includes(app.activeVideoId);
  const saved = app.state.bookmarks.includes(app.activeVideoId);
  document.getElementById('video-watched-btn').textContent = watched ? 'Watched' : 'Mark watched';
  document.getElementById('video-save-btn').textContent = saved ? 'Saved' : 'Save';
}

function closeVideoModal() {
  const modal = document.getElementById('video-modal');
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  document.getElementById('video-frame-wrap').innerHTML = '';
  app.activeVideoId = null;
  app.lastFocusedEl?.focus?.();
}

function openSearchModal() {
  app.lastFocusedEl = document.activeElement;
  const modal = document.getElementById('search-modal');
  modal.hidden = false;
  const inp = document.getElementById('quick-search-input');
  inp.value = '';
  renderSearchResults('');
  setTimeout(() => inp.focus(), 10);
}

function closeSearchModal() {
  const modal = document.getElementById('search-modal');
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  app.lastFocusedEl?.focus?.();
}

function openProfileModal() {
  app.lastFocusedEl = document.activeElement;
  const modal = document.getElementById('profile-modal');
  const ta = document.getElementById('profile-json-input');
  const errEl = document.getElementById('profile-editor-error');
  if (!modal || !ta) return;
  if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
  ta.value = JSON.stringify(app.digest?.careerProfile || {}, null, 2);
  modal.hidden = false;
  ta.focus();
}

function closeProfileModal() {
  const modal = document.getElementById('profile-modal');
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  app.lastFocusedEl?.focus?.();
}

function renderSearchResults(rawQuery) {
  const box = document.getElementById('quick-search-results');
  if (!box || !app.digest) return;
  const q = rawQuery.trim().toLowerCase();
  const results = [];

  for (const s of app.digest.stories) {
    if (!q || `${s.title} ${s.source} ${s.category}`.toLowerCase().includes(q)) {
      results.push({ type: 'Story', badge: CATEGORY_LABELS[s.category] || 'Story', title: s.title, sub: `${s.source} · ${s.publishedAt.slice(0, 10)}`, action: () => { closeSearchModal(); app.feedState.cat = 'all'; app.feedState.selectedId = s.id; app.feedState.mobileDetailOpen = true; navigate(`#/feed?story=${encodeURIComponent(s.id)}`); } });
    }
    if (results.length >= 7 && q) break;
  }
  for (const r of app.digest.repos) {
    if (!q || `${r.name} ${r.description} ${r.kind}`.toLowerCase().includes(q)) {
      results.push({ type: 'Repo', badge: r.kind, title: r.name, sub: r.description.slice(0, 80), action: () => { closeSearchModal(); app.repoState.query = r.name; navigate('#/repos'); } });
    }
  }
  for (const v of app.digest.videos) {
    if (!q || `${v.title} ${v.channel}`.toLowerCase().includes(q)) {
      results.push({ type: 'Video', badge: 'Video', title: v.title, sub: v.channel, action: () => { closeSearchModal(); openVideoModal(v.id); } });
    }
  }
  for (const d of (app.digest.deals || [])) {
    if (q && `${d.provider} ${d.title} ${d.summary}`.toLowerCase().includes(q)) {
      results.push({ type: 'Deal', badge: d.type, title: `${d.provider}: ${d.title}`, sub: d.window, action: () => { closeSearchModal(); app.modelState.dealType = 'All'; navigate('#/models'); } });
    }
  }
  for (const u of (app.digest.underground || [])) {
    if (q && `${u.name} ${u.category} ${u.whyFuture}`.toLowerCase().includes(q)) {
      results.push({ type: 'Radar', badge: u.signal, title: u.name, sub: u.category, action: () => { closeSearchModal(); app.repoState.tab = 'underground'; navigate('#/repos'); } });
    }
  }
  for (const inf of (app.digest.influencers || [])) {
    if (q && `${inf.name} ${inf.handle} ${inf.platform} ${inf.topic}`.toLowerCase().includes(q)) {
      results.push({ type: 'Creator', badge: inf.platform === 'Instagram Reels' ? 'Reels' : 'YouTube', title: `${inf.name} (${inf.handle})`, sub: inf.why.slice(0, 72), action: () => { closeSearchModal(); app.videoState.tab = 'influencers'; navigate('#/videos'); } });
    }
  }

  const sliced = q ? results.slice(0, 14) : results.slice(0, 8);
  if (sliced.length === 0) {
    box.innerHTML = `<div style="padding:18px;text-align:center;color:var(--muted);font-size:13px;">No matches for "${esc(rawQuery)}".</div>`;
    return;
  }
  box.innerHTML = sliced.map((item, idx) => `
    <button type="button" class="search-result" role="option" data-search-idx="${idx}">
      <span style="min-width:0;display:block;">
        <span class="search-result-title">${esc(item.title)}</span>
        <span class="search-result-sub">${esc(item.sub)}</span>
      </span>
      <span class="pill">${esc(item.badge)}</span>
    </button>
  `).join('');
  box.querySelectorAll('[data-search-idx]').forEach((btn) => {
    btn.addEventListener('click', () => sliced[Number(btn.getAttribute('data-search-idx'))]?.action());
  });
}

async function refreshFeeds(silent = false) {
  if (app.offlineMode) {
    toast('Start the local server (npm start) for live refreshes');
    return;
  }
  if (app.refreshing) return;
  app.refreshing = true;
  const btn = document.getElementById('refresh-btn');
  const iconSlot = document.getElementById('refresh-icon-slot');
  const label = document.getElementById('refresh-label');
  if (btn) btn.disabled = true;
  if (iconSlot) iconSlot.classList.add('is-spinning');
  if (label) label.textContent = 'Refreshing…';

  try {
    const res = await fetch('/api/refresh', { method: 'POST' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const fresh = await res.json();
    app.digest = fresh;
    app.selectedEdition = fresh.editionDate;
    const edRes = await fetch('/api/editions');
    if (edRes.ok) app.editions = (await edRes.json()).editions || [fresh.editionDate];
    const failedCount = fresh.totalSourceCount - fresh.liveSourceCount;
    setBanner(failedCount > 0 ? `${failedCount} feed(s) failed to respond during the last refresh. Check Sources for details.` : '');
    if (!silent) toast(`Refreshed ${fresh.liveSourceCount}/${fresh.totalSourceCount} sources`);
    renderCurrent();
  } catch (err) {
    setBanner(`Couldn't refresh feeds (${err?.message || 'network error'}). Showing cached edition.`);
    if (!silent) toast('Feed refresh failed');
  } finally {
    app.refreshing = false;
    if (btn) btn.disabled = false;
    if (iconSlot) iconSlot.classList.remove('is-spinning');
    if (label) label.textContent = 'Refresh';
  }
}

async function loadEdition(date) {
  if (app.offlineMode) return;
  const res = await fetch(`/api/digest?date=${encodeURIComponent(date)}`);
  if (res.ok) {
    app.digest = await res.json();
    app.selectedEdition = date;
    renderCurrent();
  } else {
    toast(`Edition ${date} could not be loaded`);
  }
}

function stepFeedSelection(delta) {
  const { route } = parseRoute();
  if (route !== 'feed') return;
  const buttons = [...document.querySelectorAll('[data-select-story]')];
  if (!buttons.length) return;
  const idx = buttons.findIndex((b) => b.getAttribute('aria-selected') === 'true');
  const nextIdx = Math.max(0, Math.min(buttons.length - 1, (idx < 0 ? 0 : idx) + delta));
  const id = buttons[nextIdx].getAttribute('data-select-story');
  app.feedState.selectedId = id;
  markStoryRead(id, true);
  renderCurrent();
  document.querySelector(`[data-select-story="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' });
}

function hydrateIcons() {
  document.getElementById('search-icon-slot').innerHTML = icons.search;
  document.getElementById('search-modal-icon').innerHTML = icons.search;
  document.getElementById('refresh-icon-slot').innerHTML = icons.refresh;
  document.getElementById('menu-icon-slot').innerHTML = icons.menu;
  document.getElementById('close-sheet-icon').innerHTML = icons.close;
  document.getElementById('video-close-icon').innerHTML = icons.close;
  const profClose = document.getElementById('profile-close-icon');
  if (profClose) profClose.innerHTML = icons.close;
}

function wireChrome() {
  window.addEventListener('hashchange', renderCurrent);
  window.addEventListener('scroll', () => {
    document.getElementById('topbar')?.classList.toggle('scrolled', window.scrollY > 4);
  }, { passive: true });

  document.getElementById('footer-export-md')?.addEventListener('click', (ev) => {
    if (!app.offlineMode || !app.digest) return;
    ev.preventDefault();
    downloadClientText(buildClientMarkdown(app.digest), `signal-desk-${app.digest.editionDate}.md`, 'text/markdown;charset=utf-8');
  });

  document.getElementById('refresh-btn')?.addEventListener('click', () => refreshFeeds(false));
  document.getElementById('mobile-refresh-btn')?.addEventListener('click', () => {
    document.getElementById('mobile-nav-sheet').hidden = true;
    document.getElementById('mobile-menu-btn').setAttribute('aria-expanded', 'false');
    refreshFeeds(false);
  });

  document.getElementById('theme-toggle-btn')?.addEventListener('click', async () => {
    await persistState({ theme: app.state.theme === 'dark' ? 'light' : 'dark' });
    applyTheme();
    const { route } = parseRoute();
    if (route === 'sources') renderCurrent();
  });

  document.getElementById('search-open-btn')?.addEventListener('click', openSearchModal);
  document.getElementById('quick-search-input')?.addEventListener('input', (ev) => renderSearchResults(ev.target.value));

  const menuBtn = document.getElementById('mobile-menu-btn');
  const sheet = document.getElementById('mobile-nav-sheet');
  menuBtn?.addEventListener('click', () => {
    sheet.hidden = false;
    menuBtn.setAttribute('aria-expanded', 'true');
  });
  sheet?.querySelectorAll('[data-close-sheet], .mobile-link').forEach((el) => {
    el.addEventListener('click', () => {
      sheet.hidden = true;
      menuBtn.setAttribute('aria-expanded', 'false');
    });
  });

  document.querySelectorAll('[data-close-modal="video"]').forEach((el) => el.addEventListener('click', closeVideoModal));
  document.querySelectorAll('[data-close-modal="search"]').forEach((el) => el.addEventListener('click', closeSearchModal));
  document.querySelectorAll('[data-close-modal="profile"]').forEach((el) => el.addEventListener('click', closeProfileModal));

  document.getElementById('profile-file-input')?.addEventListener('change', async (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    document.getElementById('profile-json-input').value = text;
    ev.target.value = '';
  });

  document.getElementById('profile-download-btn')?.addEventListener('click', () => {
    const ta = document.getElementById('profile-json-input');
    try {
      const obj = JSON.parse(ta.value);
      downloadClientJson(obj, 'profile.json');
    } catch (err) {
      const errEl = document.getElementById('profile-editor-error');
      errEl.textContent = `Invalid JSON: ${err.message}`;
      errEl.hidden = false;
    }
  });

  document.getElementById('profile-save-btn')?.addEventListener('click', async () => {
    const ta = document.getElementById('profile-json-input');
    const errEl = document.getElementById('profile-editor-error');
    errEl.hidden = true;
    let parsed;
    try {
      parsed = JSON.parse(ta.value);
    } catch (err) {
      errEl.textContent = `Invalid JSON: ${err.message}`;
      errEl.hidden = false;
      return;
    }
    if (app.offlineMode) {
      const savedProf = { ...parsed, isTemplate: false, sourceFile: 'browser localStorage' };
      try { localStorage.setItem(LS_PROFILE_KEY, JSON.stringify(savedProf)); } catch { /* ignore quota */ }
      app.digest.careerProfile = savedProf;
      closeProfileModal();
      renderCurrent();
      toast('Profile saved in your browser');
      return;
    }
    const res = await fetch('/api/profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profile: parsed })
    });
    const data = await res.json();
    if (!res.ok) {
      errEl.textContent = data.error || 'Could not save profile.';
      errEl.hidden = false;
      return;
    }
    app.digest.careerProfile = data.profile;
    closeProfileModal();
    renderCurrent();
    toast('Saved profile to data/profile.json');
  });

  document.getElementById('profile-reset-btn')?.addEventListener('click', async () => {
    if (app.offlineMode) {
      try { localStorage.removeItem(LS_PROFILE_KEY); } catch { /* ignore */ }
      if (window.__SIGNAL_DESK_SEED__?.careerProfile) {
        app.digest.careerProfile = window.__SIGNAL_DESK_SEED__.careerProfile;
      }
      closeProfileModal();
      renderCurrent();
      toast('Reset to template profile');
      return;
    }
    const res = await fetch('/api/profile', { method: 'DELETE' });
    if (res.ok) {
      const data = await res.json();
      app.digest.careerProfile = data.profile;
      closeProfileModal();
      renderCurrent();
      toast('Reset to template profile');
    }
  });

  document.getElementById('video-watched-btn')?.addEventListener('click', async () => {
    if (!app.activeVideoId) return;
    const set = new Set(app.state.watchedVideoIds);
    const added = !set.has(app.activeVideoId);
    if (added) set.add(app.activeVideoId);
    else set.delete(app.activeVideoId);
    await persistState({ watchedVideoIds: [...set] });
    syncVideoModalButtons();
    renderCurrent();
  });
  document.getElementById('video-save-btn')?.addEventListener('click', async () => {
    if (!app.activeVideoId) return;
    const set = new Set(app.state.bookmarks);
    const added = !set.has(app.activeVideoId);
    if (added) set.add(app.activeVideoId);
    else set.delete(app.activeVideoId);
    await persistState({ bookmarks: [...set] });
    syncVideoModalButtons();
    renderCurrent();
  });

  window.addEventListener('keydown', (ev) => {
    const target = ev.target;
    const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);

    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') {
      ev.preventDefault();
      openSearchModal();
      return;
    }
    if (ev.key === 'Escape') {
      closeVideoModal();
      closeSearchModal();
      closeProfileModal();
      if (sheet && !sheet.hidden) {
        sheet.hidden = true;
        menuBtn?.setAttribute('aria-expanded', 'false');
      }
      return;
    }
    if (typing) return;
    if (ev.key === '/') {
      ev.preventDefault();
      openSearchModal();
    } else if (ev.key === 'j') {
      stepFeedSelection(1);
    } else if (ev.key === 'k') {
      stepFeedSelection(-1);
    } else if (ev.key === 's' && parseRoute().route === 'feed' && app.feedState.selectedId) {
      const id = app.feedState.selectedId;
      const set = new Set(app.state.bookmarks);
      const added = !set.has(id);
      if (added) set.add(id);
      else set.delete(id);
      persistState({ bookmarks: [...set] }).then(() => {
        toast(added ? 'Saved to bookmarks' : 'Removed from bookmarks');
        renderCurrent();
      });
    } else if (ev.key === 'm' && parseRoute().route === 'feed' && app.feedState.selectedId) {
      const id = app.feedState.selectedId;
      const isRead = app.state.readStoryIds.includes(id);
      markStoryRead(id, !isRead).then(() => renderCurrent());
    }
  });
}

async function boot() {
  hydrateIcons();
  wireChrome();

  try {
    if (location.protocol === 'file:' || location.hostname.endsWith('.github.io')) {
      throw new Error('static host');
    }
    const [digestRes, stateRes, sourcesRes, editionsRes] = await Promise.all([
      fetch('/api/digest'),
      fetch('/api/state'),
      fetch('/api/sources'),
      fetch('/api/editions')
    ]);
    if (!digestRes.ok) throw new Error('digest unavailable');
    app.digest = await digestRes.json();
    app.selectedEdition = app.digest.editionDate;
    if (stateRes.ok) app.state = { ...app.state, ...(await stateRes.json()) };
    if (sourcesRes.ok) app.sources = (await sourcesRes.json()).sources || [];
    if (editionsRes.ok) app.editions = (await editionsRes.json()).editions || [app.digest.editionDate];
    app.offlineMode = false;
  } catch {
    app.offlineMode = true;
    const seed = window.__SIGNAL_DESK_SEED__ || null;
    app.digest = seed ? { ...seed } : null;
    if (app.digest) {
      try {
        const localProf = JSON.parse(localStorage.getItem(LS_PROFILE_KEY) || 'null');
        if (localProf && typeof localProf === 'object' && localProf.name) {
          app.digest.careerProfile = localProf;
        }
      } catch { /* ignore invalid localStorage */ }
      app.selectedEdition = app.digest.editionDate;
      app.editions = [app.digest.editionDate];
      app.sources = app.digest.sourceStatus.map((s) => ({
        id: s.id,
        name: s.name,
        type: s.type,
        description: `${s.count} items captured in daily snapshot.`,
        enabled: true
      }));
    }
    app.state = { ...app.state, ...loadLocalFallbackState() };
    const snapDate = app.digest?.editionDate || 'latest';
    setBanner(
      location.hostname.endsWith('.github.io')
        ? `Live daily edition (${snapDate}), rebuilt automatically at 07:00 UTC. Bookmarks, theme, and custom profile save locally in your browser.`
        : `Showing saved snapshot (${snapDate}). Run npm start for live refreshes and custom sources.`
    );
  }

  applyTheme();
  scheduleAutoRefresh();
  renderCurrent();
}

boot();
