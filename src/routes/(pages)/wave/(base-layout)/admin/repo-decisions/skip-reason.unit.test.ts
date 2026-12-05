import { MALWARE_REJECTION_REASON, isMalware, skipReason } from './skip-reason';

const pending = { status: 'pending' as const, rejectionReason: null };
const approved = { status: 'approved' as const, rejectionReason: null };
const rejected = { status: 'rejected' as const, rejectionReason: 'Not ecosystem-related' };
const rejectedNoReason = { status: 'rejected' as const, rejectionReason: null };
const malware = { status: 'rejected' as const, rejectionReason: MALWARE_REJECTION_REASON };

describe('skipReason', () => {
  it('sends pending repos for approve and reject', () => {
    expect(skipReason(pending, 'approve')).toBeNull();
    expect(skipReason(pending, 'reject')).toBeNull();
  });

  it('re-approves repos rejected for a normal reason or none', () => {
    expect(skipReason(rejected, 'approve')).toBeNull();
    expect(skipReason(rejectedNoReason, 'approve')).toBeNull();
  });

  it('skips rejecting a repo that is already rejected', () => {
    expect(skipReason(rejected, 'reject')).toBe('Already rejected');
  });

  it('never sends malware-rejected repos', () => {
    expect(skipReason(malware, 'approve')).toBe('Rejected for malware (not allowed here)');
    expect(skipReason(malware, 'reject')).toBe('Rejected for malware (not allowed here)');
  });

  it('never sends approved repos', () => {
    expect(skipReason(approved, 'approve')).toBe('Already approved (not allowed here)');
    expect(skipReason(approved, 'reject')).toBe('Already approved (not allowed here)');
  });

  it('skips repos with no application in the program', () => {
    expect(skipReason(null, 'approve')).toBe('No application in this program');
    expect(skipReason(null, 'reject')).toBe('No application in this program');
  });
});

describe('isMalware', () => {
  it('matches only the exact backend malware reason', () => {
    expect(isMalware(malware)).toBe(true);
    expect(isMalware(rejected)).toBe(false);
    expect(isMalware({ status: 'rejected', rejectionReason: 'Malicious files' })).toBe(false);
    expect(isMalware(null)).toBe(false);
  });
});
