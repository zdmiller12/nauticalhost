# nauticalhost

Personal monorepo: portfolio site, tools, and other projects, each independently deployable.

## Layout

- `site/` — personal site (Astro, deployed on Cloudflare Workers): Home, photo
  Compendium, Personal, Professional, and Widgets — see
  [`site/USER_GUIDE.md`](site/USER_GUIDE.md)
- `probes/` — opt-in real-browser checks for behavior `site/`'s happy-dom suite
  cannot see (pointer capture, hit-testing, computed style) — see
  [`probes/README.md`](probes/README.md)
- `tools/` — hosted tools (e.g. Word API), each its own sub-project (planned)
- `photos/` — photo/data hosting (planned)

See `docs/superpowers/specs/` for design docs.
