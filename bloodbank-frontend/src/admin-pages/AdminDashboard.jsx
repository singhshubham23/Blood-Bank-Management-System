import React, { useContext, useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import api from "../api/axios";

export default function AdminDashboard() {
  const { user } = useContext(AuthContext);
  const [summary, setSummary] = useState(null);

  useEffect(() => {
    async function fetchSummary() {
      try {
        const res = await api.get("/admin/analytics/summary");
        setSummary(res.data.data);
      } catch (err) {
        console.error("Failed to load summary:", err);
      }
    }
    if (user?.role === "admin") fetchSummary();
  }, [user]);

  if (!user || user.role !== "admin")
    return <h4 className="text-center text-danger mt-5">Admin Access Required</h4>;

  const actions = [
    { title: "Manage Requests", description: "Approve or reject blood requests", path: "/admin/requests", icon: "bi-card-checklist", color: "rose" },
    { title: "Transactions", description: "Track blood in and out flow", path: "/admin/transactions", icon: "bi-receipt", color: "navy" },
    { title: "Inventory", description: "Review inventory by institute", path: "/admin/inventory", icon: "bi-droplet", color: "pink" },
    { title: "Register Facility", description: "Add hospitals and institutions", path: "/admin/register-facility", icon: "bi-hospital", color: "green" },
    { title: "Analytics", description: "Explore operational trends and insights", path: "/admin/analytics", icon: "bi-graph-up-arrow", color: "crimson" },
  ];

  return (
    <div className="mx-auto min-h-full w-full max-w-7xl px-5 py-8 sm:px-7 lg:px-9">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-[.18em] text-rose-600">Administration</span>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">Admin dashboard</h1>
          <p className="mt-1 text-sm text-slate-500">A clear view of blood bank operations.</p>
        </div>
        <span className="rounded-full border border-rose-100 bg-white px-4 py-2 text-xs font-semibold text-slate-600 shadow-sm">
          <i className="bi bi-shield-check mr-2 text-rose-600" />Administrator workspace
        </span>
      </div>

      {/* Summary Stats */}
      {summary && (
        <div className="mb-7 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: "Users", value: summary.totalUsers, icon: "bi-people-fill", color: "primary" },
            { label: "Organisations", value: summary.totalOrganisations, icon: "bi-hospital-fill", color: "success" },
            { label: "Donations", value: `${summary.totalDonations} units`, icon: "bi-droplet-fill", color: "danger" },
            { label: "Pending", value: summary.pendingRequests, icon: "bi-clock-fill", color: "warning" },
          ].map((s, i) => (
            <div key={i} className="rounded-2xl border border-rose-100 bg-white p-4 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md sm:p-5">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-rose-50 text-lg text-rose-600"><i className={`bi ${s.icon}`} /></span>
                <div className="mt-3 text-2xl font-extrabold tracking-tight text-slate-900">{s.value}</div>
                <small className="mt-1 block text-xs font-medium text-slate-500">{s.label}</small>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {actions.map((action) => (
          <Link
            to={action.path}
            key={action.path}
            className="group flex min-h-44 flex-col rounded-2xl border border-rose-100 bg-white p-5 text-left no-underline shadow-sm transition duration-300 hover:-translate-y-1 hover:border-rose-200 hover:shadow-xl hover:shadow-rose-950/5 sm:p-6"
          >
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-rose-50 text-xl text-rose-600 transition duration-300 group-hover:scale-105 group-hover:bg-rose-100">
              <i className={`bi ${action.icon}`} />
            </span>
            <span className="mt-5 flex items-center justify-between gap-3 text-base font-bold text-slate-900">
              {action.title}<i className="bi bi-arrow-up-right text-sm text-rose-400 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-rose-600" />
            </span>
            <span className="mt-1 text-sm leading-5 text-slate-500">{action.description}</span>
          </Link>
        ))}
      </div>

    </div>
  );
}
