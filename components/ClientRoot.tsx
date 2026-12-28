"use client";

// Wallet SDKs touch window/localStorage at import time, so the interactive app
// is rendered on the client only.
import dynamic from "next/dynamic";

const Providers = dynamic(() => import("./Providers"), { ssr: false });
const MainApp = dynamic(() => import("./MainApp"), { ssr: false });
const LaunchApp = dynamic(() => import("./LaunchApp"), { ssr: false });

export default function ClientRoot({ app }: { app: "main" | "launch" }) {
  return <Providers>{app === "main" ? <MainApp /> : <LaunchApp />}</Providers>;
}
