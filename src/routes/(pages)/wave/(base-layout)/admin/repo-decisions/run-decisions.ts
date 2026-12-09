import type { WaveProgramRepoWithDetailsDto } from '$lib/utils/wave/types/waveProgram';
import type { DecisionAction } from './skip-reason';
import type { LookupRow } from './look-up-applications';

export type RowResult = { state: 'running' | 'done' | 'failed'; message?: string };

/**
 * Sends one decision per row, one at a time, and reports each row's result. One failure doesn't
 * stop the rest.
 *
 * On success the row's `application` is replaced with the API's response, so the row shows its new
 * status and the skip rules see it. Without this, a repo approved a moment ago would still read as
 * pending and could be bulk-rejected right after, which the skip rules are meant to prevent.
 */
export async function runDecisions(
  rows: LookupRow[],
  action: DecisionAction,
  decide: (application: WaveProgramRepoWithDetailsDto) => Promise<WaveProgramRepoWithDetailsDto>,
  describeError: (error: unknown) => string,
  onResult: (fullName: string, result: RowResult) => void,
): Promise<void> {
  for (const row of rows) {
    if (!row.application) continue;
    onResult(row.fullName, { state: 'running' });
    try {
      row.application = await decide(row.application);
      onResult(row.fullName, {
        state: 'done',
        message: action === 'approve' ? 'Approved' : 'Rejected',
      });
    } catch (e) {
      onResult(row.fullName, { state: 'failed', message: describeError(e) });
    }
  }
}
