"use client";

import { useState } from "react";
import { captureClientEvent } from "../../src/integrations/analytics/client";

type ShareButtonProps = {
  label: string;
  url: string;
};

type ShareState = { kind: "idle" } | { kind: "success" | "error"; message: string };

function browserNavigator(): Navigator | undefined {
  return typeof window === "undefined" ? undefined : window.navigator;
}

function buttonVerb(): "Share" | "Copy" {
  return typeof browserNavigator()?.share === "function" ? "Share" : "Copy";
}

export function ShareButton({ label, url }: ShareButtonProps) {
  const [shareState, setShareState] = useState<ShareState>({ kind: "idle" });
  const verb = buttonVerb();

  async function share(): Promise<void> {
    captureClientEvent("invite_share_clicked");
    try {
      const browser = browserNavigator();
      if (typeof browser?.share === "function") {
        await browser.share({ title: "EventGo invitation", url });
        setShareState({ kind: "success", message: `${label} shared.` });
        return;
      }
      if (!browser?.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await browser.clipboard.writeText(url);
      setShareState({ kind: "success", message: `${label} copied.` });
    } catch {
      setShareState({ kind: "error", message: `Could not ${verb.toLowerCase()} ${label}. Copy the link manually.` });
    }
  }

  return (
    <div className="share-button-group">
      <button className="secondary-button" type="button" onClick={share}>
        {verb} {label.toLowerCase()}
      </button>
      {shareState.kind !== "idle" ? (
        <p className="share-feedback" role={shareState.kind === "error" ? "alert" : "status"}>
          {shareState.message}
        </p>
      ) : null}
    </div>
  );
}
