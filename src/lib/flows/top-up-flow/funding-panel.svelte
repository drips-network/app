<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { Writable } from 'svelte/store';
  import Button from '$lib/components/button/button.svelte';
  import wallet from '$lib/stores/wallet/wallet.store';
  import { getAddressDriverAllowance } from '$lib/utils/sdk/address-driver/address-driver';
  import { executeErc20ReadMethod } from '$lib/utils/sdk/erc20/erc20';
  import type { OxString } from '$lib/utils/sdk/sdk-types';
  import type { TopUpFlowState } from './top-up-flow-state';
  import { showFundingHelp } from './funding-help';

  interface Props {
    context: Writable<TopUpFlowState>;
    provider: string | undefined;
    amount: bigint | undefined;
  }

  let { context, provider, amount }: Props = $props();
  const eligible = $derived(
    !$wallet.safe &&
      $wallet.signer?.address.toLowerCase() === $wallet.address?.toLowerCase() &&
      showFundingHelp(provider, $wallet.network.chainId, $wallet.address, $context, amount),
  );

  let status = $state<'idle' | 'loading' | 'refreshed' | 'error'>('idle');
  let active = true;
  onDestroy(() => {
    active = false;
  });

  async function refresh() {
    const account = $wallet;
    const snapshot = $context;
    if (!eligible || !account.address || !snapshot.tokenAddress || status === 'loading') return;

    const token = snapshot.tokenAddress as OxString;
    const current = () => active && eligible && $wallet === account && $context === snapshot;
    status = 'loading';
    try {
      const [tokenBalance, tokenAllowance] = await Promise.all([
        executeErc20ReadMethod({
          functionName: 'balanceOf',
          token,
          args: [account.address as OxString],
        }),
        getAddressDriverAllowance(token),
      ]);

      // Never replace a newer read or carry one account's allowance into another top-up.
      if (!current()) {
        status = 'idle';
        return;
      }
      context.set({ ...snapshot, tokenBalance, tokenAllowance });
      status = 'refreshed';
    } catch {
      status = current() ? 'error' : 'idle';
    }
  }
</script>

{#if eligible}
  <details>
    <summary>Need more USDC on Ethereum?</summary>
    <p>
      On Bitpont you can
      <a
        href="https://www.bitpont.com/swap/ethereum/eth/usdc/#swap-workspace"
        target="_blank"
        rel="noopener noreferrer">swap ETH on Ethereum</a
      >
      or
      <a
        href="https://www.bitpont.com/bridge/base/usdc/ethereum/usdc/#bridgeTicket"
        target="_blank"
        rel="noopener noreferrer">bridge USDC from Base</a
      >
      or
      <a
        href="https://www.bitpont.com/bridge/arbitrum/usdc/ethereum/usdc/#bridgeTicket"
        target="_blank"
        rel="noopener noreferrer">bridge Arbitrum USDC</a
      >
      or
      <a
        href="https://www.bitpont.com/bridge/evm-56/usdc/ethereum/usdc/#bridgeTicket"
        target="_blank"
        rel="noopener noreferrer">bridge Binance-Peg USDC on BNB Smart Chain</a
      >. Bitpont may earn a fee. Check the receiving wallet, minimum received and gas before
      signing.
    </p>
    <p>
      After the USDC arrives, refresh your balance here. Adding funds to Drips is a separate step.
    </p>
    <Button size="small" variant="ghost" onclick={refresh} disabled={status === 'loading'}>
      {status === 'loading' ? 'Refreshing…' : 'Refresh USDC balance'}
    </Button>
    <p role="status">
      {#if status === 'error'}
        Could not refresh your balance. Try again.
      {:else if status === 'refreshed'}
        Your USDC balance is still below the requested amount.
      {/if}
    </p>
  </details>
{/if}
