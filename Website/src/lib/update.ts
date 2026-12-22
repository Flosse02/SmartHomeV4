// lib/update.ts — "Check for updates" against the GitHub repo this checkout came from,
// and installing one (git pull, npm install, build, restart). Server only.
//
// GitHub's public API needs no login for a public repo (60 requests an hour, so answers
// are cached for 10 minutes). Restarting needs something that starts the server again:
// runDev.sh/runProd.sh and the systemd service from install.sh do (they set
// SMARTHOME_SUPERVISED=1 and restart on exit code 75). Without one, the dashboard says
// to restart by hand.
import { execFile } from 'child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'fs';
import { homedir } from 'os';
import path from 'path';
import { promisify } from 'util';

const run = promisify(execFile);
const WEBSITE_DIR = process.cwd();
export const RESTART_CODE = 75;
/** Where the phone app's releases live when this copy can't say (not a git checkout). */
const DEFAULT_REPO = 'Flosse02/SmartHomeV4';

export interface UpdateStatus {
  /** False when this isn't a git checkout (e.g. a downloaded zip). */
  git: boolean;
  repo: string | null;
  branch: string | null;
  current: { sha: string; version: string; date: string | null } | null;
  latest: { sha: string; message: string; date: string } | null;
  /** Commits on GitHub this copy doesn't have yet (newest first, max 20). */
  behind: number;
  changes: { sha: string; message: string }[];
  /** Tracked files edited here: an update would refuse to overwrite them. */
  localChanges: number;
  /** Phone app: newest release with an .apk attached. */
  app: { version: string; url: string; page: string } | null;
  canRestart: boolean;
  checkedAt: string;
  error?: string;
}

/**
 * Your data, not code: settings.json and data/. Older versions tracked some of these
 * files in git; edits to them never block an update, and an update never loses them
 * (they're backed up before the pull and put back after, see startUpdate).
 */
const isData = (repoPath: string) => /^Website\/(settings\.json|data\/)/.test(repoPath);

async function git(...args: string[]) {
  const { stdout } = await run('git', args, { cwd: WEBSITE_DIR, timeout: 60_000 });
  return stdout.trim();
}

function repoSlug(remote: string): string | null {
  const m = remote.match(/github\.com[:/]+([^/]+)\/([^/]+?)(?:\.git)?\/?$/i);
  return m ? `${m[1]}/${m[2]}` : null;
}

async function gh<T>(p: string): Promise<T> {
  const res = await fetch(`https://api.github.com/${p}`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'smarthome-dashboard' },
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 403 || res.status === 429) throw new Error('GitHub rate limit reached, try again in a while');
  if (!res.ok) throw Object.assign(new Error(`GitHub answered ${res.status}`), { status: res.status });
  return res.json() as Promise<T>;
}

const cache = globalThis as unknown as { __updateStatus?: { at: number; status: UpdateStatus } };

export async function checkForUpdate(force = false): Promise<UpdateStatus> {
  if (!force && cache.__updateStatus && Date.now() - cache.__updateStatus.at < 10 * 60_000) return cache.__updateStatus.status;
  const version = (() => { try { return JSON.parse(readFileSync(path.join(WEBSITE_DIR, 'package.json'), 'utf8')).version; } catch { return '?'; } })();
  const status: UpdateStatus = {
    git: false, repo: null, branch: null, current: null, latest: null, behind: 0, changes: [], localChanges: 0, app: null,
    canRestart: process.env.SMARTHOME_SUPERVISED === '1', checkedAt: new Date().toISOString(),
  };
  try {
    if (!(await git('rev-parse', '--is-inside-work-tree').catch(() => ''))) {
      throw new Error('This copy wasn’t installed with git (install.sh does that), so it can’t check for updates. The phone app check below still works.');
    }
    const [sha, branch, remote, date, dirty] = await Promise.all([
      git('rev-parse', 'HEAD'),
      git('rev-parse', '--abbrev-ref', 'HEAD'),
      git('remote', 'get-url', 'origin'),
      git('log', '-1', '--format=%cI'),
      git('status', '--porcelain', '--untracked-files=no'),
    ]);
    status.git = true;
    status.branch = branch;
    status.repo = repoSlug(remote);
    status.current = { sha, version, date };
    status.localChanges = dirty ? dirty.split('\n').filter(l => !isData(l.slice(3).replace(/^"|"$/g, ''))).length : 0;
    if (!status.repo) throw new Error('This copy didn’t come from GitHub');

    const latest = await gh<{ sha: string; commit: { message: string; committer: { date: string } } }>(`repos/${status.repo}/commits/${branch}`);
    status.latest = { sha: latest.sha, message: latest.commit.message.split('\n')[0], date: latest.commit.committer.date };
    if (latest.sha !== sha) {
      // Compare from this commit; if it was never pushed, from the last one that was.
      const upstream = await git('rev-parse', '@{u}').catch(() => sha);
      const cmp = await gh<{ status: string; ahead_by: number; commits: { sha: string; commit: { message: string } }[] }>(`repos/${status.repo}/compare/${sha}...${latest.sha}`)
        .catch(() => gh<{ status: string; ahead_by: number; commits: { sha: string; commit: { message: string } }[] }>(`repos/${status.repo}/compare/${upstream}...${latest.sha}`));
      status.behind = cmp.ahead_by;
      status.changes = cmp.commits.slice(-20).reverse().map(c => ({ sha: c.sha.slice(0, 7), message: c.commit.message.split('\n')[0] }));
    }
  } catch (e) {
    status.error = e instanceof Error ? e.message : 'Check failed';
  }
  try {
    {
      const releases = await gh<{ tag_name: string; html_url: string; assets: { name: string; browser_download_url: string }[] }[]>(`repos/${status.repo ?? DEFAULT_REPO}/releases?per_page=10`);
      const rel = releases.find(r => r.assets.some(a => a.name.endsWith('.apk')));
      if (rel) {
        status.app = {
          version: rel.tag_name.replace(/^app-v|^v/, ''),
          url: rel.assets.find(a => a.name.endsWith('.apk'))!.browser_download_url,
          page: rel.html_url,
        };
      }
    }
  } catch {
    // the dashboard part still stands
  }
  cache.__updateStatus = { at: Date.now(), status };
  return status;
}

// ── Installing ──────────────────────────────────────────────────────────────
export interface UpdateJob {
  running: boolean;
  log: string[];
  done: boolean;
  error: string | null;
  restarting: boolean;
}

const job = globalThis as unknown as { __updateJob?: UpdateJob };
export const currentJob = (): UpdateJob | null => job.__updateJob ?? null;

async function step(j: UpdateJob, label: string, cmd: string, args: string[], cwd = WEBSITE_DIR) {
  j.log.push(`$ ${label}`);
  const { stdout, stderr } = await run(cmd, args, { cwd, timeout: 15 * 60_000, maxBuffer: 20 * 1024 * 1024 });
  const tail = `${stdout}${stderr}`.trim().split('\n').slice(-8).join('\n');
  if (tail) j.log.push(tail);
}

function restore(saved: { file: string; copy: string }[], root: string) {
  for (const { file, copy } of saved) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    copyFileSync(copy, path.join(root, file));
  }
}

/** Start installing in the background; poll currentJob(). Refuses if there's nothing to do or it isn't safe. */
export function startUpdate(status: UpdateStatus): string | null {
  if (job.__updateJob?.running) return 'An update is already running';
  if (!status.git) return 'This copy isn’t a git checkout, so it can’t update itself';
  if (!status.behind) return 'Already up to date';
  if (status.localChanges) return `${status.localChanges} file${status.localChanges === 1 ? ' has' : 's have'} been edited on this machine. Commit or undo them first`;

  const j: UpdateJob = { running: true, log: [], done: false, error: null, restarting: false };
  job.__updateJob = j;
  (async () => {
    let saved: { file: string; copy: string }[] = [];
    let root = '';
    try {
      // Data files git still tracks here: copy them out, reset them so the pull can't
      // trip over them (or delete them, if the new version stops tracking them), put them back after.
      root = await git('rev-parse', '--show-toplevel');
      const tracked = (await git('-C', root, 'ls-files', '--full-name', '--', 'Website/settings.json', 'Website/data')).split('\n').filter(Boolean).filter(isData);
      if (tracked.length) {
        const dir = path.join(homedir(), '.smarthome-backups', new Date().toISOString().replace(/[:.]/g, '-'));
        saved = tracked.filter(f => existsSync(path.join(root, f))).map(f => {
          const copy = path.join(dir, f);
          mkdirSync(path.dirname(copy), { recursive: true });
          copyFileSync(path.join(root, f), copy);
          return { file: f, copy };
        });
        j.log.push(`Backed up ${saved.length} data file${saved.length === 1 ? '' : 's'} to ${dir}`);
        await git('-C', root, 'checkout', '--', ...tracked);
      }
      const before = await git('rev-parse', 'HEAD:Website/package-lock.json').catch(() => '');
      await step(j, 'git pull --ff-only', 'git', ['pull', '--ff-only']);
      restore(saved, root);
      saved = [];
      const after = await git('rev-parse', 'HEAD:Website/package-lock.json').catch(() => '');
      if (before !== after) await step(j, 'npm install', 'npm', ['install', '--no-audit', '--no-fund']);
      if (process.env.NODE_ENV === 'production') await step(j, 'npm run build', 'npm', ['run', 'build']);
      j.done = true;
      cache.__updateStatus = undefined;
      if (process.env.SMARTHOME_SUPERVISED === '1') {
        j.restarting = true;
        j.log.push('Restarting…');
        setTimeout(() => process.exit(RESTART_CODE), 1500);
      } else {
        j.log.push('Done. Restart the dashboard to finish (stop it and run runProd.sh again).');
      }
    } catch (e) {
      const err = e as { stderr?: string; message?: string };
      j.error = (err.stderr || err.message || 'Update failed').trim().split('\n').slice(-6).join('\n');
      if (saved.length) restore(saved, root); // the pull failed: put the data back as it was
    } finally {
      j.running = false;
    }
  })();
  return null;
}
