import { getAutomaticLists, getUserLists } from "@/lib/list-queries";
import { ListsClient, type GameList } from "./lists-client";

// Rendered on the server with the signed-out view of both carousels and
// cached; signed-in visitors get their saved / rated state layered on top.
export const revalidate = 60;

export default async function ListsPage() {
  const [autoLists, userLists] = await Promise.all([
    getAutomaticLists(null).catch(() => null),
    getUserLists(1, 15, null).catch(() => null),
  ]);

  return (
    <ListsClient
      initialAutoLists={autoLists as GameList[] | null}
      initialUserLists={userLists as GameList[] | null}
    />
  );
}
