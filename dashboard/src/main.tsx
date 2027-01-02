import { StrictMode, useEffect, useState } from "react";
import { Admin } from "./Admin";
import { ArenaPage } from "./ArenaPage";
import { AssistenteSphere } from "./AssistenteSphere";
import { B3Page } from "./B3Page";
import { BunnyPage } from "./BunnyPage";
import { CrewPage } from "./Crew";
import { FarmerPage } from "./Farmer";
import { LabPage } from "./LabPage";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { Setup } from "./Setup";
import "./styles.css";
import "./panels.css";
import { applyProfile, type Profile } from "./types";

/** Hash routes: #/ live dashboard, #/bunny/<slot> one bunny's profile, #/farmer everything the Farmer did, #/lab ranking + warren memory, #/admin the owner's panel of both engines, #/arena member sign-in and account, #/b3 the Brazilian market's team of agents and #/b3/diario its daily strategy lab (served by its own engine). */
const readRoute = () => location.hash.replace(/^#\/?/, "").split(/[/?]/)[0] ?? "";

function Routes() {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const on = () => setRoute(readRoute());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  if (route === "lab") return <LabPage />;
  if (route === "admin") return <><Admin /><AssistenteSphere /></>;
  if (route === "arena") return <ArenaPage />;
  if (route === "b3") return <><B3Page /><AssistenteSphere /></>;
  if (route === "bunny") return <BunnyPage />;
  if (route === "farmer") return <FarmerPage />;
  if (route === "crew") return <CrewPage />;
  return <App />;
}

async function boot() {
  let profile: Profile | null = null;
  // The B3 engine has no crypto profile to load.
  if (readRoute() !== "b3") {
    try {
      const r = await fetch("/profile", { cache: "no-store" });
      if (r.ok) profile = (await r.json()) as Profile;
      // The B3 engine, opened without its address: its own first page.
      else if (!readRoute() && (await fetch("/b3/health")).ok) history.replaceState(null, "", "#/b3");
    } catch {
      /* engine not up yet: show the defaults, the feed reconnects on its own */
    }
  }
  if (profile && !profile.setup) applyProfile(profile);
  createRoot(document.getElementById("root")!).render(<StrictMode>{profile?.setup ? <Setup /> : <Routes />}</StrictMode>);
}

void boot();
