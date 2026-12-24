"use client";

import { useEffect, useState } from "react";
import { isPushOn, turnOffPush, turnOnPush } from "@/app/actions/push";

type State = "checking" | "unsupported" | "needs-install" | "blocked" | "off" | "on" | "hidden";
const HIDE_KEY = "dakbox-hide-push";

const isAppleMobile = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/** Turns notifications on for this device. On the overview it can be put away; on the account page it always shows. */
export function PushCard({ publicKey, canHide = false }: { publicKey: string; canHide?: boolean }) {
  const [state, setState] = useState<State>("checking");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    (async (): Promise<State> => {
      if (canHide) {
        try { if (localStorage.getItem(HIDE_KEY)) return "hidden"; } catch { /* Private windows may refuse storage. */ }
      }
      if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) {
        return isAppleMobile() ? "needs-install" : "unsupported";
      }
      if (Notification.permission === "denied") return "blocked";
      const registration = await navigator.serviceWorker.getRegistration();
      const current = await registration?.pushManager.getSubscription();
      return current && (await isPushOn(current.endpoint)) ? "on" : "off";
    })().then(setState, () => setState("unsupported"));
  }, [canHide]);

  async function turnOn() {
    setBusy(true);
    setError("");
    try {
      if ((await Notification.requestPermission()) !== "granted") {
        setState(Notification.permission === "denied" ? "blocked" : "off");
        return;
      }
      await navigator.serviceWorker.register("/sw.js");
      const registration = await navigator.serviceWorker.ready;
      const { endpoint, keys } = (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey })).toJSON();
      if (await turnOnPush({ endpoint, ...keys })) setState("on");
      else setError("That did not work. Try again in a few minutes.");
    } catch {
      setError("This browser did not allow it. Try Chrome, Edge or Firefox.");
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    const registration = await navigator.serviceWorker.getRegistration();
    const current = await registration?.pushManager.getSubscription();
    if (current) {
      await turnOffPush(current.endpoint);
      await current.unsubscribe();
    }
    setState("off");
    setBusy(false);
  }

  if (canHide && ["checking", "unsupported", "blocked", "on", "hidden"].includes(state)) return null;

  return (
    <section className={`card p-5 ${canHide ? "mb-5" : ""}`} aria-labelledby="push-title">
      <h2 id="push-title" className="text-lg">{canHide ? "Get a notification when someone writes" : "Notifications on this device"}</h2>
      <p className="mt-1 max-w-[60ch] text-soft">
        {state === "checking" ? "Checking this device…"
          : state === "on" ? "On. You get a notification for each new message."
          : state === "blocked" ? "Your browser blocks notifications from this site. Allow them in the browser's site settings, then reload this page."
          : state === "unsupported" ? "This browser cannot show notifications. Try Chrome, Edge or Firefox."
          : state === "needs-install" ? "On an iPhone or iPad, first tap Share, then Add to Home Screen. Open Dakbox from there and come back to this page."
          : "Your phone or computer tells you about new messages, also when Dakbox is closed. It is free."}
      </p>
      {error && <p role="alert" className="mt-2 text-bad">{error}</p>}
      <div className="mt-4 flex flex-wrap gap-3 empty:hidden">
        {state === "off" && <button type="button" className="btn btn-main" onClick={turnOn} disabled={busy}>Turn on notifications</button>}
        {state === "on" && <button type="button" className="btn btn-plain" onClick={turnOff} disabled={busy}>Turn off</button>}
        {canHide && (
          <button type="button" className="btn btn-plain" onClick={() => {
            try { localStorage.setItem(HIDE_KEY, "1"); } catch { /* It comes back next time. */ }
            setState("hidden");
          }}>Not now</button>
        )}
      </div>
    </section>
  );
}
