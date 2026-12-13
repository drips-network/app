import type { BannedUser } from './bans';
import { filterBans, findActiveRestrictions, parseBanSearchTerms } from './filter-bans';

function ban(overrides: Partial<BannedUser>): BannedUser {
  return {
    id: '00000000-0000-4000-8000-000000000000',
    gitHubUserId: 1,
    gitHubUsername: null,
    type: 'restriction',
    category: 'offense',
    reason: null,
    bannedAt: new Date('2026-01-01T00:00:00Z'),
    bannedBy: null,
    ...overrides,
  };
}

const alice = ban({
  gitHubUserId: 12345,
  gitHubUsername: 'Alice-Dev',
  reason: 'Opened pull requests with malware',
  bannedBy: { id: '00000000-0000-4000-8000-000000000001', gitHubUsername: 'admin-one' },
});
const bob = ban({
  gitHubUserId: 67890,
  gitHubUsername: 'bob',
  type: 'ban',
  reason: 'Points farming',
  bannedBy: { id: '00000000-0000-4000-8000-000000000002', gitHubUsername: 'admin-two' },
});
const unknown = ban({ gitHubUserId: 55512 });

const all = [alice, bob, unknown];

describe('parseBanSearchTerms', () => {
  it('splits on whitespace and lowercases', () => {
    expect(parseBanSearchTerms('  Alice   MALWARE ')).toEqual(['alice', 'malware']);
  });

  it('drops a leading @ or #', () => {
    expect(parseBanSearchTerms('@bob #12345')).toEqual(['bob', '12345']);
  });

  it('returns no terms for an empty or blank query', () => {
    expect(parseBanSearchTerms('')).toEqual([]);
    expect(parseBanSearchTerms('   ')).toEqual([]);
    expect(parseBanSearchTerms('@')).toEqual([]);
  });
});

describe('filterBans', () => {
  it('returns the same list for an empty query', () => {
    expect(filterBans(all, '')).toBe(all);
    expect(filterBans(all, '   ')).toBe(all);
  });

  it('matches the username without regard to case', () => {
    expect(filterBans(all, 'alice')).toEqual([alice]);
    expect(filterBans(all, 'ALICE-DEV')).toEqual([alice]);
  });

  it('matches part of the GitHub user ID', () => {
    expect(filterBans(all, '67890')).toEqual([bob]);
    expect(filterBans(all, '#555')).toEqual([unknown]);
  });

  it('matches the reason', () => {
    expect(filterBans(all, 'farming')).toEqual([bob]);
  });

  it('matches the admin who created the entry', () => {
    expect(filterBans(all, 'admin-one')).toEqual([alice]);
    expect(filterBans(all, 'admin')).toEqual([alice, bob]);
  });

  it('requires every term to match, in any field', () => {
    expect(filterBans(all, 'malware admin-one')).toEqual([alice]);
    expect(filterBans(all, 'malware admin-two')).toEqual([]);
  });

  it('handles entries with no username, reason or admin', () => {
    expect(filterBans(all, '55512')).toEqual([unknown]);
    expect(filterBans([unknown], 'alice')).toEqual([]);
  });

  it('keeps the original order', () => {
    expect(filterBans([bob, alice], 'admin')).toEqual([bob, alice]);
  });
});

describe('findActiveRestrictions', () => {
  it('finds the entry by GitHub user ID', () => {
    expect(findActiveRestrictions(all, 67890)).toEqual([bob]);
  });

  it('finds entries that have no username', () => {
    expect(findActiveRestrictions(all, 55512)).toEqual([unknown]);
  });

  it('returns an empty list when the account has no active entry', () => {
    expect(findActiveRestrictions(all, 99999)).toEqual([]);
  });

  it('does not match on part of an ID', () => {
    expect(findActiveRestrictions(all, 6789)).toEqual([]);
  });
});
