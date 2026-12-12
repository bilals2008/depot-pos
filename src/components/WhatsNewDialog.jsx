import { useEffect, useState } from "react";
import { Megaphone } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  hasUsedTheAppBefore,
  loadSeenVersion,
  saveSeenVersion,
  whatsNewStartupDecision,
} from "@/lib/whats-new";
import { APP_VERSION, dueReleaseFor, whatsNewFor } from "@/lib/whats-new-content";

/** Other parts of the app ask for the notes with this one event. */
export const WHATS_NEW_EVENT = "orion:whats-new";

/** The What's New window: once after an update, and any time from Settings. */
const WhatsNewDialog = () => {
  const [open, setOpen] = useState(false);
  const [release, setRelease] = useState(null);

  const show = (notes) => {
    const picked = notes ?? whatsNewFor(APP_VERSION);
    if (!picked) {
      return;
    }
    setRelease(picked);
    setOpen(true);
    if (APP_VERSION && picked.version === APP_VERSION) {
      saveSeenVersion(APP_VERSION);
    }
  };

  // One automatic offer per new version. A first install only records the
  // starting point; a machine with saved choices gets this release's notes.
  useEffect(() => {
    if (!APP_VERSION) {
      return;
    }
    const decision = whatsNewStartupDecision(
      APP_VERSION,
      loadSeenVersion(),
      hasUsedTheAppBefore(),
    );
    if (decision === "baseline") {
      saveSeenVersion(APP_VERSION);
      return;
    }
    if (decision !== "show") {
      return;
    }
    const notes = dueReleaseFor(APP_VERSION);
    if (!notes) {
      saveSeenVersion(APP_VERSION);
      return;
    }
    const timer = setTimeout(() => show(notes), 600);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const handler = () => show();
    window.addEventListener(WHATS_NEW_EVENT, handler);
    return () => window.removeEventListener(WHATS_NEW_EVENT, handler);
  }, []);

  if (!release) {
    return null;
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-lg gap-0 p-0">
        <DialogHeader className="border-b border-border px-6 py-5">
          <DialogTitle className="flex items-center gap-2 text-base">
            <Megaphone className="h-4 w-4 text-primary" />
            What&apos;s new in {release.version}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {release.date ? `Released ${release.date}` : "The latest changes"}
          </DialogDescription>
        </DialogHeader>
        <ScrollArea className="max-h-[60vh]">
          <div className="space-y-5 px-6 py-5">
            {release.intro.map((line) => (
              <p key={line} className="text-sm text-foreground">
                {line}
              </p>
            ))}
            {release.sections.map((section, index) => (
              <div key={section.title ?? index} className="space-y-2">
                {section.title && (
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {section.title}
                  </h3>
                )}
                <ul className="space-y-1.5">
                  {section.items.map((item) => (
                    <li key={item} className="flex gap-2 text-sm text-foreground">
                      <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </ScrollArea>
        <div className="flex justify-end border-t border-border px-6 py-4">
          <Button onClick={() => setOpen(false)} size="sm">
            Got it
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default WhatsNewDialog;
