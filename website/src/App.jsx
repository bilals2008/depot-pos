import { useEffect } from "react";
import { HomePage } from "@/pages/home";
import { DownloadPage } from "@/pages/download";
import { ThankYouPage } from "@/pages/thank-you";
import { useRelease } from "@/lib/use-release";
import { site } from "@/lib/site";

export function App() {
  const { release } = useRelease();
  const path = window.location.pathname.replace(/\/+$/, "");

  useEffect(() => {
    const titles = {
      "/download": `Download · ${site.name}`,
      "/thank-you": `Thank you · ${site.name}`,
    };
    document.title = titles[path] ?? `${site.name} · ${site.description}`;
  }, [path]);

  if (path === "/download") return <DownloadPage release={release} />;
  if (path === "/thank-you") return <ThankYouPage release={release} />;
  return <HomePage release={release} />;
}
