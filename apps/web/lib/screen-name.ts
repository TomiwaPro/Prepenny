// The screen a person is on and this copy of PrePenny's version, as support
// reads them (steps 4i and 4j). In a file of their own, so the error codes
// the sync code notes don't bring the whole support form and the code that
// reads pictures with them (step 4p, D720). lib/support.ts gives them too.

import { appVersion } from './version.ts';

/** This copy of PrePenny's version, as support sees it: the build it came from. */
export function thisVersion(): string {
  const build = appVersion().build;
  return /^[A-Za-z0-9._-]{1,40}$/.test(build) ? build : 'unknown';
}

/**
 * The screen a person is on, as a name support reads, from its address only:
 * "home", "coming-up", "help-sign-in-problems". Never what's after a "#",
 * where a debt's id is (D337), and never anything typed.
 */
export function screenName(path: string): string {
  const parts = path
    .split(/[?#]/)[0]
    ?.split('/')
    .filter((part) => part !== '' && part !== 'app')
    .map((part) => part.toLowerCase().replace(/[^a-z0-9-]/g, ''))
    .filter((part) => part !== '');
  const name = (parts ?? []).join('-').slice(0, 60).replace(/-+$/, '');
  return name === '' ? 'home' : name;
}
