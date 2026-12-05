import type { WaveProgramRepoWithDetailsDto } from '$lib/utils/wave/types/waveProgram';
import { lookUpApplications } from './look-up-applications';

// Only the fields the lookup reads; the rest of the DTO doesn't matter here.
function application(gitHubRepoFullName: string): WaveProgramRepoWithDetailsDto {
  return { repo: { gitHubRepoFullName } } as WaveProgramRepoWithDetailsDto;
}

function names(count: number): string[] {
  return Array.from({ length: count }, (_, i) => `org/repo-${i + 1}`);
}

describe('lookUpApplications', () => {
  it('sends at most chunkSize names per request, covering every name once', async () => {
    const calls: string[][] = [];
    const input = names(45);

    await lookUpApplications(input, 20, async (chunk) => {
      calls.push(chunk);
      return { data: [] };
    });

    expect(calls.map((c) => c.length)).toEqual([20, 20, 5]);
    expect(calls.flat()).toEqual(input);
  });

  it('runs one request at a time', async () => {
    let inFlight = 0;
    let maxInFlight = 0;

    await lookUpApplications(names(60), 20, async () => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 1));
      inFlight--;
      return { data: [] };
    });

    expect(maxInFlight).toBe(1);
  });

  it('keeps input order, matches names case-insensitively, and marks missing repos', async () => {
    const stored = application('E2E-Mixed/MixedCase-Repo');
    const other = application('org/found');

    const rows = await lookUpApplications(
      ['org/missing', 'e2e-mixed/mixedcase-repo', 'org/found'],
      2,
      async (chunk) => ({
        data: [stored, other].filter((a) =>
          chunk.includes(a.repo.gitHubRepoFullName.toLowerCase()),
        ),
      }),
    );

    expect(rows).toEqual([
      { fullName: 'org/missing', application: null },
      { fullName: 'e2e-mixed/mixedcase-repo', application: stored },
      { fullName: 'org/found', application: other },
    ]);
  });

  it('makes no request for an empty list', async () => {
    let called = false;

    const rows = await lookUpApplications([], 20, async () => {
      called = true;
      return { data: [] };
    });

    expect(rows).toEqual([]);
    expect(called).toBe(false);
  });

  it('stops and rethrows when a request fails', async () => {
    let calls = 0;

    await expect(
      lookUpApplications(names(45), 20, async () => {
        calls++;
        if (calls === 2) throw new Error('403');
        return { data: [] };
      }),
    ).rejects.toThrow('403');
    expect(calls).toBe(2);
  });
});
