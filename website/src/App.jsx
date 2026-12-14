import { useEffect } from "react";
import { HomePage } from "@/pages/home";
import { DownloadPage } from "@/pages/download";
import { useRelease } from "@/lib/use-release";
import { site } from "@/lib/site";

export function App() {
  const { release } = useRelease();
  const path = window.location.pathname.replace(/\/+$/, "");
  const isDownload = path === "/download";

  useEffect(() => {
    document.title = isDownload
      ? `Download for Windows · ${site.name}`
      : `${site.name} · ${site.description}`;
  }, [isDownload]);

  return isDownload ? (
    <DownloadPage release={release} />
  ) : (
    <HomePage release={release} />
  );
}
