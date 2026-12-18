import { Link, Route, Routes, useParams } from "react-router-dom";
import type { RoomMode } from "../../shared/types.ts";
import { DevTestPage } from "./dev";
import DebugPanel from "./dev/DebugPanel";

const DEFAULT_MODE: RoomMode = "open";

function HostPage() {
  return (
    <main>
      <h1>Mithaas — Host</h1>
      <p>Default room mode: {DEFAULT_MODE}</p>
      <p>
        <Link to="/dev">Open Person A Dev Harness</Link>
      </p>
    </main>
  );
}

function GuestPage() {
  const { code } = useParams<{ code: string }>();
  return (
    <main>
      <h1>Mithaas — Join Room {code}</h1>
    </main>
  );
}

function ScreenPage() {
  const { code } = useParams<{ code: string }>();
  return (
    <main>
      <h1>Mithaas — Shared Screen {code}</h1>
    </main>
  );
}

const showDebug = new URLSearchParams(window.location.search).get("debug") === "1";

export default function App() {
  return (
    <>
      {showDebug && <DebugPanel />}
      <Routes>
      <Route path="/" element={<HostPage />} />
      <Route path="/join/:code" element={<GuestPage />} />
      <Route path="/screen/:code" element={<ScreenPage />} />
      <Route path="/dev" element={<DevTestPage />} />
      </Routes>
    </>
  );
}
