# Ops: monitoring

The game serves Prometheus metrics at `/metrics` (players online, page visits by referrer and
`?ref=` campaign, guest starts and sign-ups by campaign, gameplay counters, tick time, memory,
DB size). When `METRICS_TOKEN` is set (systemd drop-in `metrics.conf` →
`~/.config/riverworlds/metrics.env`), scrapes need `Authorization: Bearer <token>`.

- **Prometheus** on the nobotspls monitoring host scrapes it: `prometheus/riverworlds-scrape.yml`.
- **Grafana**: `grafana/gen.py` writes `grafana/riverworlds-dashboard.json` (folder *games*,
  https://grafana.nobotspls.com/d/riverworlds-main/riverworlds).

Campaign links: add `?ref=itch`, `?ref=reddit-<sub>`, `?ref=hn`, ... (pattern in `server/metrics.js`);
anything else in `ref` is a player's invite link and is counted as `invite`.
