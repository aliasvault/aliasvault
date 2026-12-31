import test from 'node:test';
import assert from 'node:assert/strict';
import { MARKER, decide, run } from './stale-feature-requests.mjs';

const now = Date.parse('2027-01-01T00:00:00Z');
const ago = (days) => new Date(now - days * 86400000).toISOString();
const issue = (x = {}) => ({
  number: 1, title: '[Feature Request] Example', labels: [], assignees: [], milestone: null,
  author_association: 'NONE', reactions: { '+1': 0 }, updated_at: ago(200), ...x,
});
const notice = (days) => ({ user: { type: 'Bot' }, body: MARKER, created_at: ago(days) });
const reply = (days) => ({ user: { type: 'User' }, body: 'Still needed', created_at: ago(days) });
const stale = (x = {}) => issue({ labels: [{ name: 'stale' }], ...x });

test('marks an inactive request with little interest', () => assert.equal(decide(issue(), [], now), 'mark'));

for (const [name, x] of Object.entries({
  'recent activity': { updated_at: ago(89) },
  'enough 👍': { reactions: { '+1': 3 } },
  'backlog label': { labels: [{ name: 'backlog' }] },
  milestone: { milestone: { title: '1.0' } },
  assignee: { assignees: [{ login: 'a' }] },
  'team author': { author_association: 'MEMBER' },
  'bug report': { title: '[Bug] Example' },
  'pull request': { pull_request: {} },
})) test(`leaves alone: ${name}`, () => assert.equal(decide(issue(x), [], now), null));

test('waits before closing', () => assert.equal(decide(stale(), [notice(13)], now), null));
test('closes without a response', () => assert.equal(decide(stale(), [reply(300), notice(14)], now), 'close'));
test('unmarks after a response', () => assert.equal(decide(stale(), [notice(40), reply(5)], now), 'unmark'));
test('unmarks after enough 👍', () => assert.equal(decide(stale({ reactions: { '+1': 3 } }), [notice(40)], now), 'unmark'));
test('ignores a stale label added by hand', () => assert.equal(decide(stale(), [reply(90)], now), null));

const fakeApi = (issues, comments, writes) => async (method, path, body) => {
  if (method !== 'GET') return void writes.push([method, path, body]);
  const page = Number(new URL(path, 'http://x').searchParams.get('page'));
  return (path.includes('/comments') ? comments : issues).slice((page - 1) * 100, page * 100);
};

test('dry run writes nothing', async () => {
  const writes = [];
  const done = await run({ api: fakeApi([issue()], [], writes), repo: 'o/r', now, log() {} });
  assert.deepEqual(done, [{ number: 1, action: 'mark' }]);
  assert.equal(writes.length, 0);
});

test('reads every page and stops at the limit', async () => {
  const issues = Array.from({ length: 150 }, (_, i) => issue({ number: i + 1, updated_at: ago(i < 100 ? 1 : 200) }));
  const writes = [];
  const done = await run({ api: fakeApi(issues, [], writes), repo: 'o/r', now, dryRun: false, log() {} });
  assert.equal(done.length, 10);
  assert.equal(done[0].number, 101);
  assert.equal(writes.length, 20);
});

test('closes as not planned and removes the label', async () => {
  const writes = [];
  await run({ api: fakeApi([stale()], [notice(31)], writes), repo: 'o/r', now, dryRun: false, log() {} });
  assert.deepEqual(writes.at(-2).slice(0, 2), ['DELETE', '/repos/o/r/issues/1/labels/stale']);
  assert.deepEqual(writes.at(-1), ['PATCH', '/repos/o/r/issues/1', { state: 'closed', state_reason: 'not_planned' }]);
});
