# Generates riverworlds-dashboard.json (Grafana folder "games"). Re-run after editing, then POST it.
import json
DS = {"type": "prometheus", "uid": "PROM"}
panels, pid = [], [0]
def P(kind, title, x, y, w, h, targets, unit=None, **extra):
    pid[0] += 1
    p = {"id": pid[0], "type": kind, "title": title, "datasource": DS, "gridPos": {"x": x, "y": y, "w": w, "h": h},
         "targets": [{"datasource": DS, "refId": chr(65 + i), "expr": e, "legendFormat": l, **({"instant": True} if kind in ("bargauge", "stat") and "range" not in extra else {})} for i, (e, l) in enumerate(targets)],
         "fieldConfig": {"defaults": {**({"unit": unit} if unit else {}), **extra.pop("defaults", {})}, "overrides": []},
         "options": extra.pop("options", {})}
    p.update({k: v for k, v in extra.items() if k != "range"})
    panels.append(p)
R = 'riverworlds_'
stat = lambda t, x, e, unit=None, dec=None, desc=None: P("stat", t, x, 0, 4, 4, [(e, "")], unit,
    options={"reduceOptions": {"calcs": ["lastNotNull"]}, "colorMode": "value", "graphMode": "none", "textMode": "value"},
    defaults={"decimals": dec, "color": {"mode": "fixed", "fixedColor": "#7ab8ff"}} if dec is not None else {"color": {"mode": "fixed", "fixedColor": "#7ab8ff"}},
    **({"description": desc} if desc else {}))
stat("Players online", 0, f"sum({R}players_online)")
stat("Accounts", 4, f"max({R}accounts_total)", desc="Registered (non-guest) accounts")
stat("Visits (range)", 8, f"sum(increase({R}page_visits_total[$__range]))", dec=0)
stat("New players (range)", 12, f'sum(increase({R}auth_total{{kind=~"guest|register"}}[$__range]))', dec=0, desc="Guest starts + sign-ups")
stat("Avg session (range)", 16, f"sum(increase({R}session_seconds_total[$__range])) / clamp_min(sum(increase({R}sessions_total[$__range])), 1)", "s", 0)
stat("Uptime", 20, f"time() - max({R}process_start_time_seconds)", "s", 0)
ts = lambda t, x, y, targets, unit=None, stack=False, bars=False, desc=None: P("timeseries", t, x, y, 12, 8, targets, unit,
    defaults={"custom": {"fillOpacity": 70 if bars else 15, "drawStyle": "bars" if bars else "line", "lineWidth": 2, "stacking": {"mode": "normal" if stack else "none"}, "showPoints": "never"}, "min": 0},
    options={"legend": {"displayMode": "list", "placement": "bottom"}, "tooltip": {"mode": "multi"}}, **({"description": desc} if desc else {}))
ts("Players online", 0, 4, [(f"sum by (kind) ({R}players_online)", "{{kind}}")], stack=True)
ts("Visits per hour by source", 12, 4, [(f"sum by (source) (increase({R}page_visits_total[1h]))", "{{source}}")], bars=True, stack=True,
   desc="Referrer of the page load (itch, reddit, hackernews, google, direct, ...)")
bar = lambda t, x, y, e, desc: P("bargauge", t, x, y, 8, 8, [(e, "{{campaign}}")], None,
    options={"orientation": "horizontal", "displayMode": "basic", "reduceOptions": {"calcs": ["lastNotNull"]}, "showUnfilled": True},
    defaults={"decimals": 0, "min": 0, "color": {"mode": "continuous-BlYlRd"}}, description=desc)
bar("Visits by campaign (range)", 0, 12, f"sort_desc(sum by (campaign) (increase({R}page_visits_total[$__range])) > 0)",
    "?ref= on the link: itch, reddit-webgames, hn ... · invite = a player's invite link · none = no ref")
bar("Guest starts by campaign (range)", 8, 12, f'sort_desc(sum by (campaign) (increase({R}auth_total{{kind="guest"}}[$__range])) > 0)', "Players who pressed Start exploring, by campaign")
bar("Sign-ups by campaign (range)", 16, 12, f'sort_desc(sum by (campaign) (increase({R}auth_total{{kind="register"}}[$__range])) > 0)', "New accounts, by campaign")
ts("Gameplay per hour", 0, 20, [
    (f"sum(increase({R}creep_kills_total[1h]))", "creatures defeated"), (f"sum(increase({R}boss_kills_total[1h]))", "world bosses"),
    (f"sum(increase({R}pvp_kills_total[1h]))", "arena victories"), (f'sum(increase({R}knockouts_total{{by="pve"}}[1h]))', "knockouts"),
    (f"sum(increase({R}level_ups_total[1h]))", "level-ups"), (f"sum(increase({R}chat_messages_total[1h]))", "chat messages")])
ts("Online players by level", 12, 20, [(f"sum by (band) ({R}players_online_by_level)", "lvl {{band}}")], stack=True)
ts("Server load (ms)", 0, 28, [(f"max({R}tick_duration_ms)", "tick"), (f"max({R}tick_duration_max_ms)", "slowest tick"), (f"max({R}event_loop_lag_ms)", "event-loop lag")], "ms",
   desc="A tick is 33 ms at 30 Hz; sustained values near that mean the server is falling behind")
ts("Memory & database", 12, 28, [(f"max({R}process_resident_memory_bytes)", "RSS"), (f"max({R}process_heap_used_bytes)", "heap"), (f"max({R}db_bytes)", "world.db")], "bytes")
ts("Connections per minute", 0, 36, [(f"sum(rate({R}ws_connections_total[5m]))*60", "websocket connects"), (f"sum by (kind) (rate({R}joins_total[5m]))*60", "joins ({{kind}})")])
P("stat", "Scrape up", 12, 36, 4, 8, [('up{job="riverworlds"}', "")], None,
  options={"reduceOptions": {"calcs": ["lastNotNull"]}, "colorMode": "background", "graphMode": "none"},
  defaults={"mappings": [{"type": "value", "options": {"0": {"text": "DOWN", "color": "red"}, "1": {"text": "UP", "color": "green"}}}], "thresholds": {"mode": "absolute", "steps": [{"color": "red", "value": None}, {"color": "green", "value": 1}]}})
P("stat", "World bosses defeated (range)", 16, 36, 8, 8, [(f"sum by (boss) (increase({R}boss_kills_total[$__range])) > 0", "{{boss}}")], None,
  options={"reduceOptions": {"calcs": ["lastNotNull"]}, "colorMode": "value", "graphMode": "none", "textMode": "value_and_name"}, defaults={"decimals": 0})
dash = {"uid": "riverworlds-main", "title": "Riverworlds", "tags": ["games", "riverworlds"], "timezone": "browser", "schemaVersion": 39,
        "refresh": "30s", "time": {"from": "now-24h", "to": "now"}, "graphTooltip": 1, "panels": panels,
        "links": [{"title": "Play", "url": "https://riverworlds.thecout.com", "type": "link", "targetBlank": True},
                  {"title": "itch.io", "url": "https://anon767.itch.io/riverworlds", "type": "link", "targetBlank": True}]}
json.dump(dash, open("riverworlds-dashboard.json", "w"), indent=1)
print(len(panels), "panels")
