import { writable } from 'svelte/store';

export interface TopUpFlowState {
  tokenAddress?: string;
  tokenAllowance?: bigint;
  tokenBalance?: bigint;
  balanceOwner?: string;
  autoWrap?: boolean;
  autoWrapPair?: import('$lib/stores/wallet/network').AutoUnwrapPair;
  amountToTopUp?: bigint;
}

export default (tokenAddress: string | undefined) =>
  writable<TopUpFlowState>({
    tokenAddress,
  });
