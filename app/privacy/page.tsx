import { Header } from "@/components/ui/header";
import { Footer } from "@/components/ui/footer";

export default function PrivacyPage() {
  return (
    <div className="flex flex-col min-h-screen font-sans bg-background">
      <Header />
      <main className="flex-1 w-full max-w-3xl px-6 py-12 mx-auto">
        <h1 className="text-4xl font-black tracking-tighter mb-8">
          Privacy Policy
        </h1>

        <div className="space-y-8 text-muted-foreground leading-relaxed">
          <section>
            <h2 className="text-xl font-bold text-foreground mb-3">
              Information We Collect
            </h2>
            <p>
              We collect information you provide directly, such as your
              username, email address, and game reviews. We also automatically
              collect device information and usage data via cookies to improve
              site performance.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-bold text-foreground mb-3">
              How We Use Your Data
            </h2>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                To provide personalized game recommendations based on your
                reviews.
              </li>
              <li>
                To maintain the integrity of our community-driven database.
              </li>
              <li>To prevent spam and abuse through rate-limiting.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-bold text-foreground mb-3">
              Your Rights
            </h2>
            <p>
              You have the right to access, update, or delete your personal data
              at any time through your profile settings.
            </p>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}
