import { Route, Routes } from "react-router-dom";
import { DevTestPage } from "./dev";
import DebugPanel from "./dev/DebugPanel";
import GuestPage from "./pages/GuestPage";
import HostPage from "./pages/HostPage";
import ScreenPage from "./pages/ScreenPage";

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
