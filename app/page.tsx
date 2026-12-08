import Link from "next/link";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import {
  GameControllerIcon,
  ArrowRightIcon,
} from "@phosphor-icons/react/dist/ssr";
import { Header } from "@/components/ui/header";
import { getTotalGames } from "@/lib/game-queries";
import gridManifest from "@/public/game-images/grid-manifest.json";

// Rendered on the server and cached: the page arrives with the artwork grid
// and game count already in the HTML instead of fetching them after load.
export const revalidate = 3600;

interface GridGame {
  id: string;
  slug: string;
  image: string | null;
}

function loadGridGames(): GridGame[] {
  // The manifest has been both a bare array and an object with a games array.
  const manifest = gridManifest as unknown;
  if (Array.isArray(manifest)) return manifest as GridGame[];
  const games = (manifest as { games?: unknown } | null)?.games;
  return Array.isArray(games) ? (games as GridGame[]) : [];
}

function Column({
  items,
  duration,
  className = "",
}: {
  items: GridGame[];
  duration: string;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-col gap-4 animate-marquee ${className}`}
      style={{ animationDuration: duration }}
    >
      {[...items, ...items].map((game, i) => (
        <div
          key={`${game.id}-${i}`}
          className="relative w-full overflow-hidden border rounded-lg shadow-lg aspect-video bg-zinc-500 border-white/5 shrink-0"
        >
          {game.image ? (
            <Image
              src={game.image}
              alt="Game"
              fill
              className="object-cover transition-opacity duration-500 opacity-80 hover:opacity-100"
              sizes="20vw"
              unoptimized
            />
          ) : (
            <div className="flex items-center justify-center w-full h-full bg-zinc-800">
              <GameControllerIcon size={32} className="text-zinc-700" />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export default async function Home() {
  const games = loadGridGames();
  const totalCount = await getTotalGames().catch(() => 0);

  // Use real games if available, otherwise generate placeholders for the visual effect
  const displayGames: GridGame[] =
    games.length > 0
      ? games
      : Array.from({ length: 49 }).map((_, i) => ({
          id: `placeholder-${i}`,
          slug: "",
          image: null,
        }));

  // Split games into 7 columns for desktop coverage
  const chunks: GridGame[][] = [];
  const chunkSize = Math.ceil(displayGames.length / 7);
  for (let i = 0; i < displayGames.length; i += chunkSize) {
    chunks.push(displayGames.slice(i, i + chunkSize));
  }

  const columns = chunks.length > 0 ? chunks : [[], [], [], [], [], [], []];

  return (
    <div className="relative flex flex-col min-h-screen overflow-hidden font-sans bg-black">
      <div className="z-50">
        <Header />
      </div>

      {/* Background Grid */}
      <div className="absolute inset-0 z-0 pointer-events-none">
        <div className="absolute inset-0 z-10 bg-black/70" />
        <div className="absolute inset-0 z-10 bg-linear-to-b from-black via-transparent to-black" />
        <div className="absolute inset-0 z-10 bg-linear-to-r from-black via-transparent to-black" />

        <div className="grid grid-cols-3 md:grid-cols-5 lg:grid-cols-7 gap-4 h-[150%] -mt-20 opacity-90 rotate-3 scale-105 origin-center">
          <Column items={columns[0] || []} duration="45s" />
          <Column items={columns[1] || []} duration="60s" />
          <Column items={columns[2] || []} duration="50s" />
          <Column
            items={columns[3] || []}
            duration="70s"
            className="hidden md:flex"
          />
          <Column
            items={columns[4] || []}
            duration="55s"
            className="hidden md:flex"
          />
          <Column
            items={columns[5] || []}
            duration="65s"
            className="hidden lg:flex"
          />
          <Column
            items={columns[6] || []}
            duration="48s"
            className="hidden lg:flex"
          />
        </div>
      </div>

      {/* Main Content */}
      <main className="relative z-20 flex flex-col items-center justify-center flex-1 px-6 text-center">
        <div className="max-w-4xl space-y-8 duration-700 animate-in fade-in slide-in-from-bottom-8">
          <div className="space-y-4">
            <h1 className="text-6xl font-black tracking-tighter text-white md:text-8xl drop-shadow-2xl">
              Roguelike<span className="text-primary">Index</span>
            </h1>
            <p className="max-w-2xl mx-auto text-xl font-medium leading-relaxed md:text-2xl text-zinc-400">
              The centralized database for roguelike and roguelite games.
            </p>
          </div>

          <div className="flex items-center justify-center gap-2">
            <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/10 border border-white/10 text-zinc-300 text-sm font-medium backdrop-blur-sm">
              <GameControllerIcon
                weight="fill"
                className="text-primary"
                size={16}
              />
              {`Tracking ${totalCount.toLocaleString("en-US")} Games`}
            </span>
          </div>

          <div className="pt-4">
            <Button
              asChild
              size="lg"
              className="h-14 px-8 text-lg rounded-full shadow-[0_0_40px_-10px_rgba(var(--primary),0.5)] hover:shadow-[0_0_60px_-15px_rgba(var(--primary),0.6)] transition-all duration-300"
            >
              <Link href="/games">
                Explore the Database
                <ArrowRightIcon weight="bold" className="ml-2" />
              </Link>
            </Button>
          </div>
        </div>
      </main>
    </div>
  );
}
