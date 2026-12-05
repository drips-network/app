import type { WaveProgramRepoWithDetailsDto } from '$lib/utils/wave/types/waveProgram';

export type LookupRow = {
  fullName: string;
  application: WaveProgramRepoWithDetailsDto | null;
};

/**
 * Looks up each repo's application, `chunkSize` names per request, one request at a time (each
 * request builds full details per repo on the backend). Names must be lowercased `owner/repo`, as
 * `parseRepoList` returns them. Rows keep the input order; a repo with no application in the
 * program gets `application: null`.
 */
export async function lookUpApplications(
  repoFullNames: string[],
  chunkSize: number,
  fetchChunk: (names: string[]) => Promise<{ data: WaveProgramRepoWithDetailsDto[] }>,
): Promise<LookupRow[]> {
  const byName: Record<string, WaveProgramRepoWithDetailsDto> = {};
  for (let i = 0; i < repoFullNames.length; i += chunkSize) {
    const response = await fetchChunk(repoFullNames.slice(i, i + chunkSize));
    for (const application of response.data) {
      // GitHub names are case-insensitive; the API returns the stored casing.
      byName[application.repo.gitHubRepoFullName.toLowerCase()] = application;
    }
  }
  return repoFullNames.map((fullName) => ({
    fullName,
    application: byName[fullName] ?? null,
  }));
}
