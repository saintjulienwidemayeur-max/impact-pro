"use client";

import { Bell, BellOff, Download } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api, ApiError, post } from "@/lib/api";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
}

const keyBytes = (key: string) =>
  Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(key.length / 4) * 4, "=")), (c) => c.charCodeAt(0));

/** « Install the app » and « notify me » for this device. */
export function AppBar() {
  const [install, setInstall] = React.useState<InstallEvent | null>(null);
  const [iosHelp, setIosHelp] = React.useState(false);
  const [state, setState] = React.useState<"unknown" | "unsupported" | "off" | "on">("unknown");

  React.useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
    setIosHelp(ios && !standalone);
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstall(e as InstallEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      setState("unsupported");
    } else {
      navigator.serviceWorker
        .register(`${BASE}/sw.js`, { scope: `${BASE}/` })
        .then((r) => r.pushManager.getSubscription())
        .then((s) => setState(s && Notification.permission === "granted" ? "on" : "off"))
        .catch(() => setState("unsupported"));
    }
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  const toggle = async () => {
    try {
      const registration = await navigator.serviceWorker.ready;
      const current = await registration.pushManager.getSubscription();
      if (state === "on" && current) {
        await post("/admin/mail/push/unsubscribe", { endpoint: current.endpoint });
        await current.unsubscribe();
        setState("off");
        return;
      }
      // Asked first: iPhone only accepts the question directly after a tap.
      if ((await Notification.requestPermission()) !== "granted") {
        toast.error("Les notifications sont bloquées : autorisez-les dans les réglages de l'appareil.");
        return;
      }
      const { data } = await api<{ publicKey: string }>("/admin/mail/push/key");
      const sub = current ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(data.publicKey) }));
      const json = sub.toJSON();
      await post("/admin/mail/push/subscribe", { endpoint: sub.endpoint, p256dh: json.keys?.p256dh, auth: json.keys?.auth });
      setState("on");
      toast.success("Notifications activées sur cet appareil.");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Impossible d'activer les notifications sur cet appareil.");
    }
  };

  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
      {(state === "on" || state === "off") && (
        <Button variant={state === "on" ? "ghost" : "outline"} size="sm" onClick={toggle}>
          {state === "on" ? <BellOff /> : <Bell />} {state === "on" ? "Désactiver les notifications" : "Activer les notifications"}
        </Button>
      )}
      {install && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            void install.prompt();
            setInstall(null);
          }}
        >
          <Download /> Installer l&apos;application
        </Button>
      )}
      {iosHelp && <p className="text-ip-muted">iPhone / iPad : bouton Partager → « Sur l&apos;écran d&apos;accueil », puis ouvrez l&apos;application pour activer les notifications.</p>}
    </div>
  );
}
