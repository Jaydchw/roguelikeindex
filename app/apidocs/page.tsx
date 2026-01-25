import { Header } from "@/components/ui/header";
import { Footer } from "@/components/ui/footer";
import { CodeIcon } from "@phosphor-icons/react/dist/ssr";

export default function ApiDocsPage() {
  return (
    <div className="flex flex-col min-h-screen font-sans bg-background">
      <Header />
      <main className="flex-1 w-full max-w-4xl px-6 py-12 mx-auto">
        <div className="flex items-center gap-4 mb-8">
          <CodeIcon size={40} className="text-primary" />
          <h1 className="text-4xl font-black tracking-tighter">
            API Documentation
          </h1>
        </div>

        <div className="space-y-12">
          <section>
            <h2 className="text-2xl font-bold mb-4">Endpoints</h2>
            <div className="space-y-4">
              <div className="p-4 bg-secondary/20 rounded-xl border border-border/40">
                <div className="flex gap-3 items-center mb-2">
                  <span className="px-2 py-1 bg-green-500/20 text-green-500 text-xs font-bold rounded">
                    GET
                  </span>
                  <code className="text-sm">/api/games</code>
                </div>
                <p className="text-sm text-muted-foreground">
                  List all games with optional filtering parameters.
                </p>
              </div>

              <div className="p-4 bg-secondary/20 rounded-xl border border-border/40">
                <div className="flex gap-3 items-center mb-2">
                  <span className="px-2 py-1 bg-green-500/20 text-green-500 text-xs font-bold rounded">
                    GET
                  </span>
                  <code className="text-sm">/api/games/[slug]</code>
                </div>
                <p className="text-sm text-muted-foreground">
                  Fetch detailed information for a specific game.
                </p>
              </div>
            </div>
          </section>

          <section>
            <h2 className="text-2xl font-bold mb-4">Authentication</h2>
            <p className="text-muted-foreground mb-4">
              Most endpoints are public. Write actions require a session token.
            </p>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}
