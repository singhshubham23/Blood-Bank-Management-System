import React, { useContext, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";

export default function Navbar() {
  const { user, logout, loadingAuth } = useContext(AuthContext);
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  if (loadingAuth) return null;

  const isAdmin = user?.role === "admin";
  const isOrg = ["organisation", "hospital"].includes(user?.role);
  const links = user
    ? isAdmin
      ? [["Home", "/"], ["Dashboard", "/admin/dashboard"], ["Requests", "/admin/requests"], ["Inventory", "/admin/inventory"], ["Analytics", "/admin/analytics"], ["Nearby Help", "/nearby-help"]]
      : isOrg
        ? [["Home", "/"], ["Dashboard", "/org/dashboard"], ["Requests", "/org/requests"], ["Transactions", "/org/transactions"], ["Inventory", "/inventory"], ["Nearby Help", "/nearby-help"]]
        : [["Home", "/"], ["Dashboard", "/dashboard"], ["My Requests", "/requests"], ["Transactions", "/transactions"], ["Nearby Help", "/nearby-help"]]
    : [["Home", "/"]];

  return (
    <header className="sticky top-0 z-50 border-b border-rose-100 bg-white/95 text-slate-900 shadow-sm shadow-slate-900/5 backdrop-blur-xl">
      <div className="flex min-h-16 w-full items-center justify-between gap-4 px-5 sm:px-8 xl:px-12">
        <Link to="/" className="flex shrink-0 items-center gap-2 text-lg font-extrabold tracking-tight text-slate-900 no-underline">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-rose-600 text-white shadow-sm shadow-rose-600/20"><i className="bi bi-droplet-fill" /></span>
          BloodBank
        </Link>
        <button type="button" className="grid h-10 w-10 place-items-center rounded-xl border border-rose-100 bg-rose-50 text-lg text-rose-700 lg:hidden" aria-label="Toggle navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
          <i className={`bi ${menuOpen ? "bi-x-lg" : "bi-list"}`} />
        </button>
        <nav className={`${menuOpen ? "flex" : "hidden"} absolute left-0 right-0 top-full flex-col gap-1 border-t border-rose-100 bg-white p-4 shadow-xl lg:static lg:flex lg:flex-none lg:flex-row lg:items-center lg:gap-2 lg:justify-end lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none`}>
          {links.map(([label, path]) => (
            <Link key={path} to={path} onClick={() => setMenuOpen(false)} className={`rounded-full px-4 py-2 text-sm font-semibold no-underline transition ${location.pathname === path ? "bg-rose-100 text-rose-800" : "text-slate-600 hover:bg-rose-50 hover:text-rose-700"}`}>
              {label}
            </Link>
          ))}
          {user ? (
            <div className="mt-2 flex items-center gap-3 border-t border-rose-100 pt-3 lg:ml-2 lg:mt-0 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
              <div className="min-w-0 text-sm"><span className="block max-w-40 truncate font-bold text-slate-900">{user.name}</span><span className="text-xs capitalize text-slate-500">{user.role}</span></div>
              <button onClick={logout} className="rounded-full bg-rose-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-rose-700">Logout</button>
            </div>
          ) : (
            <div className="mt-2 flex gap-2 border-t border-rose-100 pt-3 lg:ml-2 lg:mt-0 lg:border-0 lg:pt-0">
              <Link to="/login" onClick={() => setMenuOpen(false)} className="rounded-full border border-rose-200 px-4 py-2 text-sm font-bold text-slate-700 no-underline hover:bg-rose-50">Sign in</Link>
              <Link to="/register" onClick={() => setMenuOpen(false)} className="rounded-full bg-rose-600 px-4 py-2 text-sm font-bold text-white no-underline hover:bg-rose-700">Join us <i className="bi bi-arrow-right-short" /></Link>
            </div>
          )}
        </nav>
      </div>
    </header>
  );
}
