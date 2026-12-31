import type { TopUpFlowState } from './top-up-flow-state';

const usdc = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';

export function showFundingHelp(
  provider: string | undefined,
  chainId: number,
  address: string | undefined,
  state: TopUpFlowState,
  amount: bigint | undefined,
) {
  return (
    provider === 'bitpont' &&
    chainId === 1 &&
    Boolean(address) &&
    state.balanceOwner === address &&
    !state.autoWrap &&
    state.tokenAddress?.toLowerCase() === usdc &&
    state.tokenBalance !== undefined &&
    state.tokenBalance >= 0n &&
    amount !== undefined &&
    amount > state.tokenBalance
  );
}
