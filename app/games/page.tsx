import { getCachedHomepageGames, getCachedTags } from "@/lib/game-queries";
import type { Game, Tag } from "@/lib/types";
import { GamesClient } from "./games-client";

// The default view is rendered on the server and cached, so the list and the
// filter sidebar are in the HTML instead of being fetched after hydration.
export const revalidate = 60;

export default async function GamesPage() {
  const [gamesPage, tags] = await Promise.all([
    getCachedHomepageGames().catch(() => ({ games: [], total: 0 })),
    getCachedTags().catch(() => []),
  ]);

  return (
    <GamesClient
      initialGames={gamesPage.games as unknown as Game[]}
      initialTotal={gamesPage.total}
      initialTags={tags as Tag[]}
    />
  );
}
