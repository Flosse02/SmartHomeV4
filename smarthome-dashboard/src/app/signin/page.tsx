'use client';

// Popup opened by GoogleAuthButton, always at http://localhost:3000 (Google
// won't redirect to a LAN IP). After Google sign-in, NextAuth's jwt callback
// stores the tokens on the server for every screen; this page then closes.
// It checks the server's account rather than this browser's session, so an
// old session cookie can't skip the sign-in.
import { signIn } from "next-auth/react";
import { useEffect, useState } from "react";

export default function SignInPage() {
  const [state, setState] = useState<"checking" | "redirecting" | "done" | "failed">("checking");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const done = new URLSearchParams(window.location.search).has("done");
      const account = await fetch("/api/google", { cache: "no-store" }).then(r => r.json()).catch(() => null);
      if (cancelled) return;
      if (done) {
        // Back from Google. Not connected means no refresh token arrived (or the save failed):
        // say so rather than bouncing straight back to Google in a loop.
        setState(account?.connected ? "done" : "failed");
        if (account?.connected) window.close();
        return;
      }
      setState("redirecting");
      void signIn("google", { callbackUrl: "/signin?done=1" });
    })();
    return () => { cancelled = true; };
  }, []);

  return (
    <div
      style={{
        width: "100vw",
        height: "100vh",
        position: "absolute",
        left: 0,
        top: 0,
        background: "var(--bg-base)",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        fontFamily: "monospace",
        color: "var(--text-primary)",
      }}
    >
      {{
        checking: "Loading...",
        redirecting: "Redirecting to Google...",
        done: "Signed in. You can close this window.",
        failed: "Sign-in didn't finish. Close this window and try again.",
      }[state]}
    </div>
  );
}
