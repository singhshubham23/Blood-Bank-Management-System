import React, { useContext, useEffect, useMemo, useState } from "react";
import api from "../api/axios";
import { AuthContext } from "../context/AuthContext";

const GROUPS = ["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"];

function unitsFor(inventory, group) {
  const groups = inventory?.groups || {};
  const value = typeof groups.get === "function" ? groups.get(group) : groups[group];
  return Number(value || 0);
}

function facilityName(inventory) {
  return inventory.orgId?.name || inventory.bloodBankName || "Unregistered blood bank";
}

function contactHref(inventory, group, units) {
  const org = inventory.orgId || {};
  if (org.email) {
    const subject = `Blood stock coordination: ${group}`;
    const body = `Hello ${org.name || "team"},\n\nOur records show that your facility has ${units} unit(s) of ${group} blood available. Could you confirm current availability and coordinate with us if a transfer is possible?\n\nThank you.`;
    return `mailto:${org.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }
  if (org.phone) return `tel:${org.phone}`;
  return "";
}

export default function GlobalInventory() {
  const { user } = useContext(AuthContext);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [bloodGroup, setBloodGroup] = useState("O+");
  const [availableOnly, setAvailableOnly] = useState(false);

  useEffect(() => {
    if (!user || user.role !== "admin") return;
    let active = true;
    setLoading(true);
    setError("");
    api.get("/admin/inventory")
      .then((res) => { if (active) setRows(Array.isArray(res.data) ? res.data : []); })
      .catch(() => { if (active) setError("Could not load institute inventory. Please try again."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [user]);

  const totals = useMemo(() => GROUPS.reduce((result, group) => {
    result[group] = rows.reduce((sum, row) => sum + unitsFor(row, group), 0);
    return result;
  }, {}), [rows]);
  const totalUnits = Object.values(totals).reduce((sum, value) => sum + value, 0);
  const activeFacilities = rows.filter((row) => GROUPS.some((group) => unitsFor(row, group) > 0)).length;

  const filteredRows = useMemo(() => rows
    .filter((row) => {
      const org = row.orgId || {};
      const query = search.trim().toLowerCase();
      const matchesSearch = !query || [facilityName(row), org.role, org.location, org.email, org.phone]
        .some((value) => String(value || "").toLowerCase().includes(query));
      return matchesSearch && (!availableOnly || unitsFor(row, bloodGroup) > 0);
    })
    .sort((a, b) => unitsFor(b, bloodGroup) - unitsFor(a, bloodGroup)), [rows, search, bloodGroup, availableOnly]);

  if (!user || user.role !== "admin") {
    return <div className="mx-auto max-w-3xl px-5 py-16 text-center text-rose-700">Admin access is required to view global inventory.</div>;
  }

  return (
    <main className="min-h-[calc(100vh-72px)] bg-rose-50/70 px-4 py-8 text-slate-900 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <header className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-rose-600">Network stock overview</p>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">Global inventory</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">See available blood across hospitals and organizations, then contact a nearby facility to coordinate a potential transfer.</p>
          </div>
          <div className="rounded-2xl border border-rose-100 bg-white px-4 py-3 text-sm text-slate-600 shadow-sm">
            <span className="mr-2 inline-block h-2 w-2 rounded-full bg-green-600" /> Live institute records
          </div>
        </header>

        {error && <div role="alert" className="mb-5 flex items-center justify-between rounded-xl border border-rose-200 bg-white px-4 py-3 text-sm text-rose-700"><span>{error}</span><button onClick={() => { setError(""); setLoading(true); api.get("/admin/inventory").then((res) => setRows(Array.isArray(res.data) ? res.data : [])).catch(() => setError("Could not load institute inventory. Please try again.")).finally(() => setLoading(false)); }} className="font-semibold underline">Retry</button></div>}

        <section className="mb-7 grid grid-cols-1 gap-3 sm:grid-cols-3" aria-label="Inventory summary">
          <div className="rounded-2xl border border-rose-100 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">Total units in network</p>
            <p className="mt-2 text-3xl font-extrabold text-slate-950">{totalUnits.toLocaleString()} <span className="text-base font-semibold text-slate-500">units</span></p>
          </div>
          <div className="rounded-2xl border border-rose-100 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">Institutes reporting stock</p>
            <p className="mt-2 text-3xl font-extrabold text-slate-950">{activeFacilities} <span className="text-base font-semibold text-slate-500">of {rows.length}</span></p>
          </div>
          <div className="rounded-2xl border border-rose-100 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">Selected group · {bloodGroup}</p>
            <p className="mt-2 text-3xl font-extrabold text-rose-600">{totals[bloodGroup] || 0} <span className="text-base font-semibold text-slate-500">units</span></p>
          </div>
        </section>

        <section className="mb-7" aria-label="Totals by blood group">
          <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-bold text-slate-900">Blood group totals</h2><span className="text-xs text-slate-500">Across all institutes</span></div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
            {GROUPS.map((group) => <button key={group} onClick={() => setBloodGroup(group)} aria-pressed={bloodGroup === group} className={`rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md ${bloodGroup === group ? "border-rose-500 bg-rose-600 text-white shadow-md shadow-rose-200" : "border-rose-100 bg-white text-slate-900 shadow-sm"}`}>
              <span className={`block text-sm font-bold ${bloodGroup === group ? "text-rose-100" : "text-slate-500"}`}>{group}</span><span className="mt-1 block text-2xl font-extrabold">{totals[group] || 0}</span><span className={`text-xs ${bloodGroup === group ? "text-rose-100" : "text-slate-500"}`}>units</span>
            </button>)}
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-rose-100 bg-white shadow-sm">
          <div className="flex flex-col gap-4 border-b border-rose-100 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div><h2 className="text-lg font-bold text-slate-950">Institute stock & contact</h2><p className="mt-1 text-sm text-slate-500">Prioritized by {bloodGroup} availability for transfer coordination.</p></div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <label className="sr-only" htmlFor="inventory-search">Search institute or city</label>
              <input id="inventory-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search institute, city or contact" className="w-full rounded-xl border border-rose-100 bg-rose-50/50 px-4 py-2.5 text-sm outline-none transition placeholder:text-slate-400 focus:border-rose-400 focus:ring-4 focus:ring-rose-100 sm:w-72" />
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-rose-100 px-3 py-2 text-sm text-slate-600"><input type="checkbox" checked={availableOnly} onChange={(event) => setAvailableOnly(event.target.checked)} className="h-4 w-4 accent-rose-600" />Has {bloodGroup}</label>
            </div>
          </div>

          {loading ? <div className="p-12 text-center text-sm text-slate-500">Loading institute stock…</div> : filteredRows.length === 0 ? <div className="p-12 text-center"><p className="font-semibold text-slate-800">No matching institutes found</p><p className="mt-1 text-sm text-slate-500">Try another city, institute name, or blood group.</p></div> : <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1050px] text-left text-sm">
                <thead className="bg-rose-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3 font-semibold">Hospital / organization</th><th className="px-4 py-3 font-semibold">City / location</th>{GROUPS.map((group) => <th key={group} className={`px-3 py-3 text-center font-semibold ${group === bloodGroup ? "text-rose-700" : ""}`}>{group}</th>)}<th className="px-4 py-3 text-right font-semibold">Total</th><th className="px-5 py-3 text-right font-semibold">Contact</th></tr></thead>
                <tbody className="divide-y divide-rose-50">
                  {filteredRows.map((row) => {
                    const org = row.orgId || {};
                    const facilityTotal = GROUPS.reduce((sum, group) => sum + unitsFor(row, group), 0);
                    const selectedUnits = unitsFor(row, bloodGroup);
                    const href = contactHref(row, bloodGroup, selectedUnits);
                    return <tr key={row._id} className="transition hover:bg-rose-50/50">
                      <td className="px-5 py-4"><div className="font-semibold text-slate-900">{facilityName(row)}</div><div className="mt-1 text-xs capitalize text-slate-500">{org.role || "Independent facility"}{org.phone ? ` · ${org.phone}` : ""}</div></td>
                      <td className="px-4 py-4 text-slate-600">{org.location || "Location not provided"}</td>
                      {GROUPS.map((group) => { const count = unitsFor(row, group); return <td key={group} className={`px-3 py-4 text-center tabular-nums ${group === bloodGroup ? "font-bold text-rose-700" : "text-slate-600"}`}>{count}</td>; })}
                      <td className="px-4 py-4 text-right font-bold tabular-nums text-slate-900">{facilityTotal}</td>
                      <td className="px-5 py-4 text-right">{selectedUnits > 0 && href ? <a href={href} className="inline-flex items-center justify-center rounded-lg bg-rose-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-rose-700">Contact · {selectedUnits} units</a> : org.phone ? <a href={`tel:${org.phone}`} className="inline-flex items-center justify-center rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50">Call institute</a> : org.email ? <a href={`mailto:${org.email}`} className="inline-flex items-center justify-center rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50">Email institute</a> : <span className="text-xs text-slate-400">No contact listed</span>}</td>
                    </tr>;
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex flex-col gap-1 border-t border-rose-100 bg-rose-50/40 px-5 py-3 text-xs text-slate-500 sm:flex-row sm:justify-between"><span>Showing {filteredRows.length} of {rows.length} institute records</span><span>Confirm stock with the facility before arranging a transfer.</span></div>
          </>}
        </section>
      </div>
    </main>
  );
}
