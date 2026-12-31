import { showFundingHelp } from './funding-help';

const state = {
  tokenAddress: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  tokenBalance: 0n,
  balanceOwner: 'alice',
};

describe('optional USDC funding help', () => {
  it('only appears on an actual shortfall for the selected Ethereum account', () => {
    expect(showFundingHelp('bitpont', 1, 'alice', state, 1n)).toBe(true);
    const balance = 9007199254740992n;
    const funds = { ...state, tokenBalance: balance };
    expect(showFundingHelp('bitpont', 1, 'alice', funds, balance + 1n)).toBe(true);
    for (const amount of [undefined, 0n, balance - 1n, balance]) {
      expect(showFundingHelp('bitpont', 1, 'alice', funds, amount)).toBe(false);
    }
  });

  it('stays hidden for other deployments, networks, tokens and stale accounts', () => {
    for (const provider of [undefined, '', 'other']) {
      expect(showFundingHelp(provider, 1, 'alice', state, 1n)).toBe(false);
    }
    expect(showFundingHelp('bitpont', 10, 'alice', state, 1n)).toBe(false);
    expect(showFundingHelp('bitpont', 1, 'bob', state, 1n)).toBe(false);
    expect(showFundingHelp('bitpont', 1, undefined, state, 1n)).toBe(false);
    for (const change of [
      { tokenBalance: undefined },
      { tokenBalance: -1n },
      { balanceOwner: undefined },
      { tokenAddress: 'USDC' },
      { autoWrap: true },
    ]) {
      expect(showFundingHelp('bitpont', 1, 'alice', { ...state, ...change }, 1n)).toBe(false);
    }
  });
});
