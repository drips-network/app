<script lang="ts">
  import { goto, invalidate } from '$app/navigation';
  import { page } from '$app/state';
  import HeadMeta from '$lib/components/head-meta/head-meta.svelte';
  import Breadcrumbs from '$lib/components/breadcrumbs/breadcrumbs.svelte';
  import Section from '$lib/components/section/section.svelte';
  import Button from '$lib/components/button/button.svelte';
  import Dropdown from '$lib/components/dropdown/dropdown.svelte';
  import FormField from '$lib/components/form-field/form-field.svelte';
  import TextInput from '$lib/components/text-input/text-input.svelte';
  import MagnifyingGlass from '$lib/components/icons/MagnifyingGlass.svelte';
  import Refresh from '$lib/components/icons/Refresh.svelte';
  import Plus from '$lib/components/icons/Plus.svelte';
  import modal from '$lib/stores/modal';
  import doWithConfirmationModal from '$lib/utils/do-with-confirmation-modal';
  import doWithErrorModal from '$lib/utils/do-with-error-modal';
  import { listBans, unbanGitHubUser, type BannedUser } from '$lib/utils/wave/bans';
  import { filterBans, findActiveRestrictions } from '$lib/utils/wave/filter-bans';
  import { getAllPaginated } from '$lib/utils/wave/getAllPaginated';
  import { lookUpUser, type AdminUserLookupResult } from '$lib/utils/wave/admin/user-lookup';
  import CreateBanModal from './components/create-ban-modal.svelte';
  import GitHubUserById from './components/github-user-by-id.svelte';

  let { data } = $props();

  let bans = $derived(data.bans);
  let typeFilter = $state<string>(data.type ?? 'all');
  let categoryFilter = $state<string>(data.category ?? 'all');
  let refreshing = $state(false);

  // The search filters the already-loaded list in the browser. `?q=` keeps it
  // in the URL so a filtered view can be shared or reloaded; the load function
  // does not read `q`, so changing it does not fetch the list again.
  //
  // `searchQuery` is what the input shows. `appliedQuery` follows it once the
  // admin stops typing (SEARCH_DEBOUNCE_MS), and is what filters the list.
  const SEARCH_DEBOUNCE_MS = 300;
  let searchQuery = $state<string>(page.url.searchParams.get('q') ?? '');
  let appliedQuery = $state<string>(page.url.searchParams.get('q') ?? '');
  let visibleBans = $derived(filterBans(bans, appliedQuery));
  let searchTimer: ReturnType<typeof setTimeout> | undefined;

  // Drawing every row at once gets slow as the list grows, so only the first
  // rows are rendered and the rest come in on demand. Search and the status
  // check still work on the whole loaded list, not only on the rows drawn.
  const ROWS_PER_STEP = 50;
  let rowLimit = $state(ROWS_PER_STEP);
  let shownBans = $derived(visibleBans.slice(0, rowLimit));
  let hiddenRowCount = $derived(visibleBans.length - shownBans.length);

  function showMoreRows() {
    rowLimit += ROWS_PER_STEP;
  }

  // Status check for one account. Typing only filters the list by the text we
  // have stored; this resolves the input to a GitHub account first (so it also
  // works for renamed accounts and for entries without a stored username) and
  // then says clearly whether that account is banned, restricted or neither.
  type StatusCheck =
    | { state: 'idle' }
    | { state: 'loading' }
    | { state: 'not_found'; query: string }
    | { state: 'error'; message: string }
    | { state: 'done'; query: string; user: AdminUserLookupResult; entries: BannedUser[] };

  let statusCheck = $state<StatusCheck>({ state: 'idle' });
  let statusCheckToken = 0;

  function resetStatusCheck() {
    statusCheckToken++;
    statusCheck = { state: 'idle' };
  }

  /**
   * The loaded list is only complete when it was loaded without a type or
   * category filter. This reads `data.type` / `data.category` (what `bans` was
   * actually loaded with), not the dropdown values: those change at once, while
   * `bans` keeps the old filtered rows until the reload finishes.
   */
  async function loadAllActiveEntries(): Promise<BannedUser[]> {
    if (!data.type && !data.category) return bans;
    return getAllPaginated((p, limit) => listBans(fetch, { pagination: { page: p, limit } }));
  }

  /**
   * @param query What to check. Defaults to the search box; `refresh` passes
   * the query behind the result on screen so it re-checks that same account.
   */
  async function checkStatus(query = searchQuery.trim().replace(/^@/, '')) {
    if (!query) {
      resetStatusCheck();
      return;
    }

    const token = ++statusCheckToken;
    statusCheck = { state: 'loading' };

    try {
      const user = await lookUpUser(fetch, query);
      if (token !== statusCheckToken) return;

      if (!user) {
        statusCheck = { state: 'not_found', query };
        return;
      }

      const entries = findActiveRestrictions(await loadAllActiveEntries(), user.gitHubUserId);
      if (token !== statusCheckToken) return;

      statusCheck = { state: 'done', query, user, entries };
    } catch (e) {
      if (token !== statusCheckToken) return;
      statusCheck = {
        state: 'error',
        message: e instanceof Error ? e.message : 'The status check failed. Please try again.',
      };
    }
  }

  function sinceText(entry: BannedUser) {
    const by = entry.bannedBy ? ` by ${entry.bannedBy.gitHubUsername}` : '';
    return `since ${formatDate(entry.bannedAt)}${by}.`;
  }

  function handleSearchInput() {
    resetStatusCheck();
    scheduleSearch();
  }

  function handleSearchKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter') {
      e.preventDefault();
      applySearch();
      checkStatus();
    }
  }

  const typeOptions = [
    { value: 'all', title: 'All' },
    { value: 'ban', title: 'Bans' },
    { value: 'restriction', title: 'Restrictions' },
  ];

  const categoryOptions = [
    { value: 'all', title: 'All' },
    { value: 'offense', title: 'Offenses' },
    { value: 'account_migration', title: 'Account migrations' },
  ];

  async function refresh() {
    refreshing = true;
    await invalidate('wave:admin:bans');
    refreshing = false;
    // A ban, restriction or lift may have changed the answer shown.
    if (statusCheck.state === 'done') await checkStatus(statusCheck.query);
  }

  async function applyFilter() {
    rowLimit = ROWS_PER_STEP;
    const url = new URL(page.url);
    if (typeFilter === 'all') {
      url.searchParams.delete('type');
    } else {
      url.searchParams.set('type', typeFilter);
    }
    if (categoryFilter === 'all') {
      url.searchParams.delete('category');
    } else {
      url.searchParams.set('category', categoryFilter);
    }
    await goto(url.pathname + url.search, { keepFocus: true, noScroll: true });
  }

  async function applySearch() {
    clearTimeout(searchTimer);
    appliedQuery = searchQuery.trim();
    rowLimit = ROWS_PER_STEP;

    const url = new URL(page.url);
    if (appliedQuery) {
      url.searchParams.set('q', appliedQuery);
    } else {
      url.searchParams.delete('q');
    }
    await goto(url.pathname + url.search, {
      replaceState: true,
      keepFocus: true,
      noScroll: true,
    });
  }

  function scheduleSearch() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(applySearch, SEARCH_DEBOUNCE_MS);
  }

  function clearSearch() {
    searchQuery = '';
    resetStatusCheck();
    applySearch();
  }

  function openCreateModal() {
    modal.show(CreateBanModal, undefined, {
      onCreated: refresh,
    });
  }

  async function lift(gitHubUserId: number, type: 'ban' | 'restriction') {
    const noun = type === 'ban' ? 'ban' : 'restriction';
    const message = `Lift the ${noun} on GitHub user #${gitHubUserId}? They will regain ${type === 'ban' ? 'the ability to log in' : 'access to restricted actions'} immediately.`;

    await doWithConfirmationModal(message, async () => {
      await doWithErrorModal(() => unbanGitHubUser(fetch, gitHubUserId), undefined, {
        message: `${noun[0].toUpperCase() + noun.slice(1)} lifted.`,
        confetti: false,
      });
      await refresh();
    });
  }

  function formatDate(date: Date) {
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }
</script>

<HeadMeta title="Bans & Restrictions | Admin | Wave" />

<div class="page">
  <Breadcrumbs
    crumbs={[{ label: 'Admin', href: '/wave/admin' }, { label: 'Bans & Restrictions' }]}
  />
  <Section
    header={{
      label: 'Bans & Restrictions',
      actions: [
        {
          label: 'Refresh',
          icon: Refresh,
          disabled: refreshing,
          handler: refresh,
        },
        {
          label: 'Ban or restrict a user',
          icon: Plus,
          variant: 'primary',
          handler: openCreateModal,
        },
      ],
    }}
    skeleton={{
      loaded: true,
      empty: bans.length === 0,
      emptyStateEmoji: '🛡️',
      emptyStateHeadline:
        typeFilter === 'all'
          ? 'No active bans or restrictions'
          : typeFilter === 'ban'
            ? 'No active bans'
            : 'No active restrictions',
      emptyStateText:
        categoryFilter === 'all'
          ? 'Use the button above to ban or restrict a GitHub user.'
          : 'Nothing matches the current category filter.',
    }}
  >
    <div class="filters">
      <FormField title="Type">
        <Dropdown options={typeOptions} bind:value={typeFilter} onchange={applyFilter} />
      </FormField>
      <FormField title="Category">
        <Dropdown options={categoryOptions} bind:value={categoryFilter} onchange={applyFilter} />
      </FormField>
      <FormField title="Search">
        <TextInput
          bind:value={searchQuery}
          icon={MagnifyingGlass}
          placeholder="Username, GitHub ID, reason or admin"
          showClearButton={searchQuery.length > 0}
          autocomplete={false}
          spellcheck={false}
          oninput={handleSearchInput}
          onclear={clearSearch}
          onkeydown={handleSearchKeydown}
        />
      </FormField>
      <div class="check-button">
        <Button
          onclick={() => checkStatus()}
          disabled={searchQuery.trim().length === 0}
          loading={statusCheck.state === 'loading'}
        >
          Check current status
        </Button>
      </div>
    </div>

    {#if statusCheck.state === 'not_found'}
      <div class="status-result typo-text-small">
        <p>
          No GitHub user found for "{statusCheck.query}". Enter one exact username or a numeric
          GitHub user ID.
        </p>
      </div>
    {:else if statusCheck.state === 'error'}
      <div class="status-result negative typo-text-small">
        <p>{statusCheck.message}</p>
      </div>
    {:else if statusCheck.state === 'done'}
      {@const checked = statusCheck}
      <div
        class="status-result"
        class:negative={checked.entries.some((entry) => entry.type === 'ban')}
        class:caution={checked.entries.length > 0 &&
          checked.entries.every((entry) => entry.type === 'restriction')}
        class:positive={checked.entries.length === 0}
      >
        <span class="status-label typo-text-small">Current status</span>
        <GitHubUserById
          gitHubUserId={checked.user.gitHubUserId}
          gitHubUsername={checked.user.gitHubUsername}
        />
        {#if checked.entries.length === 0}
          <p class="typo-text-small">
            <strong>Not currently banned or restricted.</strong>
            This account has no active entry. Lifted bans and restrictions are not shown.
          </p>
        {:else}
          {#each checked.entries as entry (entry.id)}
            <div class="status-entry typo-text-small">
              <p>
                <strong>{entry.type === 'ban' ? 'Currently banned' : 'Currently restricted'}</strong
                >
                {sinceText(entry)}
              </p>
              {#if entry.reason}
                <p class="reason">{entry.reason}</p>
              {/if}
            </div>
          {/each}
        {/if}
        {#if checked.user.waveUserId === null}
          <p class="dim typo-text-small">This account has never signed up to Wave.</p>
        {/if}
      </div>
    {/if}

    {#if bans.length > 0 && appliedQuery.length > 0}
      <p class="search-summary typo-text-small">
        {visibleBans.length} of {bans.length} entries match
      </p>
    {/if}

    {#if bans.length > 0 && visibleBans.length === 0}
      <div class="no-matches typo-text-small">
        <p>No entries match "{appliedQuery}".</p>
        <Button size="small" variant="ghost" onclick={clearSearch}>Clear search</Button>
      </div>
    {:else if bans.length > 0}
      <div class="list">
        {#each shownBans as ban (ban.id)}
          <div class="row">
            <div class="left">
              <GitHubUserById gitHubUserId={ban.gitHubUserId} gitHubUsername={ban.gitHubUsername} />
              <div class="meta typo-text-small">
                <span
                  class="badge"
                  class:ban={ban.type === 'ban'}
                  class:restriction={ban.type === 'restriction'}
                >
                  {ban.type}
                </span>
                {#if ban.category === 'account_migration'}
                  <span
                    class="badge migration"
                    title="Administrative — the user moved to a new account"
                  >
                    account migration
                  </span>
                {/if}
                <span class="dim">·</span>
                <span class="dim">{formatDate(ban.bannedAt)}</span>
                {#if ban.bannedBy}
                  <span class="dim">·</span>
                  <span class="dim">by {ban.bannedBy.gitHubUsername}</span>
                {/if}
              </div>
              {#if ban.reason}
                <p class="reason typo-text-small">{ban.reason}</p>
              {/if}
            </div>

            <div class="actions">
              <Button size="small" variant="ghost" onclick={() => lift(ban.gitHubUserId, ban.type)}>
                Lift
              </Button>
            </div>
          </div>
        {/each}
      </div>
      {#if hiddenRowCount > 0}
        <div class="show-more">
          <span class="dim typo-text-small">
            Showing {shownBans.length} of {visibleBans.length}
          </span>
          <Button size="small" variant="ghost" onclick={showMoreRows}>
            Show {Math.min(ROWS_PER_STEP, hiddenRowCount)} more
          </Button>
        </div>
      {/if}
    {/if}
  </Section>
</div>

<style>
  .page {
    display: flex;
    max-width: 90rem;
    margin: 0 auto;
    width: 100%;
    flex-direction: column;
    gap: 1.5rem;
  }

  .filters {
    display: flex;
    gap: 1rem;
    flex-wrap: wrap;
    margin-bottom: 1.5rem;
  }

  .filters > :global(*) {
    width: 16rem;
  }

  .check-button {
    display: flex;
    align-items: flex-end;
    width: auto !important;
  }

  .status-result {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding: 1rem;
    margin-bottom: 1.5rem;
    border: 1px solid var(--color-foreground-level-2);
    border-radius: 1rem 0 1rem 1rem;
  }

  .status-label {
    text-transform: uppercase;
    font-size: 0.625rem;
    letter-spacing: 0.05em;
    font-family: var(--typeface-mono);
    color: var(--color-foreground-level-5);
  }

  .status-result p {
    margin: 0;
  }

  .status-result.positive {
    border-color: var(--color-positive-level-6);
    background: var(--color-positive-level-1);
  }

  .status-result.caution {
    border-color: var(--color-caution-level-6);
    background: var(--color-caution-level-1);
  }

  .status-result.negative {
    border-color: var(--color-negative-level-6);
    background: var(--color-negative-level-1);
  }

  .status-entry {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .show-more {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 1rem;
    margin-top: 1rem;
  }

  .search-summary {
    color: var(--color-foreground-level-5);
    margin: -0.5rem 0 1rem;
  }

  .no-matches {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.75rem;
    padding: 2rem 1rem;
    border: 1px solid var(--color-foreground-level-2);
    border-radius: 1rem 0 1rem 1rem;
    color: var(--color-foreground-level-6);
  }

  .no-matches p {
    margin: 0;
  }

  .list {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--color-foreground-level-2);
    border-radius: 1rem 0 1rem 1rem;
    overflow: hidden;
  }

  .row {
    padding: 1rem;
    border-bottom: 1px solid var(--color-foreground-level-2);
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    align-items: center;
  }

  .row:last-child {
    border-bottom: none;
  }

  .left {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    min-width: 0;
    flex: 1;
  }

  .meta {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    flex-wrap: wrap;
  }

  .badge {
    text-transform: uppercase;
    font-size: 0.625rem;
    letter-spacing: 0.05em;
    padding: 0.125rem 0.5rem;
    border-radius: 0.5rem;
    font-family: var(--typeface-mono);
  }

  .badge.ban {
    background: var(--color-negative-level-1);
    color: var(--color-negative-level-6);
  }

  .badge.restriction {
    background: var(--color-caution-level-1);
    color: var(--color-caution-level-6);
  }

  .badge.migration {
    background: var(--color-foreground-level-2);
    color: var(--color-foreground-level-6);
  }

  .dim {
    color: var(--color-foreground-level-5);
  }

  .reason {
    color: var(--color-foreground-level-6);
    margin: 0;
    word-break: break-word;
  }

  .actions {
    display: flex;
    gap: 0.5rem;
    flex-shrink: 0;
  }
</style>
