import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import * as api from "../lib/api";
import type { Property, PropertyType } from "../types";
import { useAuth } from "../lib/AuthContext";

const PROPERTY_TYPES: PropertyType[] = ["Golf Course", "Airport", "Corporate Campus", "Other"];

export default function PropertiesList() {
  const { logout, user } = useAuth();
  const navigate = useNavigate();
  const [properties, setProperties] = useState<Property[]>([]);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [type, setType] = useState<PropertyType>("Golf Course");
  const [acreage, setAcreage] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const data = await api.listProperties(search || undefined, typeFilter || undefined);
    setProperties(data);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, typeFilter]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.createProperty({
        name,
        type,
        total_acreage: acreage ? Number(acreage) : 0,
        notes,
      });
      setName(""); setAcreage(""); setNotes(""); setShowForm(false);
      load();
    } catch (err: any) {
      setError(err?.response?.data?.error || "Could not create property.");
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this property and all its zones?")) return;
    await api.deleteProperty(id);
    load();
  }

  return (
    <div className="min-h-full bg-slate-50">
      <header className="bg-white border-b px-6 py-4 flex justify-between items-center">
        <h1 className="font-semibold text-lg">Velocity Zone Manager</h1>
        <div className="text-sm text-slate-500 flex gap-4 items-center">
          <span>{user?.email}</span>
          <button onClick={logout} className="text-red-600">Log out</button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-6">
        <div className="flex gap-3 mb-4">
          <input
            placeholder="Search by name..."
            className="border rounded px-3 py-2 flex-1"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            className="border rounded px-3 py-2"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
          >
            <option value="">All types</option>
            {PROPERTY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <button
            onClick={() => setShowForm((s) => !s)}
            className="bg-slate-900 text-white rounded px-4 py-2"
          >
            + New Property
          </button>
        </div>

        {showForm && (
          <form onSubmit={handleCreate} className="bg-white border rounded p-4 mb-4 space-y-3">
            {error && <div className="text-sm text-red-600">{error}</div>}
            <input
              required
              placeholder="Property name"
              className="w-full border rounded px-3 py-2"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <select
              className="w-full border rounded px-3 py-2"
              value={type}
              onChange={(e) => setType(e.target.value as PropertyType)}
            >
              {PROPERTY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <input
              placeholder="Total acreage"
              type="number"
              step="0.01"
              className="w-full border rounded px-3 py-2"
              value={acreage}
              onChange={(e) => setAcreage(e.target.value)}
            />
            <textarea
              placeholder="Notes"
              className="w-full border rounded px-3 py-2"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
            <button className="bg-slate-900 text-white rounded px-4 py-2">Create</button>
          </form>
        )}

        <div className="bg-white border rounded divide-y">
          {properties.length === 0 && (
            <div className="p-6 text-slate-400 text-sm">No properties found.</div>
          )}
          {properties.map((p) => (
            <div key={p.id} className="p-4 flex justify-between items-center">
              <div onClick={() => navigate(`/properties/${p.id}`)} className="cursor-pointer flex-1">
                <div className="font-medium">{p.name}</div>
                <div className="text-sm text-slate-500">{p.type} · {p.total_acreage} acres</div>
              </div>
              <button onClick={() => handleDelete(p.id)} className="text-red-600 text-sm">
                Delete
              </button>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
