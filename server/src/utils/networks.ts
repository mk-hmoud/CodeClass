import { BlockList, isIP } from 'net';

const family = (address: string) => (isIP(address) === 6 ? 'ipv6' : 'ipv4');

/** Node writes an IPv4 visitor as ::ffff:1.2.3.4 on an IPv6 socket. */
export const plainAddress = (address = ''): string => address.replace(/^::ffff:(?=\d+\.)/i, '');

const split = (network: string) => {
  const [address, bits] = network.split('/');
  return { address, prefix: bits === undefined ? (isIP(address) === 6 ? 128 : 32) : Number(bits) };
};

const listOf = (networks: string[]): BlockList => {
  const list = new BlockList();
  for (const network of networks) {
    const { address, prefix } = split(network);
    list.addSubnet(address, prefix, family(address));
  }
  return list;
};

export const isInNetworks = (address: string, networks: string[]): boolean =>
  isIP(address) !== 0 && listOf(networks).check(address, family(address));

/** Addresses that only exist inside one network. A visitor never has one here,
 *  unless a proxy hid the real one: allowing it would let everybody in. */
const PRIVATE = ['0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16', '172.16.0.0/12', '192.168.0.0/16', '::1/128', 'fc00::/7', 'fe80::/10'];

/** What is wrong with a network someone typed, or null. */
export const networkProblem = (network: string): string | null => {
  const { address, prefix } = split(network);
  const version = isIP(address);
  if (!version || !/^[^/]+(\/\d{1,3})?$/.test(network) || prefix > (version === 6 ? 128 : 32)) {
    return `${network} is not an address like 203.0.113.7 or a range like 203.0.113.0/24.`;
  }
  if (prefix < (version === 6 ? 32 : 16)) return `${network} covers far more than one university.`;
  if (isInNetworks(address, PRIVATE)) {
    return `${network} is a private address. Use the public one, as the site sees it.`;
  }
  return null;
};
