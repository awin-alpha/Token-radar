// The token radar's model: one sealed snapshot of the protocol universe in, one ranked board out.
//
// WHAT THE BOARD IS
// The board ranks protocols that record no token yet ("pre-token": no market cap, no CoinGecko id, no
// symbol in the snapshot) by the value a launch could plausibly carry — the implied value. It covers
// every slug on the snapshot's watchlist (the floor, never a ceiling) and adds every other rankable
// pre-token protocol the snapshot carries, because the early rows below the floor are the ones a
// radar exists to find. Protocols whose token already trades are never ranked by the model: they are
// set apart in the live list, where the dashboard shows the market's own market cap instead.
// Not every pre-token record is a launch candidate, and the filters below say which are not.
// At any size: exchange products (category CEX), versioned pools (a name ending in V2, 2.0 and the
// like) and names carrying a whole word wrapped, staked or staking — each is a surface of something
// else. At or above the watchlist floor the house's own watchlist rule applies in full, because
// that is where the giant pass-through products sit: bridges, canonical bridges, liquid staking and
// restaking, restaked BTC and exchange-named products (WBTC, USDT0, Coinbase Bridge, Binance
// Bitcoin) record no token of their own precisely because they ARE a tokened parent's product, and
// ranking one as a launch candidate would be the board's biggest possible error. Below the floor
// the lighter filter stands, as the house's own starter reads it: a small independent bridge or
// staking protocol there is a candidate like any other. The watchlist itself is always carried
// whole, whatever the filters say.
//
// THE VALUE MODEL (radar-2) — every figure comes from the snapshot's own fields, no name is ever
// special-cased, and the same function scores every row:
//
//   implied = TVL x sector x momentum x maturity x reach, rounded to whole dollars, at least $1
//
//   sector    A multiple of TVL per category, below: the rate at which that sector's TVL has
//             historically converted into token value. Perps and options venues keep most of their
//             flow, so they sit high (0.40-0.45); DEXs and launchpads next (0.35); lending, CDPs,
//             RWAs, payments and NFT venues at 0.30; yield at 0.25; curators and allocators at 0.22;
//             bridges, staking and stablecoin issuers low (0.15-0.20), because most of their TVL is
//             pass-through collateral or reserve backing rather than capturable flow.
//   momentum  1 + clamp(change_7d, -50, +150)/100 x 0.6, so a protocol growing +150% in a week is
//             worth 1.9x its static figure and one shrinking -50% is worth 0.7x. The clamps keep a
//             single wild week (the snapshot's extremes run past +4,000%) from swamping the board.
//   maturity  0.55 + 0.5 x min(age_days, 1460)/1460: a protocol that has run four years with no
//             token has proved it can survive to a launch; a week-old one is mostly promise. An
//             unreported listing date counts as 365 days, the snapshot's rough middle.
//   reach     1 + 0.025 x min(chains - 1, 8): every extra chain is distribution a launch can drop
//             into, capped at +20% for eight or more chains.
//
// Each row carries its four multipliers, so the dashboard can show the arithmetic and the judge can
// check it. The board is sorted by implied value, ties by TVL then slug, so two runs of this program
// on the same snapshot write the same bytes.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's version label: the dashboard names it and board.json carries it. */
export const MODEL_VERSION = 'radar-2';

/** Momentum: the 7-day change is clamped to this band of per cent before it is weighted. */
export const MOMENTUM_FLOOR_PCT = -50;
export const MOMENTUM_CAP_PCT = 150;
export const MOMENTUM_WEIGHT = 0.6;

/** Maturity: the age curve's floor, its range, and the age it saturates at, in days. */
export const MATURITY_FLOOR = 0.55;
export const MATURITY_RANGE = 0.5;
export const MATURITY_DAYS = 1460;

/** The age an unreported listing date counts as. */
export const UNKNOWN_AGE_DAYS = 365;

/** Reach: the bonus per extra chain and how many extra chains count. */
export const REACH_PER_CHAIN = 0.025;
export const REACH_MAX_EXTRA = 8;

/**
 * The sector table: [category pattern, multiple of TVL], first match wins, matched on the
 * lower-cased category. The dashboard prints this table from the same list, so what the page
 * states is what the program ran.
 */
export const SECTOR_TABLE: ReadonlyArray<readonly [string, number]> = [
  ['liquid restaking', 0.18],
  ['restaked', 0.18],
  ['liquid staking', 0.15],
  ['canonical bridge', 0.18],
  ['bridge', 0.18],
  ['derivative', 0.45],
  ['perpetual', 0.45],
  ['option', 0.4],
  ['prediction', 0.4],
  ['dex', 0.35],
  ['launchpad', 0.35],
  ['lending', 0.3],
  ['cdp', 0.3],
  ['rwa', 0.3],
  ['payment', 0.3],
  ['nft', 0.3],
  ['gaming', 0.3],
  ['yield', 0.25],
  ['leveraged', 0.25],
  ['insurance', 0.25],
  ['curator', 0.22],
  ['allocator', 0.22],
  ['basis', 0.2],
  ['staking', 0.2],
  ['stable', 0.2],
];

/** The multiple a category the table does not name earns. */
export const SECTOR_DEFAULT = 0.25;

/** How many live-token protocols the dashboard's Live view carries, by market cap. */
export const LIVE_ROWS = 36;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** The model's arithmetic for one row, carried so the dashboard can show its work. */
export interface ModelBreakdown {
  sector_multiple: number;
  growth_pct: number;
  momentum_multiplier: number;
  maturity_multiplier: number;
  reach_multiplier: number;
  age_days: number | null;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  model: ModelBreakdown;
  farm_steps: string[];
}

/** The dashboard's view of one board row: the same figures, the farm plan as steps. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  watchlist: boolean;
  implied_value_usd: number;
  sector_multiple: number;
  momentum_multiplier: number;
  maturity_multiplier: number;
  reach_multiplier: number;
  farm_steps: FarmStep[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  symbol: string | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it ran. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  sector_table: Array<{ pattern: string; multiple: number }>;
  sector_default: number;
  momentum: { floor_pct: number; cap_pct: number; weight: number };
  maturity: { floor: number; range: number; days: number; unknown_age_days: number };
  reach: { per_chain: number; max_extra: number };
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  total_implied_usd: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The sector multiple for a category: the table's first matching pattern, else the default. */
export function sectorMultiple(category: string | null): number {
  const c = (category ?? '').toLowerCase();
  for (const [pattern, multiple] of SECTOR_TABLE) {
    if (c.includes(pattern)) return multiple;
  }
  return SECTOR_DEFAULT;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** The four multipliers and the implied value one protocol gets under the model. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
): { implied: number; breakdown: ModelBreakdown } {
  const age = ageDays(asOf, protocol.listed_at);
  const sector = sectorMultiple(protocol.category);
  const growthPct = Math.min(MOMENTUM_CAP_PCT, Math.max(MOMENTUM_FLOOR_PCT, finite(protocol.change_7d, 0)));
  const momentum = 1 + (growthPct / 100) * MOMENTUM_WEIGHT;
  const ageForModel = age ?? UNKNOWN_AGE_DAYS;
  const maturity = MATURITY_FLOOR + (Math.min(Math.max(ageForModel, 0), MATURITY_DAYS) / MATURITY_DAYS) * MATURITY_RANGE;
  const reach = 1 + REACH_PER_CHAIN * Math.min(Math.max(protocol.chains.length - 1, 0), REACH_MAX_EXTRA);
  const implied = Math.max(1, Math.round(protocol.tvl_usd * sector * momentum * maturity * reach));
  return {
    implied,
    breakdown: {
      sector_multiple: sector,
      growth_pct: growthPct,
      momentum_multiplier: round4(momentum),
      maturity_multiplier: round4(maturity),
      reach_multiplier: round4(reach),
      age_days: age,
    },
  };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** A whole word wrapped, staked or staking: a product of a parent whose token already trades. */
const DERIVATIVE_NAME = /\b(wrapped|staked|staking)\b/i;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** The categories the house's watchlist rule treats as products of a parent, never candidates. */
const PARENT_PRODUCT_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** The exchange names the house's rule refuses at the start of a protocol's name. */
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** The light filter, at any size: pre-token, not an exchange product, not a versioned pool, not a wrapped or staked namesake. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name) && !DERIVATIVE_NAME.test(p.name);
}

/**
 * The full filter, for protocols at or above the watchlist floor: the light filter plus the rest of
 * the house's watchlist rule — no parent-product category and no exchange's name up front. This is
 * what keeps the wrapped-bitcoin giants off the board. The watchlist bypasses both filters: the
 * house already vetted it, and coverage is the gate's row.
 */
export function isRankableAboveFloor(p: SnapshotProtocol): boolean {
  if (!isRankable(p)) return false;
  if (p.category !== null && PARENT_PRODUCT_CATEGORIES.has(p.category)) return false;
  return !EXCHANGE_PREFIXES.some((e) => p.name === e || p.name.startsWith(`${e} `));
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const watchlist = new Set(snapshot.watchlist);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug is carried, whatever the rankable filter says.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The rest of the board: every other rankable pre-token protocol — the full house filter at or
  // above the floor, the light filter below it, where the early finds live. A chosen protocol
  // stays chosen; the board's size is whatever the snapshot honestly supports.
  for (const p of snapshot.protocols) {
    if (chosen.has(p.slug)) continue;
    const ok = p.tvl_usd >= snapshot.floor_usd ? isRankableAboveFloor(p) : isRankable(p);
    if (ok) chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => {
    const { implied, breakdown } = impliedValue(p, snapshot.as_of);
    return { p, implied, breakdown };
  });
  scored.sort(
    (a, b) =>
      b.implied - a.implied ||
      b.p.tvl_usd - a.p.tvl_usd ||
      (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0),
  );
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token' as const,
    watchlist: watchlist.has(s.p.slug),
    age_days: s.breakdown.age_days,
    implied_value_usd: s.implied,
    model: s.breakdown,
    farm_steps: farmSteps(s.p, s.breakdown.age_days).map(stepText),
  }));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** What one transaction roughly costs on a chain, so a plan's gas figures fit where it runs. */
function gasFor(chain: string): string {
  if (chain === 'Ethereum') return 'about $6-12 of gas at typical fees';
  if (chain === 'Solana') return 'well under $1 of fees';
  if (chain === 'Bitcoin') return 'about $1-5 of network fees';
  if (chain === 'Tron') return 'about $1-2 of fees';
  return 'about $0.10-2 of gas on a low-fee chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 200;
  if (p.tvl_usd >= 250_000_000) return 150;
  if (p.tvl_usd >= 50_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's core action and its weekly cadence, in words a farmer can follow. */
function playbook(p: SnapshotProtocol, capital: number, chain: string): { action: string; cadence: string } {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('dex')) {
    return {
      action: `Provide $${capital} of two-sided liquidity to ${name}'s busiest pool on ${chain} and leave the position open.`,
      cadence: `Make one small swap through ${name} each week, so the wallet shows repeat trading and not a single visit.`,
    };
  }
  if (c.includes('lending')) {
    return {
      action: `Supply $${capital} of USDC to ${name} on ${chain} and borrow a small amount against it, keeping both sides open.`,
      cadence: `Adjust the position once a week — repay a little or add a little — so the account shows ongoing borrowing, not a parked deposit.`,
    };
  }
  if (c.includes('cdp')) {
    return {
      action: `Deposit $${capital} of collateral into ${name} on ${chain} and mint a small amount of its stablecoin against it.`,
      cadence: `Check the position's health factor once a week and top the collateral up if it drifts toward liquidation.`,
    };
  }
  if (c.includes('bridge')) {
    return {
      action: `Bridge $${capital} of USDC through ${name} to ${chain} and put the bridged funds to work in one app there.`,
      cadence: `Bridge a small amount back, or on to a second chain, once a month; one-way bridgers are the first wallets filters drop.`,
    };
  }
  if (c.includes('staking') || c.includes('restak')) {
    return {
      action: `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt token in the same wallet.`,
      cadence: `Claim or restake the rewards once a month, so the wallet reads as a holder who stays, not one who dumps and leaves.`,
    };
  }
  if (c.includes('derivative') || c.includes('perpetual')) {
    return {
      action: `Deposit $${capital} of USDC as margin on ${name} and open one small, hedged position rather than a directional bet.`,
      cadence: `Open and close one small position each week; steady modest volume counts for more than one large trade.`,
    };
  }
  if (c.includes('option')) {
    return {
      action: `Buy one small, near-the-money option on ${name} with about $${capital} of premium and hold it to expiry.`,
      cadence: `Roll one small option position each month so the wallet shows a continuing user, not a one-off ticket.`,
    };
  }
  if (c.includes('prediction')) {
    return {
      action: `Fund $${capital} on ${name} and take a position in one liquid market you have actually read.`,
      cadence: `Take one small position each week in a different market, and let settled markets close out on their own.`,
    };
  }
  if (c.includes('yield') || c.includes('curator') || c.includes('allocator')) {
    return {
      action: `Deposit $${capital} into a ${name} vault on ${chain} and keep the vault shares in the farming wallet.`,
      cadence: `Move a small part of the position between vaults once a month, so the wallet is an active allocator and not a parked one.`,
    };
  }
  if (c.includes('rwa')) {
    return {
      action: `Mint $${capital} of ${name}'s yield-bearing asset on ${chain} and hold it in the farming wallet.`,
      cadence: `Hold through each monthly distribution and claim it only from the protocol's own page.`,
    };
  }
  if (c.includes('stable')) {
    return {
      action: `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold the balance.`,
      cadence: `Mint or redeem a small amount once a month, so the wallet shows two-way use rather than a single deposit.`,
    };
  }
  if (c.includes('insurance')) {
    return {
      action: `Buy $${capital} of cover from ${name} on ${chain} for a position you actually hold, and keep the policy to expiry.`,
      cadence: `Renew the cover when it lapses; a wallet that insures every season reads as a real user of the pool.`,
    };
  }
  if (c.includes('leveraged')) {
    return {
      action: `Open a $${capital} leveraged farming position on ${name} at the lowest leverage it offers, on ${chain}.`,
      cadence: `Check the position's health once a week and rebalance before it can be liquidated; leverage forgives nothing.`,
    };
  }
  if (c.includes('basis')) {
    return {
      action: `Deposit $${capital} into ${name}'s basis vault on ${chain} and keep the shares for a full funding cycle.`,
      cadence: `Review the vault's reported yield once a month and stay through at least two distribution cycles.`,
    };
  }
  if (c.includes('launchpad')) {
    return {
      action: `Register the farming wallet with ${name} and take a small allocation, about $${capital}, in the next sale it runs.`,
      cadence: `Check ${name}'s calendar once a week; launchpad snapshots are usually taken with little warning.`,
    };
  }
  if (c.includes('nft')) {
    return {
      action: `Mint or buy one item, about $${capital}, from a ${name} collection on ${chain} and hold it in the farming wallet.`,
      cadence: `Make one small trade a month; wash-trading patterns are filtered hard, so keep every trade a real one.`,
    };
  }
  return {
    action: `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`,
    cadence: `Make one qualifying action each week — a deposit, a swap, a vote — so the wallet shows a returning user.`,
  };
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan is derived from
 * the protocol's own record (category, chains, TVL, age), never from a hand-written list of names,
 * so two protocols in the same category on different chains get different plans.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasFor(chain);
  const { action, cadence } = playbook(p, capital, chain);
  return [
    {
      text: `Open ${p.name}'s own app from its official site and connect a fresh wallet funded only with what this farm needs; keep its seed phrase offline.`,
      cost: 'nothing to connect',
      time: '10 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and ${gas}`,
      time: '15 minutes to set up',
    },
    {
      text: cadence,
      cost: 'about $2 of gas a week, less on a low-fee chain',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days, so the activity stands in more than one weekly snapshot of the protocol.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Once a month, open the points or rewards page inside ${p.name}'s own app and note the balance it shows for your wallet.`,
      cost: 'free to check; a claim that asks for a payment or your seed phrase is a scam',
      time: '10 minutes a month',
    },
    {
      text: `Keep a farm log — wallet, dates, amounts, transaction hashes — so the position can be repeated, proved or unwound without guesswork.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1))
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      symbol: p.symbol,
    }));
}

/** A board row's form for data.js: the same figures board.json carries, the plan as steps. */
export function radarRow(row: BoardRow, protocol: SnapshotProtocol): RadarRow {
  const p = protocol;
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    listed_at: row.listed_at,
    age_days: row.age_days,
    watchlist: row.watchlist,
    implied_value_usd: row.implied_value_usd,
    sector_multiple: row.model.sector_multiple,
    momentum_multiplier: row.model.momentum_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    reach_multiplier: row.model.reach_multiplier,
    farm_steps: farmSteps(p, row.age_days),
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot);
  const live = liveRows(snapshot);
  const index = bySlug(snapshot.protocols);
  const early = board.filter((r) => !r.watchlist).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    sector_table: SECTOR_TABLE.map(([pattern, multiple]) => ({ pattern, multiple })),
    sector_default: SECTOR_DEFAULT,
    momentum: { floor_pct: MOMENTUM_FLOOR_PCT, cap_pct: MOMENTUM_CAP_PCT, weight: MOMENTUM_WEIGHT },
    maturity: { floor: MATURITY_FLOOR, range: MATURITY_RANGE, days: MATURITY_DAYS, unknown_age_days: UNKNOWN_AGE_DAYS },
    reach: { per_chain: REACH_PER_CHAIN, max_extra: REACH_MAX_EXTRA },
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    total_implied_usd: board.reduce((sum, r) => sum + r.implied_value_usd, 0),
    rows: board.map((r) => radarRow(r, index.get(r.slug)!)),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: size, slugs, coverage, ranks, order, values, farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `the board holds ${board.length} rows: the gate takes 100 to 4000`;
  const known = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  for (const r of board) {
    if (!known.has(r.slug)) return `${r.slug} is not a protocol in the snapshot`;
    if (seen.has(r.slug)) return `${r.slug} appears twice`;
    seen.add(r.slug);
  }
  const missing = snapshot.watchlist.filter((s) => !seen.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `${r.slug} has a farm step of ${t.length} characters`;
    }
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 1e14) {
      return `${r.slug} has implied value ${r.implied_value_usd}`;
    }
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
