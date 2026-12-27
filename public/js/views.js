/**
 * View renderers for Signal Desk.
 * All dynamic values from feeds, GitHub, YouTube, or user input are HTML-escaped.
 */
import { icons } from './icons.js';
import { renderVolumeBarChart, renderBenchmarkChart, renderEfficiencyChart, renderFitChart } from './charts.js';

export const CATEGORY_LABELS = {
  ai: 'AI Models',
  it: 'IT & Security',
  web: 'Web Dev',
  tech: 'New Tech',
  research: 'Research'
};

export const CATEGORY_PILL = {
  ai: 'pill-accent',
  it: 'pill-warning',
  web: 'pill-positive',
  tech: 'pill-neutral',
  research: 'pill-neutral'
};

export function esc(val = '') {
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeHref(url = '') {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : '#';
  } catch {
    return '#';
  }
}

export function timeAgo(iso) {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return '—';
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (diffMin < 2) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  if (diffDay < 14) return `${diffDay}d ago`;
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function fmtDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

export function fmtDateTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function fmtNumber(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '—';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${(n / 1000).toFixed(1)}k`;
  return n.toLocaleString('en-US');
}

function pickBalancedTopStories(stories, limit = 6) {
  const order = ['ai', 'it', 'web', 'tech', 'research'];
  const picked = [];
  const used = new Set();
  for (const cat of order) {
    const match = stories.find((s) => s.category === cat && !used.has(s.id));
    if (match) {
      picked.push(match);
      used.add(match.id);
    }
  }
  for (const s of stories) {
    if (picked.length >= limit) break;
    if (!used.has(s.id)) {
      picked.push(s);
      used.add(s.id);
    }
  }
  return picked;
}

export function countByCategory(stories) {
  const counts = { ai: 0, it: 0, web: 0, tech: 0, research: 0 };
  for (const s of stories) {
    if (counts[s.category] != null) counts[s.category] += 1;
  }
  return counts;
}

export function renderToday(root, ctx) {
  const { digest, state, editions, selectedEdition, actions } = ctx;
  const counts = countByCategory(digest.stories);
  const readSet = new Set(state.readStoryIds);
  const savedSet = new Set(state.bookmarks);
  const watchedSet = new Set(state.watchedVideoIds);
  const unreadSaved = state.bookmarks.filter((id) => !readSet.has(id)).length;
  const trendingCount = digest.repos.filter((r) => r.source === 'GitHub Trending').length;
  const indexOnlyCount = digest.repos.filter((r) => r.source !== 'GitHub Trending').length;
  const topStories = pickBalancedTopStories(digest.stories, 8);
  const topRepos = [...digest.repos]
    .sort((a, b) => (b.starsToday || 0) - (a.starsToday || 0))
    .slice(0, 5);
  const latestVideos = digest.videos.slice(0, 4);
  const editionOptions = editions.length > 0 ? editions : [digest.editionDate];
  const topSources = [...digest.sourceStatus]
    .filter((s) => s.ok && s.count > 0 && s.type !== 'youtube' && s.type !== 'github-trending')
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);
  const maxSourceCount = Math.max(...topSources.map((s) => s.count), 1);

  const chartData = [
    { key: 'it', label: 'IT & Security', shortLabel: 'IT & Sec', value: counts.it, target: '#/feed?cat=it' },
    { key: 'ai', label: 'AI Models', shortLabel: 'AI Models', value: counts.ai, target: '#/feed?cat=ai' },
    { key: 'web', label: 'Web Dev', shortLabel: 'Web Dev', value: counts.web, target: '#/feed?cat=web' },
    { key: 'tech', label: 'New Tech', shortLabel: 'New Tech', value: counts.tech, target: '#/feed?cat=tech' },
    { key: 'research', label: 'Research', shortLabel: 'Research', value: counts.research, target: '#/feed?cat=research' },
    { key: 'videos', label: 'Videos', shortLabel: 'Videos', value: digest.videos.length, target: '#/videos' },
    { key: 'repos', label: 'Repo Skills', shortLabel: 'Repos', value: digest.repos.length, target: '#/repos' }
  ];

  root.innerHTML = `
    <div class="title-row">
      <div>
        <h1>Daily briefing</h1>
        <p class="title-sub">
          ${esc(fmtDate(digest.updatedAt))} · ${digest.liveSourceCount}/${digest.totalSourceCount} live feeds healthy · ${digest.stories.length} stories, ${digest.videos.length} videos, ${digest.repos.length} repos &amp; skills
        </p>
      </div>
      <div class="title-actions">
        ${editionOptions.length > 1 ? `
          <label for="edition-select" class="sr-only">Select daily edition</label>
          <select id="edition-select" class="select">
            ${editionOptions.map((ed) => `<option value="${esc(ed)}" ${ed === (selectedEdition || digest.editionDate) ? 'selected' : ''}>Edition: ${esc(ed)}</option>`).join('')}
          </select>
        ` : `<span class="mono-meta">Edition ${esc(digest.editionDate)}</span>`}
        <a href="/api/export?format=md" class="btn btn-secondary" data-export-md>
          <span class="btn-icon-inline">${icons.download}</span>
          <span>Export brief</span>
        </a>
      </div>
    </div>

    <section class="kpi-strip" aria-label="Daily briefing totals">
      <div class="kpi-cell is-lead">
        <span class="kpi-label">Stories indexed</span>
        <span class="kpi-value">${digest.stories.length}</span>
        <span class="kpi-meta">${counts.ai} AI · ${counts.it} IT · ${counts.web} web · ${counts.tech} tech · ${counts.research} papers</span>
      </div>
      <div class="kpi-cell">
        <span class="kpi-label">Videos queued</span>
        <span class="kpi-value">${digest.videos.length}</span>
        <span class="kpi-meta">${digest.videos.filter((v) => !watchedSet.has(v.id)).length} unwatched across ${new Set(digest.videos.map((v) => v.channel)).size} channels</span>
      </div>
      <div class="kpi-cell">
        <span class="kpi-label">Repos &amp; skills</span>
        <span class="kpi-value">${digest.repos.length}</span>
        <span class="kpi-meta">${trendingCount} trending today · ${indexOnlyCount} curated skills</span>
      </div>
      <div class="kpi-cell ${unreadSaved === 0 ? 'is-zero' : ''}">
        <span class="kpi-label">Saved unread</span>
        <span class="kpi-value">${unreadSaved}</span>
        <span class="kpi-meta">${state.bookmarks.length} bookmarked total</span>
      </div>
    </section>

    <div class="deal-callout-strip">
      <div>
        <div class="deal-callout-title">Expiring promos &amp; personalized forecast ready</div>
        <div class="deal-callout-sub">Claude 2x holiday usage ends Jan 3, 2027 · Google AI Pro student promo ends Dec 31, 2026 · ${(digest.careerProfile?.careerPaths || []).length} career paths scored against your CV.</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <a href="#/models" class="btn btn-secondary btn-sm">Deals &amp; pricing</a>
        <a href="#/forecast" class="btn btn-primary btn-sm">Open Forecast</a>
      </div>
    </div>

    <div class="grid-12">
      <section class="panel span-7" aria-labelledby="volume-chart-heading">
        <div class="panel-head">
          <h2 id="volume-chart-heading">Signal volume by desk</h2>
          <span class="panel-sub">Click any bar to filter</span>
        </div>
        <div id="volume-chart-slot"></div>
        <p class="chart-caption">
          Peak live volume sits in <strong>${esc(chartData.reduce((a, b) => (b.value > a.value ? b : a)).label)}</strong> (${Math.max(...chartData.map((d) => d.value))} items) from today's ${digest.liveSourceCount} active feeds.
        </p>
        <div class="source-breakdown">
          <div class="source-breakdown-head">
            <span>Top active feeds today</span>
            <span class="mono-meta">Items · Latency</span>
          </div>
          <ul class="source-breakdown-list">
            ${topSources.map((s) => `
              <li class="source-bar-row">
                <div class="source-bar-top">
                  <span class="source-bar-name">${esc(s.name)}</span>
                  <span class="mono-meta">${s.count} · ${s.latencyMs}ms</span>
                </div>
                <div class="source-bar-track" aria-hidden="true">
                  <span class="source-bar-fill" style="width:${Math.round((s.count / maxSourceCount) * 100)}%"></span>
                </div>
              </li>
            `).join('')}
          </ul>
        </div>
        <div class="panel-foot">
          <a href="#/sources" class="card-link">Manage ${digest.totalSourceCount} sources ${icons.chevronRight}</a>
        </div>
      </section>

      <section class="panel span-5" aria-labelledby="web-pulse-heading">
        <div class="panel-head">
          <h2 id="web-pulse-heading">Is web dev dead?</h2>
          <span class="pill pill-positive">${counts.web} live stories</span>
        </div>
        <p class="pulse-verdict">${esc(digest.webDevPulse.verdict)}</p>
        <p class="pulse-summary">${esc(digest.webDevPulse.summary)}</p>
        <ul class="pillar-list">
          ${digest.webDevPulse.pillars.map((p) => `
            <li class="pillar-row">
              <span class="pillar-area">${esc(p.area)}</span>
              <span class="pill">${esc(p.status)}</span>
              <span class="pillar-note">${esc(p.note)}</span>
            </li>
          `).join('')}
        </ul>
        <div class="panel-foot">
          <a href="#/feed?cat=web" class="card-link">Read ${counts.web} web dev stories ${icons.chevronRight}</a>
        </div>
      </section>
    </div>

    <div class="grid-12">
      <section class="panel span-7" aria-labelledby="top-stories-heading">
        <div class="panel-head">
          <h2 id="top-stories-heading">Top stories today</h2>
          <span class="panel-sub">Balanced across IT, AI, web &amp; tech</span>
        </div>
        <div class="list-rows">
          ${topStories.map((s) => {
            const isSaved = savedSet.has(s.id);
            return `
              <article class="story-row">
                <div>
                  <button type="button" class="story-row-title" style="text-align:left;background:none;border:0;padding:0;" data-open-story="${esc(s.id)}">${esc(s.title)}</button>
                  <div class="story-row-meta">
                    <span class="pill ${CATEGORY_PILL[s.category] || ''}">${esc(CATEGORY_LABELS[s.category] || s.category)}</span>
                    <span>${esc(s.source)}</span>
                    <span class="mono">${esc(timeAgo(s.publishedAt))}</span>
                    ${s.score != null ? `<span class="mono">${s.score} pts</span>` : ''}
                  </div>
                </div>
                <div class="story-row-actions">
                  <button type="button" class="btn-icon ${isSaved ? 'is-active' : ''}" data-toggle-save="${esc(s.id)}" aria-label="${isSaved ? 'Remove bookmark' : 'Save story'}" aria-pressed="${isSaved}">
                    ${isSaved ? icons.bookmarkFilled : icons.bookmark}
                  </button>
                  <a href="${esc(safeHref(s.url))}" target="_blank" rel="noopener noreferrer" class="btn-icon" aria-label="Open original article">${icons.external}</a>
                </div>
              </article>
            `;
          }).join('')}
        </div>
        <div class="panel-foot">
          <a href="#/feed" class="card-link">Open full feed (${digest.stories.length}) ${icons.chevronRight}</a>
        </div>
      </section>

      <section class="panel span-5" aria-labelledby="top-repos-heading">
        <div class="panel-head">
          <h2 id="top-repos-heading">Trending repo skills</h2>
          <span class="panel-sub">GitHub Trending &amp; verified skills</span>
        </div>
        <div class="list-rows">
          ${topRepos.map((r) => `
            <div class="repo-mini-row">
              <div class="repo-mini-top">
                <a href="${esc(safeHref(r.url))}" target="_blank" rel="noopener noreferrer" class="repo-name">${esc(r.name)}</a>
                ${r.starsToday ? `<span class="stars-today">+${fmtNumber(r.starsToday)} today</span>` : `<span class="mono-meta">${esc(r.starsLabel || '—')}</span>`}
              </div>
              <p class="repo-mini-desc">${esc(r.description)}</p>
              <div class="repo-mini-meta">
                <span class="pill ${r.kind === 'Skill Pack' || r.kind === 'MCP Server' ? 'pill-accent' : ''}">${esc(r.kind)}</span>
                <button type="button" class="btn btn-secondary btn-sm" data-copy-cmd="${esc(r.installCmd)}">
                  <span class="btn-icon-inline">${icons.copy}</span>
                  <span>Copy install</span>
                </button>
              </div>
            </div>
          `).join('')}
        </div>
        <div class="panel-foot">
          <a href="#/repos" class="card-link">Browse all ${digest.repos.length} repos &amp; skills ${icons.chevronRight}</a>
        </div>
      </section>
    </div>

    <section class="panel span-12" aria-labelledby="latest-videos-heading">
      <div class="panel-head">
        <h2 id="latest-videos-heading">Latest videos</h2>
        <a href="#/videos" class="card-link">All ${digest.videos.length} videos ${icons.chevronRight}</a>
      </div>
      <div class="video-grid">
        ${latestVideos.map((v) => renderVideoCard(v, { watched: watchedSet.has(v.id), saved: savedSet.has(v.id), compact: true })).join('')}
      </div>
    </section>
  `;

  const chartSlot = root.querySelector('#volume-chart-slot');
  if (chartSlot) {
    renderVolumeBarChart(chartSlot, chartData, {
      onSelect: (d) => actions.navigate(d.target)
    });
  }

  root.querySelector('#edition-select')?.addEventListener('change', (ev) => {
    actions.loadEdition(ev.target.value);
  });
}

function renderVideoCard(v, { watched, saved, compact = false }) {
  return `
    <article class="video-card ${compact ? 'in-panel' : ''}">
      <button type="button" class="video-thumb-btn" data-play-video="${esc(v.id)}" aria-label="Play video: ${esc(v.title)}">
        <img src="${esc(safeHref(v.thumbnail))}" alt="${esc(v.title)}" class="video-thumb" loading="lazy" width="480" height="270">
        ${watched ? '<span class="video-watched-tag">Watched</span>' : ''}
        <span class="video-play-badge">${icons.play}<span>Play</span></span>
      </button>
      <div class="video-body">
        <h3 class="video-title" title="${esc(v.title)}">${esc(v.title)}</h3>
        <div class="video-meta">
          <span>${esc(v.channel)}</span>
          <span class="mono">${esc(timeAgo(v.publishedAt))}</span>
        </div>
        ${compact ? '' : `<p class="video-summary">${esc(v.summary)}</p>`}
        <div class="video-foot">
          <span class="pill ${CATEGORY_PILL[v.category] || ''}">${esc(CATEGORY_LABELS[v.category] || v.category)}</span>
          <div style="display:flex;align-items:center;gap:4px;">
            <button type="button" class="btn-icon ${saved ? 'is-active' : ''}" data-toggle-save="${esc(v.id)}" aria-label="${saved ? 'Remove saved video' : 'Save video'}" aria-pressed="${saved}">
              ${saved ? icons.bookmarkFilled : icons.bookmark}
            </button>
            <a href="${esc(safeHref(v.url))}" target="_blank" rel="noopener noreferrer" class="btn-icon" aria-label="Open on YouTube">${icons.external}</a>
          </div>
        </div>
      </div>
    </article>
  `;
}

export function renderFeed(root, ctx) {
  const { digest, state, feedState } = ctx;
  const counts = countByCategory(digest.stories);
  const readSet = new Set(state.readStoryIds);
  const savedSet = new Set(state.bookmarks);

  const tabs = [
    { key: 'all', label: 'All', count: digest.stories.length },
    { key: 'ai', label: 'AI Models', count: counts.ai },
    { key: 'it', label: 'IT & Security', count: counts.it },
    { key: 'web', label: 'Web Dev', count: counts.web },
    { key: 'tech', label: 'New Tech', count: counts.tech },
    { key: 'research', label: 'Research', count: counts.research },
    { key: 'saved', label: 'Saved', count: digest.stories.filter((s) => savedSet.has(s.id)).length },
    { key: 'unread', label: 'Unread', count: digest.stories.filter((s) => !readSet.has(s.id)).length }
  ];

  const q = feedState.query.trim().toLowerCase();
  let filtered = digest.stories.filter((s) => {
    if (feedState.cat === 'saved' && !savedSet.has(s.id)) return false;
    if (feedState.cat === 'unread' && readSet.has(s.id)) return false;
    if (!['all', 'saved', 'unread'].includes(feedState.cat) && s.category !== feedState.cat) return false;
    if (q) {
      const hay = `${s.title} ${s.summary} ${s.source} ${s.domain}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (feedState.sort === 'score') {
    filtered = [...filtered].sort((a, b) => (b.score || 0) - (a.score || 0));
  } else {
    filtered = [...filtered].sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
  }

  let active = filtered.find((s) => s.id === feedState.selectedId) || filtered[0] || null;
  if (active && feedState.selectedId !== active.id) {
    feedState.selectedId = active.id;
  }
  const related = active
    ? digest.stories.filter((s) => s.category === active.category && s.id !== active.id).slice(0, 4)
    : [];

  root.innerHTML = `
    <div class="title-row">
      <div>
        <h1>News feed</h1>
        <p class="title-sub">${filtered.length} matching stories · Press <kbd class="kbd">j</kbd> / <kbd class="kbd">k</kbd> to step, <kbd class="kbd">s</kbd> to save, <kbd class="kbd">m</kbd> to toggle read</p>
      </div>
      <div class="title-actions">
        <button type="button" class="btn btn-secondary" id="mark-visible-read-btn" ${filtered.length === 0 ? 'disabled' : ''}>Mark visible read</button>
      </div>
    </div>

    <div class="filter-bar">
      <div class="chip-list" role="group" aria-label="Filter stories by category">
        ${tabs.map((t) => `
          <button type="button" class="chip" data-feed-cat="${esc(t.key)}" aria-pressed="${feedState.cat === t.key}">
            <span>${esc(t.label)}</span>
            <span class="chip-count">${t.count}</span>
          </button>
        `).join('')}
      </div>
      <div class="filter-controls">
        <label for="feed-search" class="sr-only">Filter feed stories</label>
        <input id="feed-search" type="search" class="input input-search" placeholder="Filter headlines…" value="${esc(feedState.query)}">
        <label for="feed-sort" class="sr-only">Sort order</label>
        <select id="feed-sort" class="select">
          <option value="latest" ${feedState.sort === 'latest' ? 'selected' : ''}>Latest first</option>
          <option value="score" ${feedState.sort === 'score' ? 'selected' : ''}>Most discussed</option>
        </select>
      </div>
    </div>

    ${filtered.length === 0 ? `
      <div class="empty-state">
        <p>No stories match the current filter.</p>
        <button type="button" class="btn btn-secondary" id="feed-clear-filters">Clear filters</button>
      </div>
    ` : `
      <div class="inbox-layout ${feedState.mobileDetailOpen ? 'has-mobile-detail' : ''}">
        <section class="panel inbox-list-panel" aria-label="Story list">
          <div class="inbox-list-head">
            <span style="font-size:13px;font-weight:600;">${esc(tabs.find((t) => t.key === feedState.cat)?.label || 'Stories')}</span>
            <span class="mono-meta">${filtered.length}</span>
          </div>
          <div class="inbox-list" role="listbox" aria-label="Stories">
            ${filtered.map((s) => {
              const isSelected = active && active.id === s.id;
              const isUnread = !readSet.has(s.id);
              const isSaved = savedSet.has(s.id);
              return `
                <button type="button" class="inbox-item ${isUnread ? 'is-unread' : ''}" role="option" aria-selected="${isSelected}" data-select-story="${esc(s.id)}">
                  <span class="unread-dot ${isUnread ? '' : 'is-read'}" aria-hidden="true"></span>
                  <span style="min-width:0;display:block;">
                    <span class="inbox-line1">
                      <span class="inbox-source">${esc(s.source)}</span>
                      <span class="row-time">${esc(timeAgo(s.publishedAt))}</span>
                    </span>
                    <span class="inbox-title">${esc(s.title)}</span>
                    <span class="inbox-line3">
                      <span class="pill ${CATEGORY_PILL[s.category] || ''}">${esc(CATEGORY_LABELS[s.category] || s.category)}</span>
                      ${s.score != null ? `<span class="mono-meta">${s.score} pts</span>` : ''}
                      ${isSaved ? '<span class="pill">Saved</span>' : ''}
                    </span>
                  </span>
                </button>
              `;
            }).join('')}
          </div>
        </section>

        <article class="panel reader-panel" aria-label="Selected story details">
          ${active ? `
            <button type="button" class="btn btn-secondary btn-sm reader-back-btn" id="reader-back-btn">
              <span class="btn-icon-inline">${icons.chevronLeft}</span>
              <span>Back to list</span>
            </button>
            <div class="reader-meta-top">
              <span class="pill ${CATEGORY_PILL[active.category] || ''}">${esc(CATEGORY_LABELS[active.category] || active.category)}</span>
              <span class="mono-meta">${esc(active.domain || active.source)}</span>
              <span class="mono-meta">${esc(fmtDateTime(active.publishedAt))}</span>
            </div>
            <h2 class="reader-title">${esc(active.title)}</h2>
            <p class="reader-byline">Via ${esc(active.source)}${active.author && active.author !== active.source ? ` · By ${esc(active.author)}` : ''}</p>
            <p class="reader-summary">${esc(active.summary)}</p>

            <div class="reader-kv">
              <div>
                <div class="kv-label">Status</div>
                <div class="kv-value">${readSet.has(active.id) ? 'Read' : 'Unread'}</div>
              </div>
              <div>
                <div class="kv-label">Points</div>
                <div class="kv-value">${active.score != null ? active.score.toLocaleString('en-US') : '—'}</div>
              </div>
              <div>
                <div class="kv-label">Comments</div>
                <div class="kv-value">${active.comments != null ? active.comments.toLocaleString('en-US') : '—'}</div>
              </div>
            </div>

            <div class="reader-actions">
              <a href="${esc(safeHref(active.url))}" target="_blank" rel="noopener noreferrer" class="btn btn-primary">
                <span>Read original</span>
                <span class="btn-icon-inline">${icons.external}</span>
              </a>
              <button type="button" class="btn btn-secondary" data-toggle-save="${esc(active.id)}">
                <span class="btn-icon-inline">${savedSet.has(active.id) ? icons.bookmarkFilled : icons.bookmark}</span>
                <span>${savedSet.has(active.id) ? 'Saved' : 'Save'}</span>
              </button>
              <button type="button" class="btn btn-secondary" data-toggle-read="${esc(active.id)}">
                <span>${readSet.has(active.id) ? 'Mark unread' : 'Mark read'}</span>
              </button>
              <button type="button" class="btn btn-secondary" data-copy-cmd="${esc(safeHref(active.url))}" data-copy-label="Link copied">
                <span class="btn-icon-inline">${icons.copy}</span>
                <span>Copy link</span>
              </button>
              ${active.commentsUrl ? `<a href="${esc(safeHref(active.commentsUrl))}" target="_blank" rel="noopener noreferrer" class="btn btn-ghost">Discussion</a>` : ''}
            </div>
            ${related.length ? `
              <div class="reader-related">
                <h3>More in ${esc(CATEGORY_LABELS[active.category] || active.category)}</h3>
                <div class="list-rows">
                  ${related.map((rel) => `
                    <div class="story-row" style="padding:8px 0;">
                      <div>
                        <button type="button" class="story-row-title" style="text-align:left;background:none;border:0;padding:0;font-size:13px;" data-select-story="${esc(rel.id)}">${esc(rel.title)}</button>
                        <div class="story-row-meta" style="margin-top:2px;">
                          <span>${esc(rel.source)}</span>
                          <span class="mono">${esc(timeAgo(rel.publishedAt))}</span>
                        </div>
                      </div>
                    </div>
                  `).join('')}
                </div>
              </div>
            ` : ''}
          ` : ''}
        </article>
      </div>
    `}
  `;
}

export function renderModels(root, ctx) {
  const { digest, state, modelState } = ctx;
  const savedSet = new Set(state.bookmarks);
  const aiStories = digest.stories.filter((s) => s.category === 'ai').slice(0, 8);
  const papers = digest.stories.filter((s) => s.category === 'research').slice(0, 8);
  const deals = digest.deals || [];

  const enrichedModels = digest.models.map((m) => {
    const blended = (typeof m.inputPrice === 'number' && typeof m.outputPrice === 'number')
      ? (m.inputPrice * 3 + m.outputPrice) / 4
      : null;
    const scorePerDollar = (typeof m.aaIndex === 'number' && blended && blended > 0)
      ? m.aaIndex / blended
      : null;
    return { ...m, blended, scorePerDollar };
  });

  const filteredModels = enrichedModels
    .filter((m) => modelState.tier === 'All' || m.tier === modelState.tier)
    .sort((a, b) => {
      if (modelState.sort === 'value') return (b.scorePerDollar ?? -1) - (a.scorePerDollar ?? -1);
      if (modelState.sort === 'price') return (a.blended ?? 9999) - (b.blended ?? 9999);
      if (modelState.sort === 'input') return (a.inputPrice ?? 9999) - (b.inputPrice ?? 9999);
      return (b.aaIndex ?? -1) - (a.aaIndex ?? -1);
    });

  const scoredModels = enrichedModels.filter((m) => typeof m.aaIndex === 'number');
  const topScore = scoredModels.length ? Math.max(...scoredModels.map((m) => m.aaIndex)) : null;
  const bestValue = enrichedModels
    .filter((m) => typeof m.scorePerDollar === 'number')
    .sort((a, b) => b.scorePerDollar - a.scorePerDollar)[0] || null;
  const openCount = digest.models.filter((m) => m.license === 'Open-weight').length;

  const dealTypes = ['All', ...new Set(deals.map((d) => d.type))];
  const filteredDeals = deals.filter((d) => modelState.dealType === 'All' || d.type === modelState.dealType);

  root.innerHTML = `
    <div class="title-row">
      <div>
        <h1>AI models, pricing &amp; deals</h1>
        <p class="title-sub">Dec 2026 benchmarks, 3:1 blended API pricing, quality-per-dollar efficiency, speed notes, and active provider promos.</p>
      </div>
      <div class="title-actions">
        <a href="#/feed?cat=ai" class="btn btn-secondary">All AI stories</a>
      </div>
    </div>

    <section class="kpi-strip" aria-label="AI model highlights">
      <div class="kpi-cell is-lead">
        <span class="kpi-label">Top AA v5.1 score</span>
        <span class="kpi-value">${topScore != null ? topScore.toFixed(1) : '—'}</span>
        <span class="kpi-meta">Claude Opus 5.6 ($4 / $20)</span>
      </div>
      <div class="kpi-cell">
        <span class="kpi-label">Best quality / price</span>
        <span class="kpi-value">${bestValue ? `${bestValue.scorePerDollar.toFixed(0)}/$` : '—'}</span>
        <span class="kpi-meta">${bestValue ? `${esc(bestValue.name)} (${bestValue.blended.toFixed(2)}/1M)` : '—'}</span>
      </div>
      <div class="kpi-cell">
        <span class="kpi-label">Models tracked</span>
        <span class="kpi-value">${digest.models.length}</span>
        <span class="kpi-meta">${openCount} open-weight entries</span>
      </div>
      <div class="kpi-cell">
        <span class="kpi-label">Active promos &amp; tiers</span>
        <span class="kpi-value">${deals.length}</span>
        <span class="kpi-meta">${deals.filter((d) => d.type === 'Limited promo').length} expiring soon</span>
      </div>
    </section>

    <div class="grid-12">
      <section class="panel span-6" aria-labelledby="aa-chart-heading">
        <div class="panel-head">
          <h2 id="aa-chart-heading">Artificial Analysis Index v5.1</h2>
          <span class="panel-sub">Publicly reported scores</span>
        </div>
        <div id="benchmark-chart-slot"></div>
        <p class="chart-caption">
          Claude Opus 5.6 leads at <strong>65.0</strong>; GPT-6.3 Astra (61.0) and Gemini 4 Neon (59.0) follow closely. DeepSeek V4.1 Flash punches above its tier on Terminal-Bench 4.1 (61.1%).
        </p>
      </section>

      <section class="panel span-6" aria-labelledby="eff-chart-heading">
        <div class="panel-head">
          <h2 id="eff-chart-heading">Quality-to-price efficiency</h2>
          <span class="panel-sub">AA score per blended $1 / 1M</span>
        </div>
        <div id="efficiency-chart-slot"></div>
        <p class="chart-caption">
          Blended price assumes 3:1 input:output tokens. DeepSeek off-peak pricing gives dramatically higher score-per-dollar for bulk loops and triage.
        </p>
      </section>
    </div>

    <section class="panel span-12" style="margin-bottom: var(--gap);" aria-labelledby="model-table-heading">
      <div class="panel-head">
        <div>
          <h2 id="model-table-heading">Full model specs: pricing, quality/price &amp; speed</h2>
          <span class="panel-sub">USD per 1M tokens. Reasoning tokens bill as output. Unavailable public tok/s figures show variable/dynamic note honestly.</span>
        </div>
        <div class="filter-controls">
          <div class="chip-list" role="group" aria-label="Filter models by tier">
            ${['All', 'Frontier', 'Value', 'Open-weight'].map((t) => `
              <button type="button" class="chip" data-model-tier="${esc(t)}" aria-pressed="${modelState.tier === t}">${esc(t)}</button>
            `).join('')}
          </div>
          <label for="model-sort" class="sr-only">Sort models</label>
          <select id="model-sort" class="select">
            <option value="score" ${modelState.sort === 'score' ? 'selected' : ''}>Sort: AA Index</option>
            <option value="value" ${modelState.sort === 'value' ? 'selected' : ''}>Sort: Quality / price</option>
            <option value="price" ${modelState.sort === 'price' ? 'selected' : ''}>Sort: Blended price</option>
            <option value="input" ${modelState.sort === 'input' ? 'selected' : ''}>Sort: Input price</option>
          </select>
        </div>
      </div>
      <div class="table-scroll">
        <table class="data-table compact">
          <thead>
            <tr>
              <th>Model</th>
              <th>Tier</th>
              <th class="num">AA v5.1</th>
              <th class="num">Input</th>
              <th class="num">Output</th>
              <th class="num">Blended</th>
              <th class="num">Score/$</th>
              <th>Speed</th>
              <th class="num">Ctx</th>
            </tr>
          </thead>
          <tbody>
            ${filteredModels.map((m) => `
              <tr>
                <td style="min-width:190px;max-width:260px;">
                  <a href="${esc(safeHref(m.url))}" target="_blank" rel="noopener noreferrer" style="font-weight:600;">${esc(m.name)}</a>
                  <span style="font-size:11.5px;color:var(--faint);margin-left:4px;">${esc(m.lab)}</span>
                  <div style="font-size:11.5px;color:var(--muted);margin-top:2px;">${esc(m.keyBench)}</div>
                </td>
                <td><span class="pill ${m.license === 'Open-weight' ? 'pill-positive' : m.tier === 'Frontier' ? 'pill-accent' : ''}">${esc(m.tier)}</span></td>
                <td class="num">${m.aaIndex != null ? m.aaIndex.toFixed(1) : '—'}</td>
                <td class="num">${m.inputPrice != null ? `$${m.inputPrice.toFixed(2)}` : '—'}</td>
                <td class="num">${m.outputPrice != null ? `$${m.outputPrice.toFixed(2)}` : '—'}</td>
                <td class="num">${m.blended != null ? `$${m.blended.toFixed(2)}` : esc(m.pricing)}</td>
                <td class="num" style="color:${m.scorePerDollar != null && m.scorePerDollar >= 20 ? 'var(--positive)' : 'var(--text)'};">${m.scorePerDollar != null ? m.scorePerDollar.toFixed(1) : '—'}</td>
                <td style="color:var(--muted);font-size:12px;max-width:150px;">${esc(m.speedLabel)}</td>
                <td class="num">${esc(m.context)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </section>

    <section class="span-12" style="margin-bottom: var(--gap);" aria-labelledby="deals-heading">
      <div class="panel-head" style="margin-bottom:12px;">
        <div>
          <h2 id="deals-heading" style="font-size:18px;font-weight:600;">Provider deals, discounts &amp; free tiers</h2>
          <span class="panel-sub">Verified late-December 2026 offers across Claude, Google Antigravity, Kling AI, DeepSeek, Windsurf/Cursor, OpenAI &amp; OpenRouter.</span>
        </div>
        <div class="chip-list" role="group" aria-label="Filter deals by type">
          ${dealTypes.map((dt) => `
            <button type="button" class="chip" data-deal-type="${esc(dt)}" aria-pressed="${modelState.dealType === dt}">${esc(dt)}</button>
          `).join('')}
        </div>
      </div>
      <div class="deals-grid">
        ${filteredDeals.map((d) => `
          <article class="deal-card">
            <div class="deal-top">
              <div>
                <div class="deal-provider">${esc(d.provider)}</div>
                <h3 class="deal-title">${esc(d.title)}</h3>
              </div>
              <span class="pill ${d.type === 'Limited promo' ? 'pill-warning' : d.type === 'Free tier' ? 'pill-positive' : d.type === 'Discount' ? 'pill-accent' : ''}">${esc(d.type)}</span>
            </div>
            <div class="deal-price">${esc(d.priceLabel)}</div>
            <p class="deal-summary">${esc(d.summary)}</p>
            <div class="card-foot-compact">
              <span class="mono-meta">${esc(d.window)}</span>
              <a href="${esc(safeHref(d.url))}" target="_blank" rel="noopener noreferrer" class="card-link">Official page ${icons.external}</a>
            </div>
          </article>
        `).join('')}
      </div>
    </section>

    <div class="grid-12">
      <section class="panel span-6" aria-labelledby="ai-news-heading">
        <div class="panel-head">
          <h2 id="ai-news-heading">Live AI news</h2>
          <span class="panel-sub">${aiStories.length} latest</span>
        </div>
        <div class="list-rows">
          ${aiStories.map((s) => `
            <article class="story-row">
              <div>
                <a href="${esc(safeHref(s.url))}" target="_blank" rel="noopener noreferrer" class="story-row-title">${esc(s.title)}</a>
                <div class="story-row-meta">
                  <span>${esc(s.source)}</span>
                  <span class="mono">${esc(timeAgo(s.publishedAt))}</span>
                </div>
              </div>
              <button type="button" class="btn-icon ${savedSet.has(s.id) ? 'is-active' : ''}" data-toggle-save="${esc(s.id)}" aria-label="Save story">${savedSet.has(s.id) ? icons.bookmarkFilled : icons.bookmark}</button>
            </article>
          `).join('')}
        </div>
      </section>

      <section class="panel span-6" aria-labelledby="arxiv-heading">
        <div class="panel-head">
          <h2 id="arxiv-heading">Latest arXiv cs.AI preprints</h2>
          <span class="panel-sub">${papers.length} recent</span>
        </div>
        <div class="list-rows">
          ${papers.map((p) => `
            <article class="story-row">
              <div>
                <a href="${esc(safeHref(p.url))}" target="_blank" rel="noopener noreferrer" class="story-row-title">${esc(p.title)}</a>
                <div class="story-row-meta">
                  <span>${esc(p.author)}</span>
                  <span class="mono">${esc(p.publishedAt.slice(0, 10))}</span>
                </div>
              </div>
              <button type="button" class="btn-icon ${savedSet.has(p.id) ? 'is-active' : ''}" data-toggle-save="${esc(p.id)}" aria-label="Save paper">${savedSet.has(p.id) ? icons.bookmarkFilled : icons.bookmark}</button>
            </article>
          `).join('')}
        </div>
      </section>
    </div>
  `;

  const slot = root.querySelector('#benchmark-chart-slot');
  if (slot) renderBenchmarkChart(slot, digest.models);
  const effSlot = root.querySelector('#efficiency-chart-slot');
  if (effSlot) renderEfficiencyChart(effSlot, digest.models);
}

export function renderRepos(root, ctx) {
  const { digest, state, repoState } = ctx;
  const underground = digest.underground || [];
  const kinds = ['All', ...new Set(digest.repos.map((r) => r.kind))];
  const languages = ['All', ...new Set(digest.repos.map((r) => r.language).filter(Boolean)).values()].sort();
  const q = repoState.query.trim().toLowerCase();

  let list = digest.repos.filter((r) => {
    if (repoState.kind !== 'All' && r.kind !== repoState.kind) return false;
    if (repoState.language !== 'All' && r.language !== repoState.language) return false;
    if (q) {
      const hay = `${r.name} ${r.description} ${r.kind} ${r.language || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (repoState.sort === 'today') {
    list = [...list].sort((a, b) => (b.starsToday || 0) - (a.starsToday || 0));
  } else if (repoState.sort === 'stars') {
    list = [...list].sort((a, b) => (b.stars || 0) - (a.stars || 0));
  } else {
    list = [...list].sort((a, b) => a.name.localeCompare(b.name));
  }

  root.innerHTML = `
    <div class="title-row">
      <div>
        <h1>Git repo skills &amp; radar</h1>
        <p class="title-sub">Live GitHub Trending repos, verified agent skills, MCP servers, and underground tools.</p>
      </div>
      <div class="title-actions">
        <div class="subtab-bar" role="group" aria-label="Repo view mode">
          <button type="button" class="subtab-btn" data-repo-tab="trending" aria-pressed="${repoState.tab !== 'underground'}">Trending &amp; Skills (${digest.repos.length})</button>
          <button type="button" class="subtab-btn" data-repo-tab="underground" aria-pressed="${repoState.tab === 'underground'}">Underground Radar (${underground.length})</button>
        </div>
        ${!state.hasGithubToken ? `<a href="#/sources" class="btn btn-secondary btn-sm">Add GitHub token</a>` : '<span class="pill pill-positive">Search API live</span>'}
      </div>
    </div>

    ${repoState.tab === 'underground' ? `
      <div class="radar-grid">
        ${underground.map((u) => `
          <article class="radar-card">
            <div class="radar-top">
              <div>
                <a href="${esc(safeHref(u.url))}" target="_blank" rel="noopener noreferrer" class="repo-name">${esc(u.name)}</a>
                <div style="font-size:12px;color:var(--faint);margin-top:2px;">${esc(u.category)} · ${esc(u.language)}</div>
              </div>
              <span class="pill pill-accent">${esc(u.signal)}</span>
            </div>
            <p class="radar-summary">${esc(u.whyFuture)}</p>
            <div class="card-foot-compact">
              <span class="pill pill-positive">${esc(u.cvMatch)}</span>
              <div class="install-box">
                <code class="install-code" style="max-width:170px;" title="${esc(u.installCmd)}">${esc(u.installCmd)}</code>
                <button type="button" class="btn-icon" style="height:24px;min-width:24px;padding:0;" data-copy-cmd="${esc(u.installCmd)}" aria-label="Copy command for ${esc(u.name)}">${icons.copy}</button>
              </div>
            </div>
          </article>
        `).join('')}
      </div>
    ` : `
      <div class="filter-bar">
        <div class="chip-list" role="group" aria-label="Filter repositories by kind">
          ${kinds.map((k) => {
            const count = k === 'All' ? digest.repos.length : digest.repos.filter((r) => r.kind === k).length;
            return `
              <button type="button" class="chip" data-repo-kind="${esc(k)}" aria-pressed="${repoState.kind === k}">
                <span>${esc(k)}</span>
                <span class="chip-count">${count}</span>
              </button>
            `;
          }).join('')}
        </div>
        <div class="filter-controls">
          <label for="repo-search" class="sr-only">Search repositories</label>
          <input id="repo-search" type="search" class="input input-search" placeholder="Search repos or skills…" value="${esc(repoState.query)}">
          <label for="repo-lang" class="sr-only">Language</label>
          <select id="repo-lang" class="select">
            ${languages.map((l) => `<option value="${esc(l)}" ${repoState.language === l ? 'selected' : ''}>${l === 'All' ? 'All languages' : esc(l)}</option>`).join('')}
          </select>
          <label for="repo-sort" class="sr-only">Sort repositories</label>
          <select id="repo-sort" class="select">
            <option value="today" ${repoState.sort === 'today' ? 'selected' : ''}>Stars today</option>
            <option value="stars" ${repoState.sort === 'stars' ? 'selected' : ''}>Total stars</option>
            <option value="name" ${repoState.sort === 'name' ? 'selected' : ''}>Name A–Z</option>
          </select>
        </div>
      </div>

      <section class="panel span-12">
        ${list.length === 0 ? `
          <div class="empty-state">
            <p>No repositories match the selected filters.</p>
            <button type="button" class="btn btn-secondary" id="repo-clear-filters">Clear filters</button>
          </div>
        ` : `
          <div class="table-scroll">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Repository</th>
                  <th>Kind</th>
                  <th>Language</th>
                  <th class="num">Stars</th>
                  <th class="num">Today</th>
                  <th>Install command</th>
                </tr>
              </thead>
              <tbody>
                ${list.map((r) => {
                  const isCvFit = /\b(mcp|skill|agent|typescript|react|redis|security|3d|game|docker|scanner)\b/i.test(`${r.name} ${r.description} ${r.kind} ${r.language || ''}`);
                  return `
                    <tr>
                      <td style="min-width:260px;">
                        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                          <a href="${esc(safeHref(r.url))}" target="_blank" rel="noopener noreferrer" class="repo-name">${esc(r.name)}</a>
                          ${isCvFit ? '<span class="pill pill-positive">Stack match</span>' : ''}
                          ${r.starsToday && r.starsToday >= 1000 ? '<span class="pill pill-warning">Breakout</span>' : ''}
                        </div>
                        <div style="font-size:12.5px;color:var(--muted);margin-top:3px;max-width:48ch;">${esc(r.description)}</div>
                        <div style="font-size:11.5px;color:var(--faint);margin-top:3px;">${esc(r.source)}</div>
                      </td>
                      <td><span class="pill ${r.kind === 'Skill Pack' || r.kind === 'MCP Server' ? 'pill-accent' : r.kind === 'Security' ? 'pill-warning' : ''}">${esc(r.kind)}</span></td>
                      <td style="color:var(--muted);white-space:nowrap;">${esc(r.language || '—')}</td>
                      <td class="num">${esc(r.starsLabel || '—')}</td>
                      <td class="num" style="color:${r.starsToday ? 'var(--positive)' : 'var(--faint)'};">${r.starsToday ? `+${fmtNumber(r.starsToday)}` : '—'}</td>
                      <td>
                        <div class="install-box">
                          <code class="install-code" title="${esc(r.installCmd)}">${esc(r.installCmd)}</code>
                          <button type="button" class="btn-icon" style="height:26px;min-width:26px;padding:0;" data-copy-cmd="${esc(r.installCmd)}" aria-label="Copy install command for ${esc(r.name)}">
                            ${icons.copy}
                          </button>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `}
      </section>
    `}
  `;
}

export function renderVideos(root, ctx) {
  const { digest, state, videoState } = ctx;
  const influencers = digest.influencers || [];
  const channels = ['All', ...new Set(digest.videos.map((v) => v.channel))];
  const watchedSet = new Set(state.watchedVideoIds);
  const savedSet = new Set(state.bookmarks);
  const q = videoState.query.trim().toLowerCase();

  const filtered = digest.videos.filter((v) => {
    if (videoState.channel !== 'All' && v.channel !== videoState.channel) return false;
    if (videoState.unwatchedOnly && watchedSet.has(v.id)) return false;
    if (q) {
      const hay = `${v.title} ${v.channel} ${v.summary}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const shown = filtered.slice(0, videoState.limit || 12);
  const remaining = Math.max(0, filtered.length - shown.length);

  const infFiltered = influencers.filter((inf) => {
    if (videoState.platform !== 'All' && inf.platform !== videoState.platform) return false;
    if (videoState.topic !== 'All' && inf.topic !== videoState.topic) return false;
    return true;
  });
  const topics = ['All', ...new Set(influencers.map((i) => i.topic))];

  root.innerHTML = `
    <div class="title-row">
      <div>
        <h1>Video desk &amp; creators</h1>
        <p class="title-sub">Live YouTube uploads (click-to-play modal) plus curated Instagram Reels and YouTube voices to follow.</p>
      </div>
      <div class="title-actions">
        <div class="subtab-bar" role="group" aria-label="Video view mode">
          <button type="button" class="subtab-btn" data-video-tab="youtube" aria-pressed="${videoState.tab !== 'influencers'}">YouTube feed (${digest.videos.length})</button>
          <button type="button" class="subtab-btn" data-video-tab="influencers" aria-pressed="${videoState.tab === 'influencers'}">Influencers &amp; Reels (${influencers.length})</button>
        </div>
      </div>
    </div>

    ${videoState.tab === 'influencers' ? `
      <div class="filter-bar">
        <div class="chip-list" role="group" aria-label="Filter creators by platform">
          ${['All', 'Instagram Reels', 'YouTube'].map((p) => `
            <button type="button" class="chip" data-inf-platform="${esc(p)}" aria-pressed="${videoState.platform === p}">${esc(p)}</button>
          `).join('')}
        </div>
        <div class="chip-list" role="group" aria-label="Filter creators by topic">
          ${topics.map((t) => `
            <button type="button" class="chip" data-inf-topic="${esc(t)}" aria-pressed="${videoState.topic === t}">${esc(t)}</button>
          `).join('')}
        </div>
      </div>
      <div class="influencer-grid">
        ${infFiltered.map((inf) => `
          <article class="influencer-card">
            <div class="influencer-top">
              <div>
                <h2 style="font-size:15px;font-weight:600;">${esc(inf.name)}</h2>
                <div class="influencer-handle">${esc(inf.handle)}</div>
              </div>
              <span class="pill ${inf.platform === 'Instagram Reels' ? 'pill-accent' : ''}">${esc(inf.platform === 'Instagram Reels' ? 'Reels' : 'YouTube')}</span>
            </div>
            <p class="influencer-why">${esc(inf.why)}</p>
            <div class="card-foot-compact">
              <span class="pill">${esc(inf.topic)}</span>
              <a href="${esc(safeHref(inf.url))}" target="_blank" rel="noopener noreferrer" class="card-link">Follow ${icons.external}</a>
            </div>
          </article>
        `).join('')}
      </div>
    ` : `
      <div class="filter-bar">
        <div class="chip-list" role="group" aria-label="Filter videos by channel">
          ${channels.map((c) => {
            const count = c === 'All' ? digest.videos.length : digest.videos.filter((v) => v.channel === c).length;
            return `
              <button type="button" class="chip" data-video-channel="${esc(c)}" aria-pressed="${videoState.channel === c}">
                <span>${esc(c)}</span>
                <span class="chip-count">${count}</span>
              </button>
            `;
          }).join('')}
        </div>
        <div class="filter-controls">
          <button type="button" class="chip" id="video-unwatched-btn" aria-pressed="${videoState.unwatchedOnly}">Unwatched only</button>
          <label for="video-search" class="sr-only">Search videos</label>
          <input id="video-search" type="search" class="input input-search" placeholder="Search videos…" value="${esc(videoState.query)}">
        </div>
      </div>

      ${filtered.length === 0 ? `
        <div class="empty-state">
          <p>No videos match the current filter.</p>
          <button type="button" class="btn btn-secondary" id="video-clear-filters">Clear filters</button>
        </div>
      ` : `
        <div class="video-grid cols-3">
          ${shown.map((v) => renderVideoCard(v, { watched: watchedSet.has(v.id), saved: savedSet.has(v.id) })).join('')}
        </div>
        ${remaining > 0 ? `
          <div class="load-more-row">
            <button type="button" class="btn btn-secondary" id="video-load-more">Show ${Math.min(12, remaining)} more videos (${remaining} remaining)</button>
          </div>
        ` : ''}
      `}
    `}
  `;
}

export function renderForecast(root, ctx) {
  const { digest, state, forecastState } = ctx;
  const profile = digest.careerProfile;
  if (!profile) {
    root.innerHTML = '<div class="empty-state"><p>Career forecast data unavailable. Refresh feeds to load.</p></div>';
    return;
  }

  const doneSet = new Set(state.completedActionIds || []);
  const strongCount = profile.stackReadiness.filter((s) => s.score >= 70).length;
  const gapCount = profile.stackReadiness.filter((s) => s.score < 70).length;
  const doneCount = profile.weeklyActions.filter((a) => doneSet.has(a.id)).length;
  const tags = ['All', ...new Set(profile.careerPaths.map((p) => p.tag))];
  const paths = profile.careerPaths.filter((p) => forecastState.pathTag === 'All' || p.tag === forecastState.pathTag);
  const recSkills = profile.recommendedSkills || [];
  const playbooks = profile.projectPlaybooks || [];
  const skillRoles = ['All', ...new Set(recSkills.map((s) => s.role))];
  const filteredSkills = recSkills.filter((s) => (forecastState.skillRole || 'All') === 'All' || s.role === forecastState.skillRole);
  const projectGroups = ['All', ...new Set(playbooks.map((p) => p.group))];
  const filteredProjects = playbooks.filter((p) => (forecastState.projectGroup || 'All') === 'All' || p.group === forecastState.projectGroup);

  root.innerHTML = `
    <div class="title-row">
      <div>
        <h1>Prediction &amp; career forecast</h1>
        <p class="title-sub">
          ${profile.isTemplate ? '<span class="pill pill-warning" style="margin-right:6px;">Template</span>' : ''}
          <strong>${esc(profile.name)}</strong>${profile.title ? ` (${esc(profile.title)})` : ''} · Source: <code class="mono">${esc(profile.sourceFile || 'data/profile.json')}</code>
        </p>
      </div>
      <div class="title-actions">
        <button type="button" class="btn btn-secondary" id="open-profile-editor-btn">Edit profile</button>
        <a href="#/repos" class="btn btn-secondary">Underground radar</a>
        <a href="#/models" class="btn btn-primary">Compare AI deals</a>
      </div>
    </div>

    <section class="kpi-strip" aria-label="Career readiness summary">
      <div class="kpi-cell is-lead">
        <span class="kpi-label">Strong stack areas</span>
        <span class="kpi-value">${strongCount}/${profile.stackReadiness.length || 0}</span>
        <span class="kpi-meta">${esc(profile.stackReadiness.filter((s) => s.score >= 70).slice(0, 2).map((s) => s.area).join(', ') || 'Customize in Edit profile')}</span>
      </div>
      <div class="kpi-cell">
        <span class="kpi-label">Priority upgrades</span>
        <span class="kpi-value">${gapCount}</span>
        <span class="kpi-meta">${esc(profile.stackReadiness.filter((s) => s.score < 70).slice(0, 2).map((s) => s.area).join(', ') || 'None flagged')}</span>
      </div>
      <div class="kpi-cell">
        <span class="kpi-label">Weekly actions done</span>
        <span class="kpi-value">${doneCount}/${profile.weeklyActions.length}</span>
        <span class="kpi-meta">Tracked persistently in local state</span>
      </div>
      <div class="kpi-cell">
        <span class="kpi-label">Top path fit</span>
        <span class="kpi-value">${profile.careerPaths.length ? `${Math.max(...profile.careerPaths.map((p) => p.fit))}%` : '—'}</span>
        <span class="kpi-meta">${playbooks.length} project playbooks · ${recSkills.length} skills</span>
      </div>
    </section>

    <div class="grid-12">
      <section class="panel span-7" aria-labelledby="fit-chart-heading">
        <div class="panel-head">
          <h2 id="fit-chart-heading">Profile stack vs market demand</h2>
          <span class="panel-sub">Editable via Edit profile</span>
        </div>
        <div id="fit-chart-slot"></div>
        <p class="chart-caption">${esc(profile.summary)}</p>
      </section>

      <section class="panel span-5" aria-labelledby="weekly-actions-heading">
        <div class="panel-head">
          <h2 id="weekly-actions-heading">Recommended actions this week</h2>
          <span class="mono-meta">${doneCount}/${profile.weeklyActions.length} done</span>
        </div>
        <div class="action-check-list">
          ${profile.weeklyActions.map((a) => {
            const done = doneSet.has(a.id);
            return `
              <label class="action-check-row ${done ? 'is-done' : ''}">
                <input type="checkbox" class="action-checkbox" data-toggle-action="${esc(a.id)}" ${done ? 'checked' : ''}>
                <span>
                  <span class="action-check-title">
                    <span>${esc(a.title)}</span>
                    <span class="pill ${a.tag === 'Deal expiring' ? 'pill-warning' : 'pill-accent'}">${esc(a.tag)}</span>
                  </span>
                  <span class="action-check-detail" style="display:block;">${esc(a.detail)}</span>
                </span>
              </label>
            `;
          }).join('')}
        </div>
      </section>
    </div>

    <section class="span-12" style="margin-bottom: var(--gap);" aria-labelledby="career-paths-heading">
      <div class="panel-head" style="margin-bottom:12px;">
        <div>
          <h2 id="career-paths-heading" style="font-size:18px;font-weight:600;">Career path options (2026-2030)</h2>
          <span class="panel-sub">Scored against your profile's strengths, experience, and goals.</span>
        </div>
        <div class="chip-list" role="group" aria-label="Filter career paths">
          ${tags.map((t) => `
            <button type="button" class="chip" data-path-tag="${esc(t)}" aria-pressed="${forecastState.pathTag === t}">${esc(t)}</button>
          `).join('')}
        </div>
      </div>
      <div class="career-grid">
        ${paths.map((p) => `
          <article class="career-card">
            <div class="career-head">
              <div>
                <h3 class="career-title">${esc(p.name)}</h3>
                <div class="career-meta-row" style="margin-top:6px;">
                  <span class="pill ${p.tag === 'Fastest win' ? 'pill-accent' : p.tag === 'Immediate revenue' ? 'pill-positive' : ''}">${esc(p.tag)}</span>
                  <span class="mono-meta">${esc(p.horizon)}</span>
                </div>
              </div>
              <span class="career-fit">${p.fit}%</span>
            </div>
            <dl class="career-dl">
              <div><dt>Your edge:</dt><dd>${esc(p.whyYou)}</dd></div>
              <div><dt>News signal:</dt><dd>${esc(p.newsSignal)}</dd></div>
              <div><dt>Gap to close:</dt><dd>${esc(p.gap)}</dd></div>
              <div><dt>30-day proof:</dt><dd>${esc(p.milestone)}</dd></div>
            </dl>
          </article>
        `).join('')}
      </div>
    </section>

    <div class="grid-12">
      <section class="panel span-7" aria-labelledby="roadmap-heading">
        <div class="panel-head">
          <h2 id="roadmap-heading">Skill upgrade roadmap</h2>
          <span class="panel-sub">Ordered by priority for your profile</span>
        </div>
        <div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th>Skill</th>
                <th>Priority</th>
                <th>Est.</th>
                <th>Why now &amp; proof to ship</th>
              </tr>
            </thead>
            <tbody>
              ${profile.upgradeRoadmap.map((r) => `
                <tr>
                  <td style="font-weight:500;min-width:165px;">${esc(r.skill)}</td>
                  <td><span class="pill ${r.priority === 'Critical' ? 'pill-negative' : r.priority === 'High' ? 'pill-warning' : ''}">${esc(r.priority)}</span></td>
                  <td class="mono" style="white-space:nowrap;font-size:12px;color:var(--faint);">${esc(r.est)}</td>
                  <td style="font-size:12.5px;color:var(--muted);">
                    <div>${esc(r.reason)}</div>
                    <div style="color:var(--text);margin-top:2px;">Proof: ${esc(r.proof)}</div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </section>

      <section class="panel span-5" aria-labelledby="predictions-heading">
        <div class="panel-head">
          <h2 id="predictions-heading">2027 tech predictions</h2>
          <span class="panel-sub">Grounded in current signals</span>
        </div>
        <ul class="takeaway-list">
          ${profile.predictions.map((pr) => `
            <li class="takeaway-row">
              <div class="takeaway-head">
                <span class="takeaway-title">${esc(pr.title)}</span>
                <span class="pill ${pr.confidence === 'High' ? 'pill-accent' : ''}">${esc(pr.horizon)}</span>
              </div>
              <p class="takeaway-note">${esc(pr.detail)}</p>
            </li>
          `).join('')}
        </ul>
        <div class="source-breakdown">
          <div class="source-breakdown-head">
            <span>Underground signals to watch</span>
            <span class="mono-meta">Early bets</span>
          </div>
          <ul class="takeaway-list">
            ${(digest.underground || []).slice(0, 3).map((u) => `
              <li class="takeaway-row" style="padding:8px 0;">
                <div class="takeaway-head">
                  <a href="${esc(safeHref(u.url))}" target="_blank" rel="noopener noreferrer" class="repo-name" style="font-size:12.5px;">${esc(u.name)}</a>
                  <span class="pill">${esc(u.signal)}</span>
                </div>
                <p class="takeaway-note">${esc(u.whyFuture)}</p>
              </li>
            `).join('')}
          </ul>
        </div>
        <div class="panel-foot">
          <a href="#/repos" class="card-link">Explore Underground Radar ${(digest.underground || []).length} ${icons.chevronRight}</a>
        </div>
      </section>
    </div>

    ${playbooks.length ? `
      <section class="span-12" style="margin-bottom: var(--gap);" aria-labelledby="playbooks-heading">
        <div class="panel-head" style="margin-bottom:12px;">
          <div>
            <h2 id="playbooks-heading" style="font-size:18px;font-weight:600;">Your projects: upgrades &amp; tools to use</h2>
            <span class="panel-sub">Matched to the projects defined in your profile JSON.</span>
          </div>
          <div class="chip-list" role="group" aria-label="Filter project playbooks">
            ${projectGroups.map((g) => `
              <button type="button" class="chip" data-project-group="${esc(g)}" aria-pressed="${(forecastState.projectGroup || 'All') === g}">${esc(g)}</button>
            `).join('')}
          </div>
        </div>
        <div class="playbook-grid">
          ${filteredProjects.map((p) => `
            <article class="playbook-card">
              <div class="playbook-head">
                <div>
                  <h3 class="playbook-title">${esc(p.name)}</h3>
                  <div class="playbook-status">${esc(p.status)}</div>
                </div>
                <span class="pill ${p.group === 'Open Source' ? 'pill-accent' : p.group === 'AI / Web Apps' ? 'pill-positive' : ''}">${esc(p.group)}</span>
              </div>
              <div class="playbook-stack"><strong>Use with:</strong> ${esc(p.useStack)}</div>
              <ul class="playbook-list">
                ${p.improvements.map((imp) => `<li>${esc(imp)}</li>`).join('')}
              </ul>
              <div class="playbook-win"><span>Quick win:</span> ${esc(p.quickWin)}</div>
            </article>
          `).join('')}
        </div>
      </section>
    ` : ''}

    ${recSkills.length ? `
      <section class="panel span-12" aria-labelledby="rec-skills-heading">
        <div class="panel-head">
          <div>
            <h2 id="rec-skills-heading">Recommended skills &amp; tools stack</h2>
            <span class="panel-sub">Install directly into Claude Code, Cursor, Codex, or Antigravity for your projects.</span>
          </div>
          <div class="chip-list" role="group" aria-label="Filter recommended skills by role">
            ${skillRoles.map((r) => `
              <button type="button" class="chip" data-skill-role="${esc(r)}" aria-pressed="${(forecastState.skillRole || 'All') === r}">${esc(r)}</button>
            `).join('')}
          </div>
        </div>
        <div class="skill-stack-grid">
          ${filteredSkills.map((sk) => `
            <div class="skill-stack-card">
              <div class="skill-stack-top">
                <a href="${esc(safeHref(sk.url))}" target="_blank" rel="noopener noreferrer" class="repo-name">${esc(sk.name)}</a>
                <span class="pill ${sk.role === 'Security' || sk.role === 'MCP & Builder' ? 'pill-accent' : ''}">${esc(sk.role)}</span>
              </div>
              <p class="skill-stack-desc">${esc(sk.useFor)}</p>
              <div class="skill-stack-foot">
                <div class="install-box" style="flex:1;min-width:0;justify-content:space-between;">
                  <code class="install-code" style="max-width:none;" title="${esc(sk.installCmd)}">${esc(sk.installCmd)}</code>
                  <button type="button" class="btn-icon" style="height:26px;min-width:26px;padding:0;" data-copy-cmd="${esc(sk.installCmd)}" aria-label="Copy install command for ${esc(sk.name)}">
                    ${icons.copy}
                  </button>
                </div>
              </div>
            </div>
          `).join('')}
        </div>
      </section>
    ` : ''}
  `;

  const fitSlot = root.querySelector('#fit-chart-slot');
  if (fitSlot) renderFitChart(fitSlot, profile.stackReadiness);
}

export function renderSources(root, ctx) {
  const { digest, state, sources, editions, offlineMode, addSourceError, confirmReset } = ctx;
  const statusMap = new Map(digest.sourceStatus.map((s) => [s.id, s]));

  root.innerHTML = `
    <div class="title-row">
      <div>
        <h1>Sources &amp; settings</h1>
        <p class="title-sub">Manage daily feeds, YouTube channels, theme, archive, and optional GitHub token.</p>
      </div>
    </div>

    <section class="settings-section">
      <div class="settings-label-col">
        <h2>Appearance &amp; refresh</h2>
        <p>Choose between the cool blue-grey ledger light theme and a true neutral dark theme. Auto-refresh runs only while the tab is open.</p>
      </div>
      <div class="panel">
        <div class="switch-row">
          <div>
            <div class="switch-title">Dark theme</div>
            <div class="switch-desc">Uses neutral #000/#111 surfaces with high-contrast text.</div>
          </div>
          <button type="button" class="toggle" role="switch" id="settings-theme-toggle" aria-checked="${state.theme === 'dark'}" aria-label="Toggle dark theme"></button>
        </div>
        <div class="field" style="margin-top:16px;margin-bottom:0;">
          <label for="settings-refresh-interval">Auto-refresh interval</label>
          <select id="settings-refresh-interval" class="select" style="max-width:220px;">
            <option value="0" ${state.autoRefreshMinutes === 0 ? 'selected' : ''}>Manual only</option>
            <option value="15" ${state.autoRefreshMinutes === 15 ? 'selected' : ''}>Every 15 minutes</option>
            <option value="30" ${state.autoRefreshMinutes === 30 ? 'selected' : ''}>Every 30 minutes</option>
            <option value="60" ${state.autoRefreshMinutes === 60 ? 'selected' : ''}>Every 60 minutes</option>
          </select>
        </div>
      </div>
    </section>

    <section class="settings-section">
      <div class="settings-label-col">
        <h2>Editions &amp; exports</h2>
        <p>Every refresh archives the day's snapshot under <code class="mono">data/editions/</code>. Download your daily brief for Obsidian, Notion, or archives.</p>
        <div class="settings-summary">${editions.length || 1} edition(s) available</div>
      </div>
      <div class="panel">
        <div class="inline-form-row">
          <a href="/api/export?format=md" class="btn btn-primary" data-export-md>
            <span class="btn-icon-inline">${icons.download}</span>
            <span>Download Markdown</span>
          </a>
          <a href="/api/export?format=json" class="btn btn-secondary" data-export-json>
            <span class="btn-icon-inline">${icons.download}</span>
            <span>Download JSON</span>
          </a>
        </div>
        ${editions.length > 0 ? `
          <div style="margin-top:16px;display:flex;gap:6px;flex-wrap:wrap;">
            ${editions.map((ed) => `<button type="button" class="chip" data-open-edition="${esc(ed)}">${esc(ed)}</button>`).join('')}
          </div>
        ` : ''}
      </div>
    </section>

    <section class="settings-section">
      <div class="settings-label-col">
        <h2>Tracked sources</h2>
        <p>Toggle built-in RSS, Atom, JSON, YouTube channel, and GitHub Trending sources. Hit Refresh in the header after changing sources.</p>
        <div class="settings-summary">${sources.filter((s) => s.enabled !== false).length} of ${sources.length} enabled</div>
      </div>
      <div class="panel">
        ${sources.map((s) => {
          const health = statusMap.get(s.id);
          return `
            <div class="source-health-row">
              <div style="min-width:0;">
                <div class="source-name">${esc(s.name)} ${s.custom ? '<span class="pill">Custom</span>' : ''}</div>
                <div class="source-desc">${esc(s.description || s.url)}</div>
              </div>
              <span class="mono-meta">${health ? `${health.count} items` : '—'}</span>
              ${health
                ? `<span class="pill ${health.ok ? 'pill-positive' : 'pill-negative'}">${health.ok ? `OK ${health.latencyMs}ms` : 'Error'}</span>`
                : `<span class="pill">${esc(s.type)}</span>`}
              <div style="display:flex;align-items:center;gap:6px;">
                <button type="button" class="toggle" role="switch" data-toggle-source="${esc(s.id)}" aria-checked="${s.enabled !== false}" aria-label="Enable ${esc(s.name)}"></button>
                ${s.custom ? `<button type="button" class="btn-icon" data-remove-source="${esc(s.id)}" aria-label="Remove ${esc(s.name)}">${icons.trash}</button>` : ''}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </section>

    <section class="settings-section">
      <div class="settings-label-col">
        <h2>Add custom source</h2>
        <p>Track any RSS/Atom news feed or YouTube channel directly in your daily briefing.</p>
      </div>
      <div class="panel">
        <form id="add-source-form" novalidate>
          <div class="field-row">
            <div class="field">
              <label for="src-name">Display name</label>
              <input id="src-name" name="name" type="text" class="input" placeholder="e.g. CSS-Tricks" required ${offlineMode ? 'disabled' : ''}>
            </div>
            <div class="field">
              <label for="src-type">Source type</label>
              <select id="src-type" name="type" class="select" ${offlineMode ? 'disabled' : ''}>
                <option value="rss">RSS / Atom feed</option>
                <option value="youtube">YouTube channel ID</option>
              </select>
            </div>
          </div>
          <div class="field-row">
            <div class="field">
              <label for="src-target" id="src-target-label">Feed URL</label>
              <input id="src-target" name="target" type="text" class="input" placeholder="https://css-tricks.com/feed/" required ${offlineMode ? 'disabled' : ''}>
              <span class="field-hint" id="src-target-hint">Accepts http:// or https:// RSS/Atom feeds.</span>
            </div>
            <div class="field">
              <label for="src-category">Category</label>
              <select id="src-category" name="category" class="select" ${offlineMode ? 'disabled' : ''}>
                <option value="ai">AI Models</option>
                <option value="it">IT &amp; Security</option>
                <option value="web" selected>Web Dev</option>
                <option value="tech">New Tech</option>
                <option value="research">Research</option>
              </select>
            </div>
          </div>
          ${addSourceError ? `<p class="field-error" role="alert" style="margin-bottom:10px;">${esc(addSourceError)}</p>` : ''}
          ${offlineMode ? '<p class="field-hint" style="margin-bottom:10px;">Start the local server with <code class="mono">npm start</code> to save custom sources.</p>' : ''}
          <button type="submit" class="btn btn-primary" ${offlineMode ? 'disabled' : ''}>Add source</button>
        </form>
      </div>
    </section>

    <section class="settings-section">
      <div class="settings-label-col">
        <h2>GitHub Search API token</h2>
        <p>Optional. GitHub Trending works without a token; adding a personal token unlocks live <code class="mono">topic:agent-skills</code> Search API queries without hitting shared IP rate limits.</p>
      </div>
      <div class="panel">
        <form id="github-token-form">
          <div class="field">
            <label for="gh-token-input">Personal access token ${state.hasGithubToken ? '<span class="pill pill-positive" style="margin-left:6px;">Configured</span>' : ''}</label>
            <div class="inline-form-row">
              <input id="gh-token-input" type="password" class="input mono" placeholder="${state.hasGithubToken ? 'Saved server-side (enter new value to replace)' : 'ghp_…'}" autocomplete="off" ${offlineMode ? 'disabled' : ''}>
              <button type="button" class="btn btn-secondary" id="toggle-token-visibility" aria-label="Show token">${icons.eye}</button>
              <button type="submit" class="btn btn-primary" ${offlineMode ? 'disabled' : ''}>Save token</button>
            </div>
            <span class="field-hint">Stored locally in <code class="mono">data/user-state.json</code> and never echoed back to the browser.</span>
          </div>
        </form>
      </div>
    </section>

    <section class="settings-section">
      <div class="settings-label-col">
        <h2>Reading history</h2>
        <p>Clears your saved bookmarks, read story markers, and watched video indicators.</p>
        <div class="settings-summary">${state.bookmarks.length} saved · ${state.readStoryIds.length} read · ${state.watchedVideoIds.length} watched</div>
      </div>
      <div class="panel">
        ${confirmReset ? `
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <span style="font-size:13.5px;color:var(--negative);font-weight:500;">Reset all bookmarks, read, and watched states?</span>
            <button type="button" class="btn btn-danger" id="confirm-reset-btn">Yes, clear history</button>
            <button type="button" class="btn btn-secondary" id="cancel-reset-btn">Cancel</button>
          </div>
        ` : `
          <button type="button" class="btn btn-danger" id="reset-history-btn">Clear reading history</button>
        `}
      </div>
    </section>
  `;
}
