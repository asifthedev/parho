"use client";

import dynamic from "next/dynamic";
import LoadingScreen from "./LoadingScreen";

// The app uses IndexedDB and PDF.js, so it only runs in the browser.
// The loading screen is part of the server HTML, so something appears on the very first paint.
const UpgradeDialog = dynamic(() => import("./UpgradeDialog"), { ssr: false });
const App = dynamic(() => import("./App"), { ssr: false, loading: () => <LoadingScreen /> });

export default function ClientApp() {
  // The upgrade dialog sits over every screen; it opens when a plan limit is reached (see lib/upgrade).
  return (
    <>
      <App />
      <UpgradeDialog />
    </>
  );
}
