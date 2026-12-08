import { notFound } from "next/navigation";
import { getGameDetails } from "@/lib/game-queries";
import type { Game } from "@/lib/types";
import { GameDetailsClient } from "./game-details-client";

// Each game page is rendered on its first visit and then served from the
// static cache. Reviews, approvals and accepted edits invalidate it.
export const revalidate = 3600;

export function generateStaticParams() {
  return [];
}

export default async function GameDetailsPage(props: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await props.params;
  const game = await getGameDetails(slug);

  if (!game) notFound();

  // Keyed by slug so per-game state resets when moving between games.
  return (
    <GameDetailsClient
      key={slug}
      slug={slug}
      game={game as unknown as Game}
    />
  );
}
