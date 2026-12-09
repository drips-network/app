import type { WaveProgramRepoWithDetailsDto } from '$lib/utils/wave/types/waveProgram';
import type { LookupRow } from './look-up-applications';
import { runDecisions, type RowResult } from './run-decisions';
import { skipReason } from './skip-reason';

// Only the fields these tests read; the rest of the DTO doesn't matter here.
function application(
  name: string,
  status: WaveProgramRepoWithDetailsDto['status'],
): WaveProgramRepoWithDetailsDto {
  return {
    status,
    rejectionReason: null,
    repo: { id: `id-${name}`, gitHubRepoFullName: name },
  } as WaveProgramRepoWithDetailsDto;
}

function row(name: string, status: WaveProgramRepoWithDetailsDto['status']): LookupRow {
  return { fullName: name, application: application(name, status) };
}

describe('runDecisions', () => {
  it('stores the new status, so an approved row is no longer eligible for reject', async () => {
    const rows = [row('org/a', 'pending'), row('org/b', 'pending')];

    await runDecisions(
      rows,
      'approve',
      async (app) => ({ ...app, status: 'approved' }),
      () => 'error',
      () => {},
    );

    expect(rows.map((r) => r.application?.status)).toEqual(['approved', 'approved']);
    expect(rows.map((r) => skipReason(r.application, 'reject'))).toEqual([
      'Already approved (not allowed here)',
      'Already approved (not allowed here)',
    ]);
  });

  it('keeps a failed row unchanged and goes on with the rest', async () => {
    const rows = [row('org/fails', 'pending'), row('org/ok', 'pending')];
    const results: Record<string, RowResult> = {};

    await runDecisions(
      rows,
      'reject',
      async (app) => {
        if (app.repo.gitHubRepoFullName === 'org/fails') throw new Error('boom');
        return { ...app, status: 'rejected' };
      },
      (e) => `failed: ${(e as Error).message}`,
      (name, result) => (results[name] = result),
    );

    expect(rows.map((r) => r.application?.status)).toEqual(['pending', 'rejected']);
    expect(results).toEqual({
      'org/fails': { state: 'failed', message: 'failed: boom' },
      'org/ok': { state: 'done', message: 'Rejected' },
    });
  });

  it('reports running before each call and sends one request at a time', async () => {
    const events: string[] = [];

    await runDecisions(
      [row('org/a', 'pending'), row('org/b', 'pending')],
      'approve',
      async (app) => {
        events.push(`call ${app.repo.gitHubRepoFullName}`);
        return { ...app, status: 'approved' };
      },
      () => 'error',
      (name, result) => events.push(`${result.state} ${name}`),
    );

    expect(events).toEqual([
      'running org/a',
      'call org/a',
      'done org/a',
      'running org/b',
      'call org/b',
      'done org/b',
    ]);
  });
});
