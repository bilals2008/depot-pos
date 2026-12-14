import { useEffect, useState } from "react";
import { fallbackRelease, fetchLatestRelease } from "@/lib/release";

export function useRelease() {
  const [release, setRelease] = useState(fallbackRelease);
  const [live, setLive] = useState(false);

  useEffect(() => {
    let cancelled = false;

    fetchLatestRelease()
      .then((data) => {
        if (cancelled) return;
        setRelease(data);
        setLive(true);
      })
      .catch(() => {
        /* keeps the fallback: the link still opens the release page */
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return { release, live };
}
