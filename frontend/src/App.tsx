
import { Routes, Route } from "react-router-dom";

import HostPage from "./pages/HostPage";
import GuestPage from "./pages/GuestPage";
import ScreenPage from "./pages/ScreenPage";

function App() {
  return (
    <Routes>
      <Route path="/" element={<HostPage />} />

      <Route
        path="/join/:code"
        element={<GuestPage />}
      />

      <Route
        path="/screen/:code"
        element={<ScreenPage />}
      />
    </Routes>
  );
}

export default App;


