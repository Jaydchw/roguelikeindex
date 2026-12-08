"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { Header } from "@/components/ui/header";
import { Footer } from "@/components/ui/footer";
import { useAuth } from "@/components/auth-provider";
import {
  MagnifyingGlassIcon,
  SortAscendingIcon,
  PlusIcon,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Game, Tag } from "@/lib/types";
import { GameCard } from "@/components/games/game-card";
import { GameFilters } from "@/components/games/game-filters";
import { AddGameModal } from "@/components/games/add-game-modal";

const PAGE_SIZE = 10;

/** Returns `value` after it has stopped changing for `delay` ms. */
function useDebouncedValue<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

interface GamesClientProps {
  /** First page of the default view, rendered on the server. */
  initialGames: Game[];
  initialTotal: number;
  initialTags: Tag[];
}

export function GamesClient({
  initialGames,
  initialTotal,
  initialTags,
}: GamesClientProps) {
  const { requireAuth } = useAuth();
  const hasInitialData = initialGames.length > 0;

  const [games, setGames] = useState<Game[]>(initialGames);
  const [totalGames, setTotalGames] = useState(initialTotal);
  const [availableTags, setAvailableTags] = useState<Tag[]>(initialTags);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  const [loading, setLoading] = useState(!hasInitialData);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [hasMore, setHasMore] = useState(
    !hasInitialData || initialGames.length >= PAGE_SIZE,
  );
  const [page, setPage] = useState(1);

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [selectedCombat, setSelectedCombat] = useState<string[]>([]);
  const [selectedNarrative, setSelectedNarrative] = useState<string[]>([]);
  const [minRating, setMinRating] = useState([0]);
  const [complexity, setComplexity] = useState([0]);
  const [difficulty, setDifficulty] = useState([0]);
  const [replayability, setReplayability] = useState([0]);
  const [synergy, setSynergy] = useState([0]);
  const [rng, setRng] = useState([0]);
  const [friendliness, setFriendliness] = useState([0]);
  const [metaProgression, setMetaProgression] = useState(false);
  const [deckVerified, setDeckVerified] = useState(false);
  const [sortBy, setSortBy] = useState("rating");

  // Tags normally arrive with the page; only fetch if the server had none.
  useEffect(() => {
    if (initialTags.length > 0) return;
    fetch("/api/tags")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) setAvailableTags(data);
      })
      .catch(console.error);
  }, [initialTags]);

  const observer = useRef<IntersectionObserver | null>(null);
  const lastGameElementRef = useCallback(
    (node: HTMLDivElement) => {
      if (loading || loadingMore) return;
      if (observer.current) observer.current.disconnect();
      observer.current = new IntersectionObserver((entries) => {
        if (entries[0].isIntersecting && hasMore) {
          setLoadingMore(true);
          setPage((prevPage) => prevPage + 1);
        }
      });
      if (node) observer.current.observe(node);
    },
    [loading, loadingMore, hasMore],
  );

  // Typing and slider drags fire many changes a second; wait for them to
  // settle before asking the server. Checkboxes and sort apply immediately.
  const debouncedSearch = useDebouncedValue(searchQuery, 200);
  const sliderValues = `${minRating[0]}|${complexity[0]}|${difficulty[0]}|${replayability[0]}|${synergy[0]}|${rng[0]}|${friendliness[0]}`;
  const debouncedSliders = useDebouncedValue(sliderValues, 150);

  // Everything except the page number, as a query string.
  const filterQuery = useMemo(() => {
    const [ratingMin, complexityMin, difficultyMin, replayMin, synergyMin, rngMin, friendlyMin] =
      debouncedSliders.split("|").map(Number);

    const params = new URLSearchParams();
    params.append("limit", String(PAGE_SIZE));
    params.append("sort", sortBy);

    if (debouncedSearch) params.append("search", debouncedSearch);
    if (selectedTags.length) params.append("tags", selectedTags.join(","));
    if (selectedCombat.length) params.append("combat", selectedCombat.join(","));
    if (selectedNarrative.length)
      params.append("narrative", selectedNarrative.join(","));
    if (ratingMin > 0) params.append("rating", ratingMin.toString());
    if (complexityMin > 0) params.append("complexity", complexityMin.toString());
    if (difficultyMin > 0) params.append("difficulty", difficultyMin.toString());
    if (replayMin > 0) params.append("replayability", replayMin.toString());
    if (synergyMin > 0) params.append("synergy", synergyMin.toString());
    if (rngMin > 0) params.append("rng", rngMin.toString());
    if (friendlyMin > 0) params.append("friendliness", friendlyMin.toString());
    if (metaProgression) params.append("meta", "true");
    if (deckVerified) params.append("deck", "true");

    return params.toString();
  }, [
    sortBy,
    debouncedSearch,
    selectedTags,
    selectedCombat,
    selectedNarrative,
    debouncedSliders,
    metaProgression,
    deckVerified,
  ]);

  // A filter change always starts again from page 1. Resetting during render
  // (rather than in an effect) means the fetch below never sees the new
  // filters paired with an old page number.
  const [pageQuery, setPageQuery] = useState(filterQuery);
  if (pageQuery !== filterQuery) {
    setPageQuery(filterQuery);
    setPage(1);
    setLoading(true);
    setLoadingMore(false);
    setHasMore(true);
  }

  // The server already rendered page 1 of the default view.
  const skipFirstFetch = useRef(hasInitialData);

  useEffect(() => {
    if (pageQuery !== filterQuery) return;
    if (skipFirstFetch.current) {
      skipFirstFetch.current = false;
      return;
    }

    // Ignore the response if the filters or page change before it arrives.
    let cancelled = false;
    const isReset = page === 1;

    fetch(`/api/games?page=${page}&${filterQuery}`)
      .then((res) => {
        if (!res.ok) throw new Error("Failed to fetch games");
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        const newGames: Game[] = data.games || [];

        setError("");
        if (isReset) setTotalGames(data.total || 0);
        if (newGames.length < PAGE_SIZE) setHasMore(false);

        setGames((prev) => {
          const combined = isReset ? newGames : [...prev, ...newGames];
          const seen = new Set<string>();
          return combined.filter((game) => {
            if (seen.has(game.id)) return false;
            seen.add(game.id);
            return true;
          });
        });
      })
      .catch(() => {
        if (!cancelled) setError("Could not load games.");
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
          setLoadingMore(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [filterQuery, pageQuery, page]);

  const handleTagToggle = (tag: string) =>
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );

  const handleCombatToggle = (type: string) =>
    setSelectedCombat((prev) =>
      prev.includes(type) ? prev.filter((g) => g !== type) : [...prev, type],
    );
  const handleNarrativeToggle = (type: string) =>
    setSelectedNarrative((prev) =>
      prev.includes(type) ? prev.filter((g) => g !== type) : [...prev, type],
    );

  const clearFilters = () => {
    setSelectedTags([]);
    setSelectedCombat([]);
    setSelectedNarrative([]);
    setMinRating([0]);
    setComplexity([0]);
    setDifficulty([0]);
    setReplayability([0]);
    setSynergy([0]);
    setRng([0]);
    setFriendliness([0]);
    setMetaProgression(false);
    setDeckVerified(false);
    setSearchQuery("");
  };

  const hasActiveFilters =
    selectedTags.length > 0 ||
    selectedCombat.length > 0 ||
    selectedNarrative.length > 0 ||
    minRating[0] > 0 ||
    complexity[0] > 0 ||
    difficulty[0] > 0 ||
    replayability[0] > 0 ||
    synergy[0] > 0 ||
    rng[0] > 0 ||
    friendliness[0] > 0 ||
    metaProgression ||
    deckVerified ||
    searchQuery.length > 0;

  return (
    <div className="flex flex-col min-h-screen font-sans bg-background text-foreground">
      <Header />
      <main className="flex flex-col flex-1 w-full px-6 py-8 mx-auto max-w-7xl">
        <div className="w-full max-w-3xl mx-auto mb-12 space-y-4 text-center">
          <h2 className="text-4xl font-black tracking-tighter">
            Discover Your Next Run
          </h2>
          <p className="text-muted-foreground">
            Search through the comprehensive database of roguelikes and
            roguelites.
          </p>
          <div className="relative max-w-xl mx-auto group">
            <MagnifyingGlassIcon
              size={20}
              className="absolute transition-colors -translate-y-1/2 left-4 top-1/2 text-muted-foreground group-focus-within:text-primary"
            />
            <Input
              placeholder="Search by title..."
              className="h-12 text-base transition-all border-transparent rounded-full shadow-sm pl-11 bg-secondary/30 focus-visible:ring-1 focus-visible:ring-primary hover:bg-secondary/50 focus-visible:bg-background"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>
        <div className="flex flex-col gap-12 lg:flex-row">
          <aside className="w-full lg:w-72 shrink-0">
            {availableTags.length === 0 ? (
              <div className="pr-2 space-y-8">
                <div className="flex items-center justify-between">
                  <Skeleton className="w-20 h-4" />
                </div>
                <div className="space-y-3">
                  <Skeleton className="w-16 h-4" />
                  <div className="flex flex-wrap gap-2">
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                      <Skeleton key={i} className="w-20 rounded-md h-7" />
                    ))}
                  </div>
                </div>
                <Separator />
                <div className="space-y-3">
                  <Skeleton className="w-24 h-4" />
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="flex items-center gap-2">
                      <Skeleton className="w-4 h-4" />
                      <Skeleton className="w-24 h-4" />
                    </div>
                  ))}
                </div>
                <Separator />
                <div className="space-y-4">
                  <Skeleton className="w-32 h-4" />
                  <Skeleton className="w-full h-12" />
                </div>
              </div>
            ) : (
              <GameFilters
                availableTags={availableTags}
                selectedTags={selectedTags}
                selectedCombat={selectedCombat}
                selectedNarrative={selectedNarrative}
                minRating={minRating}
                complexity={complexity}
                difficulty={difficulty}
                replayability={replayability}
                synergy={synergy}
                rng={rng}
                friendliness={friendliness}
                metaProgression={metaProgression}
                deckVerified={deckVerified}
                hasActiveFilters={hasActiveFilters}
                onTagToggle={handleTagToggle}
                onCombatToggle={handleCombatToggle}
                onNarrativeToggle={handleNarrativeToggle}
                onMinRatingChange={setMinRating}
                onComplexityChange={setComplexity}
                onDifficultyChange={setDifficulty}
                onReplayabilityChange={setReplayability}
                onSynergyChange={setSynergy}
                onRngChange={setRng}
                onFriendlinessChange={setFriendliness}
                onMetaProgressionChange={setMetaProgression}
                onDeckVerifiedChange={setDeckVerified}
                onClearFilters={clearFilters}
              />
            )}
          </aside>
          <section className="flex-1 space-y-6">
            <div className="sticky z-20 flex flex-col items-start justify-between gap-4 py-2 sm:flex-row sm:items-center bg-background/50 backdrop-blur-sm top-16 lg:static">
              <div className="text-sm font-medium text-muted-foreground">
                {loading && totalGames === 0 ? (
                  <Skeleton className="w-32 h-5" />
                ) : (
                  <>
                    <span className="font-bold text-foreground">
                      {totalGames}
                    </span>{" "}
                    Games Found
                  </>
                )}
              </div>
              <div className="flex items-center gap-4">
                <Button
                  onClick={() => requireAuth(() => setIsAddModalOpen(true))}
                  className="gap-2 rounded-full font-semibold shadow-md shadow-primary/10 cursor-pointer"
                >
                  <PlusIcon weight="bold" /> Add Game
                </Button>
                <div className="flex items-center gap-2">
                  <Label className="mr-1 text-xs text-muted-foreground">
                    Sort by:
                  </Label>
                  <Select value={sortBy} onValueChange={setSortBy}>
                    <SelectTrigger className="text-sm cursor-pointer w-45 h-9">
                      <SortAscendingIcon size={16} className="mr-2" />
                      <SelectValue placeholder="Sort by" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="rating" className="cursor-pointer">
                        Highest Rating
                      </SelectItem>
                      <SelectItem value="newest" className="cursor-pointer">
                        Newest Added
                      </SelectItem>
                      <SelectItem
                        value="alphabetical"
                        className="cursor-pointer"
                      >
                        Alphabetical
                      </SelectItem>
                      <SelectItem value="complexity" className="cursor-pointer">
                        Highest Complexity
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
            <div className="flex flex-col gap-6">
              {error && (
                <div className="py-20 text-center text-red-500">{error}</div>
              )}

              {games.map((game, index) => (
                <div
                  key={game.id}
                  ref={index === games.length - 1 ? lastGameElementRef : null}
                  className={
                    loading ? "opacity-60 transition-opacity" : undefined
                  }
                >
                  <GameCard game={game} priority={index < 4} />
                  <Separator className="opacity-50 last:hidden" />
                </div>
              ))}

              {(loadingMore || (loading && games.length === 0)) && (
                <div className="mt-2 space-y-8">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <div key={i} className="flex flex-col gap-6 sm:flex-row">
                      <Skeleton className="w-full h-40 rounded-lg sm:w-70 shrink-0" />
                      <div className="flex-1 py-1 space-y-4">
                        <div className="space-y-2">
                          <div className="flex items-start justify-between">
                            <Skeleton className="w-2/3 h-8" />
                            <Skeleton className="w-12 h-6" />
                          </div>
                          <Skeleton className="w-full h-4" />
                          <Skeleton className="w-5/6 h-4" />
                        </div>
                        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                          <div className="flex gap-4">
                            <Skeleton className="w-16 h-4" />
                            <Skeleton className="w-16 h-4" />
                            <Skeleton className="w-16 h-4" />
                          </div>
                          <Skeleton className="w-24 h-4" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {!loading && !error && games.length === 0 && (
                <div className="py-24 text-center border border-dashed text-muted-foreground bg-secondary/5 rounded-xl border-border/60">
                  <div className="flex flex-col items-center gap-2">
                    <MagnifyingGlassIcon size={32} className="opacity-20" />
                    <p className="text-lg font-medium">No games found</p>
                    <Button
                      variant="link"
                      onClick={clearFilters}
                      className="mt-2 cursor-pointer text-primary"
                    >
                      Clear all filters
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      </main>
      <Footer />
      <AddGameModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
      />
    </div>
  );
}
