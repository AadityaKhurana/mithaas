import type { ReactNode } from "react";
import { Link } from "react-router-dom";

export default function Navbar({ action }: { action?: ReactNode }) {
  return (
    <header className="navbar">
      <div className="navbar-brand">
        <Link className="brand-name" to="/" aria-label="Mithaas home">
          <span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>
          Mithaas<span className="brand-period">.</span>
        </Link>
        {action}
      </div>
    </header>
  );
}
