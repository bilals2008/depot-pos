import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { Hero } from "@/components/sections/hero";
import { Showcase } from "@/components/sections/showcase";
import { Features } from "@/components/sections/features";
import { Install } from "@/components/sections/install";

export function HomePage({ release }) {
  return (
    <>
      <a
        href="#screens"
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <Header />
      <main>
        <Hero release={release} />
        <Showcase />
        <Features />
        <Install release={release} />
      </main>
      <Footer />
    </>
  );
}
