import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../server/index.js';
import { campaign } from '../server/metrics.js';

test('campaign labels stay bounded: known campaigns by name, player invites grouped', () => {
  assert.equal(campaign('itch'), 'itch');
  assert.equal(campaign('reddit-webgames'), 'reddit-webgames');
  assert.equal(campaign('Reddit-PlayMyGame'), 'reddit-playmygame');
  assert.equal(campaign('Juniper'), 'invite');
  assert.equal(campaign(''), 'none');
  assert.equal(campaign(undefined), 'none');
});

test('/metrics reports visits by campaign and guest starts, and honours METRICS_TOKEN', async () => {
  const app = createServer({ dbFile: ':memory:' });
  await new Promise((r) => app.server.listen(0, r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  try {
    await (await fetch(`${base}/?ref=reddit-webgames`, { headers: { Referer: 'https://www.reddit.com/r/WebGames/' } })).text();
    await (await fetch(`${base}/?ref=SomePlayer`)).text();
    const g = await fetch(`${base}/api/guest`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Metro', ref: 'reddit-webgames' }) });
    assert.equal(g.status, 200);
    const text = await (await fetch(`${base}/metrics`)).text();
    assert.match(text, /riverworlds_page_visits_total\{source="reddit",campaign="reddit-webgames"\} 1/);
    assert.match(text, /riverworlds_page_visits_total\{source="direct",campaign="invite"\} 1/);
    assert.match(text, /riverworlds_auth_total\{kind="guest",campaign="reddit-webgames"\} 1/);
    assert.match(text, /riverworlds_players_online\{kind="guest"\} 0/);
    assert.doesNotMatch(text, /SomePlayer/);
    process.env.METRICS_TOKEN = 'sekrit';
    assert.equal((await fetch(`${base}/metrics`)).status, 401);
    assert.equal((await fetch(`${base}/metrics`, { headers: { Authorization: 'Bearer sekrit' } })).status, 200);
  } finally {
    delete process.env.METRICS_TOKEN;
    app.stop?.(); app.server.close();
  }
});
