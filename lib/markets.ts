import { getAddress, type Address } from "viem";

export type Market = {
  symbol: string;
  name: string;
  token: Address;
  pool: Address;
  fee: number; // Uniswap v3 fee tier of the USDG pool
};

const m = (symbol: string, name: string, token: string, pool: string, fee: number): Market => ({
  symbol,
  name,
  token: getAddress(token),
  pool: getAddress(pool),
  fee,
});

/** Robinhood stock tokens with a Uniswap v3 USDG pool deep enough for a 30-minute average price. */
export const MARKETS: Market[] = [
  m("NVDA", "NVIDIA", "0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec", "0xd4EB21209C4D6093f80B5b84f5C45cc093EA14a3", 500),
  m("SPCX", "SpaceX", "0x4a0e65a3eccec6dbe60ae065f2e7bb85fae35eea", "0xc61284332117c3FB23A2A56cceFFD07F7aF60029", 500),
  m("QQQ", "Invesco QQQ", "0xd5f3879160bc7c32ebb4dc785f8a4f505888de68", "0xD60A5d14dB690B7Afad71F76B108071D7175597d", 500),
  m("SPY", "S&P 500 ETF", "0x117cc2133c37b721f49de2a7a74833232b3b4c0c", "0xa7Bb1AC63BBaB0C44316E6c8C455213441689167", 500),
  m("TSLA", "Tesla", "0x322f0929c4625ed5bad873c95208d54e1c003b2d", "0xf4ACdAEEB7022862A763C9B1B885e11191c889E3", 3000),
  m("AAPL", "Apple", "0xaf3d76f1834a1d425780943c99ea8a608f8a93f9", "0xAae0d815EE56e4092a5E5C2911E676Fea50B2d6D", 500),
  m("MSFT", "Microsoft", "0xe93237c50d904957cf27e7b1133b510c669c2e74", "0xeb60bCD1D920ad6E102690CCFC6fB488899E1510", 3000),
  m("META", "Meta Platforms", "0xc0d6457c16cc70d6790dd43521c899c87ce02f35", "0xBFEB2e8aDC8AD18878cB4c625e24030B9671E44D", 500),
  m("GOOGL", "Alphabet", "0x2e0847e8910a9732eb3fb1bb4b70a580adad4fe3", "0x34D0dC122CF9A8Eb296fC5e0D3A233625D7d19b7", 500),
  m("AMZN", "Amazon", "0x12f190a9f9d7d37a250758b26824b97ce941bf54", "0x8AC92DA74AB5F3b1d024Dc1943Ad7e15Dc4179Ef", 3000),
  m("AMD", "AMD", "0x86923f96303d656e4aa86d9d42d1e57ad2023fdc", "0x48D284A2A4d3DC1b3Da08231Fe44317e7e7Aa51f", 3000),
  m("PLTR", "Palantir", "0x894e1ec2d74ffe5aef8dc8a9e84686accb964f2a", "0x851680416A4f4E1c463d45171d61ACDdBc8554c0", 3000),
  m("COIN", "Coinbase", "0x6330d8c3178a418788df01a47479c0ce7ccf450b", "0x3a6eC0aa6C702323414d449B5F60f4B742A82dED", 500),
  m("MSTR", "Strategy", "0xec262a75e413fafd0df80480274532c79d42da09", "0x17578C0e0D15da44f31677263114F71aE76653EA", 10000),
];

export const bySymbol = (s: string) => MARKETS.find((x) => x.symbol === s.toUpperCase());
export const byToken = (t: string) => MARKETS.find((x) => x.token.toLowerCase() === t.toLowerCase());
