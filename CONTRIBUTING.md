# Contributing to Signal Desk

Thank you for helping keep Signal Desk accurate, fast, and zero-dependency!

## Easy Ways to Contribute

All curated data lives in standalone JSON files under `config/` — no JavaScript changes needed:

- `config/sources.json` — add reliable RSS, Atom, JSON, or YouTube channel Atom feeds (`type: "youtube"`, valid `UC...` `channelId`).
- `config/models.json` — update benchmark scores, API pricing (per 1M tokens), speed measurements, or new releases. Include a source link (`url`).
- `config/deals.json` — add legitimate provider free tiers, student promos, annual discounts, or limited-time offers (no third-party coupon-aggregator codes).
- `config/underground.json` — nominate emerging open-source projects, protocols, or hardware-AI experiments worth watching.
- `config/influencers.json` — add high-signal Instagram Reels, YouTube, or developer educators.
- `config/curated-skills.json` — add verified agent skill packs, MCP servers, or security scanners.

## Before Opening a Pull Request

1. Keep the app **zero-dependency** (Node.js built-ins only, no runtime npm packages).
2. Run tests and verify all configs parse cleanly:
   ```bash
   npm test
   ```
3. Never commit personal resumes, `data/profile.json`, `data/user-state.json`, or API tokens.
4. Keep UI copy concise and avoid emoji icons in chrome/controls.

## Code Style

- ES modules (`"type": "module"`).
- Escape all external feed content before rendering into HTML.
- Respect `prefers-reduced-motion`, keyboard focus outlines, and WCAG 4.5:1 contrast in both light and dark themes.
