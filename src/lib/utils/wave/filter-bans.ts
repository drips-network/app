import type { BannedUser } from './bans';

/**
 * Splits a search query into lowercase terms. A leading `@` or `#` is dropped,
 * so `@octocat` and `#12345` find the same rows as `octocat` and `12345`.
 */
export function parseBanSearchTerms(query: string): string[] {
  return query
    .toLowerCase()
    .split(/\s+/)
    .map((term) => term.replace(/^[@#]/, ''))
    .filter((term) => term.length > 0);
}

/**
 * Filters bans and restrictions by a free-text query.
 *
 * Every term must appear in at least one of: the GitHub username, the GitHub
 * user ID, the reason, or the username of the admin who created the entry.
 * Matching ignores case. An empty query returns the list unchanged.
 */
export function filterBans<T extends BannedUser>(bans: T[], query: string): T[] {
  const terms = parseBanSearchTerms(query);
  if (terms.length === 0) return bans;

  return bans.filter((ban) => {
    const haystack = [
      ban.gitHubUsername,
      String(ban.gitHubUserId),
      ban.reason,
      ban.bannedBy?.gitHubUsername,
    ]
      .filter((value): value is string => Boolean(value))
      .map((value) => value.toLowerCase());

    return terms.every((term) => haystack.some((value) => value.includes(term)));
  });
}

/**
 * Returns the active bans and restrictions for one GitHub account.
 *
 * Matches on the numeric GitHub user ID, never on the username: usernames can
 * change, and entries for accounts that never signed up to Wave have none.
 * `bans` must be the full, unfiltered list of active entries.
 */
export function findActiveRestrictions<T extends BannedUser>(bans: T[], gitHubUserId: number): T[] {
  return bans.filter((ban) => ban.gitHubUserId === gitHubUserId);
}
