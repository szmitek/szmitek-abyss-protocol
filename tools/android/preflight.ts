import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

type Source = {
  head: string;
  main: string;
  tags: string[];
  expo: { version: string; android: { package: string; versionCode: number; allowBackup: boolean } };
};

export function checkSource(env: Readonly<Record<string, string | undefined>>, source: Source) {
  if (env.GITHUB_EVENT_NAME !== 'workflow_dispatch' || env.GITHUB_RUN_ATTEMPT !== '1'
      || env.GITHUB_REPOSITORY !== 'szmitek/szmitek-abyss-protocol' || env.GITHUB_REF !== 'refs/heads/main'
      || env.CONFIRMATION !== 'REVIEW APK24') throw Error('Explicit review on main required');
  if (!/^[0-9a-f]{40}$/.test(source.head) || env.REVIEWED_SHA !== source.head
      || env.GITHUB_SHA !== source.head || source.main !== source.head) throw Error('Stale or invalid revision');
  const { version, android } = source.expo;
  if (version !== '0.1.1' || android.package !== 'app.abyssprotocol.training' || android.versionCode !== 24 || android.allowBackup !== false) {
    throw Error('Unexpected Android candidate');
  }
  if (source.tags.includes('v' + version)) throw Error('Tag already exists');
}

if (import.meta.main) {
  const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();
  checkSource(process.env, {
    head: git('rev-parse', 'HEAD'),
    main: git('rev-parse', 'refs/remotes/origin/main'),
    tags: git('tag', '--list').split('\n'),
    expo: JSON.parse(readFileSync('app.json', 'utf8')).expo,
  });
  console.log('Source checks passed. Certificate, file digest, clean install test and separate release approval still required.');
}
