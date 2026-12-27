import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyCategory,
  decodeEntities,
  dedupeByUrl,
  loadConfigs,
  parseGitHubTrending,
  parseRssOrAtom,
  parseYouTubeFeed,
  safeUrl,
  stripEmoji,
  stripHtml
} from '../scripts/collector.mjs';

test('configs load cleanly from config/*.json', async () => {
  const cfg = await loadConfigs();
  assert.ok(Array.isArray(cfg.sources) && cfg.sources.length >= 10);
  assert.ok(Array.isArray(cfg.models) && cfg.models.length >= 4);
  assert.ok(Array.isArray(cfg.deals) && cfg.deals.length >= 4);
  assert.ok(Array.isArray(cfg.underground) && cfg.underground.length >= 4);
  assert.ok(Array.isArray(cfg.influencers) && cfg.influencers.length >= 6);
  assert.ok(cfg.profile && typeof cfg.profile.name === 'string');
});

test('decodeEntities, stripHtml, and stripEmoji sanitize cleanly', () => {
  assert.equal(decodeEntities('A &amp; B &lt;3 &#39;ok&#39;'), "A & B <3 'ok'");
  assert.equal(stripHtml('<p>Hello <b>world</b><script>alert(1)</script></p>'), 'Hello world');
  assert.equal(stripEmoji('AI radar'), 'AI radar');
});

test('safeUrl only permits http/https', () => {
  assert.equal(safeUrl('https://github.com/org/repo'), 'https://github.com/org/repo');
  assert.equal(safeUrl('javascript:alert(1)'), null);
  assert.equal(safeUrl('file:///etc/passwd'), null);
});

test('classifyCategory routes categories accurately', () => {
  assert.equal(classifyCategory('Claude Opus 5.6 leads coding benchmarks'), 'ai');
  assert.equal(classifyCategory('New Collision Attacks on SHA-512', '', 'web'), 'it');
  assert.equal(classifyCategory('Vite adds Rust-based Rolldown bundler', '', 'it'), 'web');
  assert.equal(classifyCategory('Nvidia EUV capacity share reaches 9%', '', 'it'), 'tech');
});

test('parseRssOrAtom and parseYouTubeFeed handle standard feeds', () => {
  const rss = `<rss><channel><item><title>Major Patch</title><link>https://news.ycombinator.com/</link><description>CVE-2026-1234</description><pubDate>Sun, 27 Dec 2026 12:00:00 GMT</pubDate></item></channel></rss>`;
  assert.equal(parseRssOrAtom(rss, { id: 't', name: 'Test', category: 'it' }).length, 1);

  const yt = `<feed><entry><yt:videoId>xyz123</yt:videoId><title>Demo</title><author><name>Channel</name></author><published>2026-12-26T15:00:00Z</published><media:group><media:thumbnail url="https://i.ytimg.com/vi/xyz123/hqdefault.jpg" /><media:description>Hi</media:description></media:group></entry></feed>`;
  const vids = parseYouTubeFeed(yt, { id: 'yt-t', name: 'Test' });
  assert.equal(vids[0].embedUrl, 'https://www.youtube-nocookie.com/embed/xyz123?rel=0');
});

test('parseGitHubTrending and dedupeByUrl work accurately', () => {
  const html = `<article class="Box-row"><h2><a href="/org/my-agent-skills">org / my-agent-skills</a></h2><p class="col-9">Agent skills toolkit</p><span itemprop="programmingLanguage">TypeScript</span><a href="/org/my-agent-skills/stargazers">5,100</a><span>240 stars today</span></article>`;
  const repos = parseGitHubTrending(html);
  assert.equal(repos[0].kind, 'Skill Pack');
  assert.equal(repos[0].installCmd, 'npx skills add org/my-agent-skills');
  assert.equal(dedupeByUrl([{ url: 'https://a.org/p/' }, { url: 'https://a.org/p#top' }, { url: 'https://b.org/q' }]).length, 2);
});
