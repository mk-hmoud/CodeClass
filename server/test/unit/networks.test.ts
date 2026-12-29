import { expect, it } from 'vitest';
import { isInNetworks, networkProblem, plainAddress } from '../../src/utils/networks';

it('knows single addresses and ranges, of both kinds', () => {
  const labs = ['203.0.113.7', '198.51.100.0/24', '2001:db8:1::/48'];
  for (const inside of ['203.0.113.7', '198.51.100.200', '2001:db8:1::5']) expect(isInNetworks(inside, labs), inside).toBe(true);
  for (const outside of ['203.0.113.8', '198.51.101.1', '2001:db8:2::5', '', 'nonsense']) expect(isInNetworks(outside, labs), outside).toBe(false);
  expect(isInNetworks('203.0.113.7', [])).toBe(false);
  expect(plainAddress('::ffff:203.0.113.7')).toBe('203.0.113.7');
});

it('refuses what cannot be the address of a lab', () => {
  for (const fine of ['203.0.113.7', '198.51.100.0/24', '2001:db8:1::/48']) expect(networkProblem(fine), fine).toBeNull();
  for (const bad of ['', 'lab', '1.2.3', '203.0.113.7/', '203.0.113.7/33', '203.0.113.7/a', '1.2.3.4/24/8', '0.0.0.0/0', '203.0.0.0/8', '10.0.0.5', '172.18.0.1', '127.0.0.1', '::1']) {
    expect(networkProblem(bad), bad).toBeTruthy();
  }
});
