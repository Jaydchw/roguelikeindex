import { Header } from "@/components/ui/header";
import { Footer } from "@/components/ui/footer";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="flex flex-col min-h-screen font-sans bg-background">
      <Header />
      <div className="relative w-full overflow-hidden h-100 md:h-125 bg-black/90">
        <Skeleton className="w-full h-full opacity-10" />
      </div>
      <main className="flex-1 w-full px-6 py-4 mx-auto max-w-7xl">
        <Skeleton className="w-full h-96" />
      </main>
      <Footer />
    </div>
  );
}
