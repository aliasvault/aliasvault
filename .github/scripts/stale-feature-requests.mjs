// Marks inactive feature requests with little interest as stale, and closes them when nobody responds.
// Run by .github/workflows/stale-feature-requests.yml. Without DRY_RUN=false it only logs what it would do.
import { pathToFileURL } from 'node:url';

export const MARKER = '<!-- stale-feature-request -->';
const DAY = 24 * 60 * 60 * 1000;

export const DEFAULTS = {
  titlePrefix: '[feature request]',
  staleLabel: 'stale',
  exemptLabels: ['backlog', 'keep open'],
  minThumbsUp: 3,
  daysBeforeStale: 90,
  daysBeforeClose: 14,
  maxActions: 10,
};

const TEAM = ['OWNER', 'MEMBER', 'COLLABORATOR'];
const labelNames = (issue) => issue.labels.map((l) => (typeof l === 'string' ? l : l.name).toLowerCase());

/** True when the issue is an open feature request that nobody from the team has planned or filed. */
export function isCandidate(issue, o = DEFAULTS) {
  return !issue.pull_request
    && issue.title.trim().toLowerCase().startsWith(o.titlePrefix)
    && !issue.milestone
    && issue.assignees.length === 0
    && !TEAM.includes(issue.author_association)
    && !labelNames(issue).some((l) => o.exemptLabels.includes(l))
    && issue.reactions['+1'] < o.minThumbsUp;
}

/** Returns 'mark', 'unmark', 'close' or null. Comments are only needed for issues that carry the stale label. */
export function decide(issue, comments, now, o = DEFAULTS) {
  const candidate = isCandidate(issue, o);
  if (!labelNames(issue).includes(o.staleLabel)) {
    return candidate && now - Date.parse(issue.updated_at) >= o.daysBeforeStale * DAY ? 'mark' : null;
  }

  const notice = comments.filter((c) => c.user?.type === 'Bot' && c.body?.includes(MARKER)).at(-1);
  // Label was added by hand: leave the issue to the maintainers.
  if (!notice) return null;

  const since = Date.parse(notice.created_at);
  const answered = comments.some((c) => c.user?.type !== 'Bot' && Date.parse(c.created_at) > since);
  if (!candidate || answered) return 'unmark';
  return now - since >= o.daysBeforeClose * DAY ? 'close' : null;
}

export const staleMessage = (o = DEFAULTS) => `${MARKER}
Thanks for this suggestion. It has had no activity for ${o.daysBeforeStale} days and has fewer than ${o.minThumbsUp} 👍 reactions, so it is now marked as stale.

Still want this? Add a comment with your use case, and it stays open. Without a response it will be closed in ${o.daysBeforeClose} days.`;

export const closeMessage = () => `Closing this feature request because there was no response. This keeps the list focused on what people are asking for now, and is not a judgement on the idea itself. If you still need it, leave a comment here and a maintainer can reopen it.`;

export async function run({ api, repo, now = Date.now(), dryRun = true, options = DEFAULTS, log = console.log }) {
  const all = async (path) => {
    const items = [];
    for (let page = 1; ; page++) {
      const batch = await api('GET', `${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
      items.push(...batch);
      if (batch.length < 100) return items;
    }
  };

  const issues = await all(`/repos/${repo}/issues?state=open&sort=created&direction=asc`);
  const done = [];
  for (const issue of issues) {
    if (done.length >= options.maxActions) {
      log(`Reached the limit of ${options.maxActions} issues per run.`);
      break;
    }
    if (issue.pull_request) continue;
    const path = `/repos/${repo}/issues/${issue.number}`;
    const isStale = labelNames(issue).includes(options.staleLabel);
    const action = decide(issue, isStale ? await all(`${path}/comments`) : [], now, options);
    if (!action) continue;

    done.push({ number: issue.number, action });
    log(`${dryRun ? '[dry run] ' : ''}${action} #${issue.number}`);
    if (dryRun) continue;

    if (action === 'mark') {
      await api('POST', `${path}/comments`, { body: staleMessage(options) });
      await api('POST', `${path}/labels`, { labels: [options.staleLabel] });
    } else if (action === 'unmark') {
      await api('DELETE', `${path}/labels/${encodeURIComponent(options.staleLabel)}`);
    } else {
      await api('POST', `${path}/comments`, { body: closeMessage() });
      // Without the label, an issue that a maintainer reopens gets the full inactivity period again.
      await api('DELETE', `${path}/labels/${encodeURIComponent(options.staleLabel)}`);
      await api('PATCH', path, { state: 'closed', state_reason: 'not_planned' });
    }
  }
  log(`${done.length} issue(s) handled.`);
  return done;
}

async function githubApi(method, path, body) {
  const response = await fetch(`${process.env.GITHUB_API_URL ?? 'https://api.github.com'}${path}`, {
    method,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      'X-GitHub-Api-Version': '2022-11-28',
    },
    body: body && JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
  return response.status === 204 ? null : response.json();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await run({ api: githubApi, repo: process.env.GITHUB_REPOSITORY, dryRun: process.env.DRY_RUN !== 'false' });
}
