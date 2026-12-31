import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { get, writable, type Writable } from 'svelte/store';
import wallet from '$lib/stores/wallet/wallet.store';
import FundingPanel from './funding-panel.svelte';

const { balance, allowance } = vi.hoisted(() => ({ balance: vi.fn(), allowance: vi.fn() }));
vi.mock('$lib/utils/sdk/erc20/erc20', () => ({ executeErc20ReadMethod: balance }));
vi.mock('$lib/utils/sdk/address-driver/address-driver', () => ({
  getAddressDriverAllowance: allowance,
}));
vi.mock('$lib/stores/wallet/wallet.store', async () => {
  const { writable } = await import('svelte/store');
  return { default: writable() };
});

const address = '0x1111111111111111111111111111111111111111';
const account = { address, signer: { address }, network: { chainId: 1 } };
const accountStore = wallet as unknown as Writable<typeof account>;
const state = {
  tokenAddress: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  balanceOwner: address,
  tokenBalance: 0n,
  tokenAllowance: 2n,
};

async function openPanel() {
  const context = writable({ ...state });
  accountStore.set(account);
  const { unmount } = render(FundingPanel, {
    props: { context, amount: 10n, provider: 'bitpont' },
  });
  await fireEvent.click(screen.getByText('Need more USDC on Ethereum?'));
  const button = screen.getByText('Refresh USDC balance');
  return { context, button, unmount };
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('USDC funding refresh', () => {
  it.each([
    { ...account, safe: {} },
    { ...account, signer: { address: '0x2222' } },
  ])('hides funding for a Safe or mismatched signer', (invalid) => {
    accountStore.set(invalid);
    const context = writable({ ...state });
    render(FundingPanel, { props: { context, amount: 10n, provider: 'bitpont' } });
    expect(screen.queryByText(/Need more USDC/)).toBeNull();
    expect(balance).not.toHaveBeenCalled();
    expect(allowance).not.toHaveBeenCalled();
  });

  it('only reads on demand and updates the balance and allowance together', async () => {
    const { button, context } = await openPanel();
    expect(balance).not.toHaveBeenCalled();
    expect(allowance).not.toHaveBeenCalled();
    const links = screen.getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      'https://www.bitpont.com/swap/ethereum/eth/usdc/#swap-workspace',
      'https://www.bitpont.com/bridge/base/usdc/ethereum/usdc/#bridgeTicket',
      'https://www.bitpont.com/bridge/arbitrum/usdc/ethereum/usdc/#bridgeTicket',
      'https://www.bitpont.com/bridge/evm-56/usdc/ethereum/usdc/#bridgeTicket',
    ]);
    for (const link of links) expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    balance.mockResolvedValue(10n);
    allowance.mockResolvedValue(0n);
    await fireEvent.click(button);
    await waitFor(() => expect(screen.queryByText(/Need more USDC/)).toBeNull());
    expect(balance).toHaveBeenCalledWith({
      functionName: 'balanceOf',
      token: state.tokenAddress,
      args: [address],
    });
    expect(allowance).toHaveBeenCalledWith(state.tokenAddress);
    expect(get(context)).toEqual({ ...state, tokenBalance: 10n, tokenAllowance: 0n });
  });

  it('preserves both values on failure and lets the user retry a partial top-up', async () => {
    const { button, context } = await openPanel();
    balance.mockResolvedValue(5n);
    allowance.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(3n);
    await fireEvent.click(button);
    await screen.findByText(/Could not refresh/);
    expect(get(context)).toEqual(state);
    await fireEvent.click(button);
    await screen.findByText(/still below/);
    expect(get(context)).toEqual({ ...state, tokenBalance: 5n, tokenAllowance: 3n });
  });

  it.each(['wallet', 'network', 'newer read', 'unmount'])(
    'discards a late result after a change to %s',
    async (change) => {
      const { context, button, unmount } = await openPanel();
      let finish!: (value: bigint) => void;
      const pending = new Promise<bigint>((resolve) => {
        finish = resolve;
      });
      balance.mockReturnValue(pending);
      allowance.mockResolvedValue(1n);
      await fireEvent.click(button);
      expect(screen.getByRole('button')).toBeDisabled();

      if (change === 'wallet') accountStore.set({ ...account, address: '0x2222' });
      if (change === 'network') accountStore.set({ ...account, network: { chainId: 10 } });
      if (change === 'newer read') context.set({ ...state, tokenBalance: 7n });
      if (change === 'unmount') unmount();
      const latest = get(context);
      finish(20n);
      await pending;
      await Promise.resolve();
      expect(get(context)).toBe(latest);
    },
  );
});
