import { Header } from "@/components/ui/header";
import { Footer } from "@/components/ui/footer";
import {
  GameControllerIcon,
  UsersIcon,
  DatabaseIcon,
} from "@phosphor-icons/react/dist/ssr";

export default function AboutPage() {
  return (
    <div className="flex flex-col min-h-screen font-sans bg-background text-foreground">
      <Header />
      <main className="flex-1 w-full max-w-4xl px-6 py-12 mx-auto">
        <h1 className="text-4xl font-black tracking-tighter mb-8">
          About RoguelikeIndex
        </h1>

        <div className="prose prose-zinc dark:prose-invert max-w-none space-y-8">
          <section className="space-y-4">
            <p className="text-xl text-muted-foreground leading-relaxed">
              RoguelikeIndex is the definitive structured database for roguelike
              and roguelite enthusiasts. Our mission is to provide a
              centralized, community-driven platform to discover, track, and
              discuss the ever-expanding world of procedurally generated
              challenges.
            </p>
          </section>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 py-8">
            <div className="flex flex-col items-center text-center p-6 bg-secondary/10 rounded-2xl">
              <DatabaseIcon size={40} className="text-primary mb-4" />
              <h3 className="font-bold mb-2">Structured Data</h3>
              <p className="text-sm text-muted-foreground">
                Deep stats on synergy, complexity, and run lengths.
              </p>
            </div>
            <div className="flex flex-col items-center text-center p-6 bg-secondary/10 rounded-2xl">
              <UsersIcon size={40} className="text-blue-500 mb-4" />
              <h3 className="font-bold mb-2">Community Driven</h3>
              <p className="text-sm text-muted-foreground">
                Submit games, suggest edits, and curate your own lists.
              </p>
            </div>
            <div className="flex flex-col items-center text-center p-6 bg-secondary/10 rounded-2xl">
              <GameControllerIcon size={40} className="text-yellow-500 mb-4" />
              <h3 className="font-bold mb-2">Smart Picks</h3>
              <p className="text-sm text-muted-foreground">
                Personalized recommendations based on your unique playstyle.
              </p>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
