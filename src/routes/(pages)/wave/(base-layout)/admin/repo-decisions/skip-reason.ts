import type { WaveProgramRepoWithDetailsDto } from '$lib/utils/wave/types/waveProgram';

export type DecisionAction = 'approve' | 'reject';

// Must match MALWARE_REJECTION_REASON in the wave backend (wave-program.service.ts).
export const MALWARE_REJECTION_REASON =
  'Malicious files were found in this repository. All members of your org were emailed the details and next steps.';

type Application = Pick<WaveProgramRepoWithDetailsDto, 'status' | 'rejectionReason'>;

export function isMalware(application: Application | null): boolean {
  return application?.rejectionReason === MALWARE_REJECTION_REASON;
}

/**
 * Why a repo won't be sent for the chosen action, or null if it will be.
 *
 * Bulk decisions cover pending repos (approve or reject) and re-approving repos rejected for a
 * normal reason. Two cases are never allowed here, on purpose:
 * - Malware-rejected repos: re-approving needs a real review, not a bulk click.
 * - Approved repos: rejecting a live repo unassigns contributors and removes its issues from the
 *   wave, and re-approving doesn't restore them.
 */
export function skipReason(application: Application | null, action: DecisionAction): string | null {
  if (!application) return 'No application in this program';
  if (isMalware(application)) return 'Rejected for malware (not allowed here)';
  if (application.status === 'approved') return 'Already approved (not allowed here)';
  if (action === 'reject' && application.status === 'rejected') return 'Already rejected';
  return null;
}
