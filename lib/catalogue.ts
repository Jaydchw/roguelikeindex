import { db } from '@/lib/db';
import { games, gamesToTags, tags } from '@/lib/schema';
import { asc, eq, sql } from 'drizzle-orm';

/**
 * In-memory copy of every game's "card" data plus the columns used for
 * filtering and sorting.
 *
 * The whole table is small (about a thousand rows), so instead of paying
 * several database round trips for every search / filter / page request we
 * load it once per server instance and answer those requests from memory.
 * The copy is refreshed in the background once it is older than FRESH_MS and
 * is dropped immediately when a mutation calls invalidateCatalogue().
 */

export interface CatalogueGame {
  id: string;
  slug: string;
  title: string;
  description: string;
  subgenre: string;
  combatType: string;
  narrativePresence: string;
  avgRunLength: string;
  difficulty: number | null;
  rngReliance: number | null;
  userFriendliness: number | null;
  complexity: number | null;
  synergyDepth: number | null;
  replayability: number | null;
  metaProgression: boolean;
  steamDeckVerified: boolean;
  rating: number;
  releaseDate: string | null;
  steamAppId: string | null;
  status: string;
  /** Every tag on the game, ordered by tag id. */
  tagNames: string[];
  /** SQLite rowid, used as a stable tiebreaker when sorting. */
  rowid: number;
  /** ASCII-lowercased copies for LIKE-style matching. */
  titleLower: string;
  descriptionLower: string;
}

export interface Catalogue {
  games: CatalogueGame[];
  byId: Map<string, CatalogueGame>;
  bySlug: Map<string, CatalogueGame>;
}

interface CatalogueState {
  data: Catalogue | null;
  loadedAt: number;
  /** Bumped by invalidateCatalogue(). */
  version: number;
  /** The version that was current when `data` started loading. */
  dataVersion: number;
  pending: Promise<Catalogue> | null;
}

const FRESH_MS = 60_000;
const MAX_STALE_MS = 10 * 60_000;

const globalStore = globalThis as unknown as { __gameCatalogue?: CatalogueState };
const state: CatalogueState = (globalStore.__gameCatalogue ??= {
  data: null,
  loadedAt: 0,
  version: 0,
  dataVersion: -1,
  pending: null,
});

/** SQLite's LIKE only folds ASCII letters, so mirror that instead of toLowerCase(). */
export function asciiLower(value: string): string {
  return value.replace(/[A-Z]/g, (c) => c.toLowerCase());
}

async function loadCatalogue(): Promise<Catalogue> {
  const [gameRows, tagRows] = await Promise.all([
    db
      .select({
        id: games.id,
        slug: games.slug,
        title: games.title,
        description: games.description,
        subgenre: games.subgenre,
        combatType: games.combatType,
        narrativePresence: games.narrativePresence,
        avgRunLength: games.avgRunLength,
        difficulty: games.difficulty,
        rngReliance: games.rngReliance,
        userFriendliness: games.userFriendliness,
        complexity: games.complexity,
        synergyDepth: games.synergyDepth,
        replayability: games.replayability,
        metaProgression: games.metaProgression,
        steamDeckVerified: games.steamDeckVerified,
        rating: games.rating,
        releaseDate: games.releaseDate,
        steamAppId: games.steamAppId,
        status: games.status,
        rowid: sql<number>`${games}.rowid`,
      })
      .from(games),
    db
      .select({ gameId: gamesToTags.gameId, name: tags.name })
      .from(gamesToTags)
      .innerJoin(tags, eq(gamesToTags.tagId, tags.id))
      .orderBy(asc(gamesToTags.gameId), asc(gamesToTags.tagId)),
  ]);

  const tagsByGame = new Map<string, string[]>();
  for (const row of tagRows) {
    const list = tagsByGame.get(row.gameId);
    if (list) list.push(row.name);
    else tagsByGame.set(row.gameId, [row.name]);
  }

  const list: CatalogueGame[] = gameRows.map((g) => ({
    ...g,
    tagNames: tagsByGame.get(g.id) ?? [],
    titleLower: asciiLower(g.title),
    descriptionLower: asciiLower(g.description),
  }));

  return {
    games: list,
    byId: new Map(list.map((g) => [g.id, g])),
    bySlug: new Map(list.map((g) => [g.slug, g])),
  };
}

function refresh(): Promise<Catalogue> {
  if (!state.pending) {
    const version = state.version;
    state.pending = loadCatalogue()
      .then((data) => {
        state.data = data;
        state.loadedAt = Date.now();
        state.dataVersion = version;
        return data;
      })
      .finally(() => {
        state.pending = null;
      });
  }
  return state.pending;
}

export async function getCatalogue(): Promise<Catalogue> {
  if (state.data && state.dataVersion === state.version) {
    const age = Date.now() - state.loadedAt;
    if (age < FRESH_MS) return state.data;
    if (age < MAX_STALE_MS) {
      // Serve what we have and refresh behind the request.
      refresh().catch((e) => console.error('Catalogue refresh failed', e));
      return state.data;
    }
  }

  try {
    // A load that began before an invalidation may be in flight, so retry once
    // to make sure the caller sees data loaded after the latest change.
    let data = await refresh();
    if (state.dataVersion !== state.version) data = await refresh();
    return data;
  } catch (e) {
    // A failed refresh should not take the site down while we still hold data.
    if (state.data) {
      console.error('Catalogue refresh failed, serving stale data', e);
      return state.data;
    }
    throw e;
  }
}

/** Call after anything that changes games, their tags or their ratings. */
export function invalidateCatalogue() {
  state.version++;
}

// ---------------------------------------------------------------------------
// Filtering / sorting, mirroring the SQL the list endpoints used to run.
// ---------------------------------------------------------------------------

export interface GameFilterParams {
  /** Raw search text (already sanitised); `%` and `_` behave as in SQL LIKE. */
  search?: string | null;
  /** Also match the search text against the description. */
  searchDescription?: boolean;
  tags?: string[];
  combat?: string[];
  narrative?: string[];
  minRating?: number | null;
  complexity?: number | null;
  difficulty?: number | null;
  replayability?: number | null;
  synergy?: number | null;
  rng?: number | null;
  friendliness?: number | null;
  meta?: boolean;
  deck?: boolean;
}

function likeMatcher(search: string): (value: string) => boolean {
  const needle = asciiLower(search);
  if (!/[%_]/.test(needle)) return (value) => value.includes(needle);

  const body = needle
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/%/g, '[\\s\\S]*')
    .replace(/_/g, '[\\s\\S]');
  const pattern = new RegExp(body, 'u');
  return (value) => pattern.test(value);
}

export function filterGames(source: CatalogueGame[], f: GameFilterParams): CatalogueGame[] {
  const predicates: ((g: CatalogueGame) => boolean)[] = [];

  if (f.search) {
    const matches = likeMatcher(f.search);
    predicates.push(
      f.searchDescription
        ? (g) => matches(g.titleLower) || matches(g.descriptionLower)
        : (g) => matches(g.titleLower),
    );
  }

  if (f.tags && f.tags.length > 0) {
    const wanted = new Set(f.tags);
    predicates.push((g) => g.tagNames.some((t) => wanted.has(t)));
  }

  if (f.combat && f.combat.length > 0) {
    const wanted = new Set(f.combat);
    predicates.push((g) => wanted.has(g.combatType));
  }

  if (f.narrative && f.narrative.length > 0) {
    const wanted = new Set(f.narrative);
    predicates.push((g) => wanted.has(g.narrativePresence));
  }

  if (f.minRating != null) {
    const min = f.minRating;
    predicates.push((g) => g.rating >= min);
  }

  const stat = (min: number | null | undefined, pick: (g: CatalogueGame) => number | null) => {
    if (min == null) return;
    predicates.push((g) => {
      const value = pick(g);
      return value !== null && value >= min;
    });
  };
  stat(f.complexity, (g) => g.complexity);
  stat(f.difficulty, (g) => g.difficulty);
  stat(f.replayability, (g) => g.replayability);
  stat(f.synergy, (g) => g.synergyDepth);
  stat(f.rng, (g) => g.rngReliance);
  stat(f.friendliness, (g) => g.userFriendliness);

  if (f.meta) predicates.push((g) => g.metaProgression);
  if (f.deck) predicates.push((g) => g.steamDeckVerified);

  if (predicates.length === 0) return source;
  return source.filter((g) => predicates.every((p) => p(g)));
}

export type GameSort = 'rating' | 'newest' | 'alphabetical' | 'complexity';

// NULLs sort last when descending, as they do in SQLite.
const descNumber = (a: number | null, b: number | null) =>
  a === b ? 0 : a === null ? 1 : b === null ? -1 : b - a;
const descText = (a: string | null, b: string | null) =>
  a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? 1 : -1;

export function sortGames(source: CatalogueGame[], sort: GameSort): CatalogueGame[] {
  let primary: (a: CatalogueGame, b: CatalogueGame) => number;
  switch (sort) {
    case 'newest':
      primary = (a, b) => descText(a.releaseDate, b.releaseDate);
      break;
    case 'alphabetical':
      primary = (a, b) => (a.title === b.title ? 0 : a.title < b.title ? -1 : 1);
      break;
    case 'complexity':
      primary = (a, b) => descNumber(a.complexity, b.complexity);
      break;
    default:
      primary = (a, b) => descNumber(a.rating, b.rating);
  }
  // Ties fall back to insertion order (rowid), which is what the SQL sort
  // produced, and keeps pagination stable when many games share a value.
  return [...source].sort((a, b) => primary(a, b) || a.rowid - b.rowid);
}

/** Parses a 0..max numeric query param the way the SQL filters did. */
export function parseBoundedNumber(param: string | null, max: number): number | null {
  const num = parseFloat(param || '');
  return !isNaN(num) && num >= 0 && num <= max ? num : null;
}

/** The shape the game list endpoints and <GameCard> use. */
export function toGameCard(g: CatalogueGame) {
  return {
    id: g.id,
    slug: g.slug,
    title: g.title,
    description: g.description,
    combatType: g.combatType,
    narrativePresence: g.narrativePresence,
    avgRunLength: g.avgRunLength,
    difficulty: g.difficulty,
    rating: g.rating,
    steamAppId: g.steamAppId,
    steamDeckVerified: g.steamDeckVerified,
    status: g.status,
    tags: g.tagNames.slice(0, 3).map((name) => ({ name })),
  };
}

export async function getGamesPage(page: number, limit: number, sort: GameSort, filters: GameFilterParams) {
  const catalogue = await getCatalogue();
  const matched = sortGames(filterGames(catalogue.games, filters), sort);
  const offset = (page - 1) * limit;
  const slice = matched.slice(offset, offset + limit);

  // An empty page reports a total of 0, as the SQL version did.
  return {
    games: slice.map(toGameCard),
    total: slice.length === 0 ? 0 : matched.length,
  };
}
