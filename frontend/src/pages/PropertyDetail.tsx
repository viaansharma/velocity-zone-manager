import React, { useEffect, useRef, useState } from "react";
import { useParams, Link } from "react-router-dom";
import * as api from "../lib/api";
import ZoneMap from "../components/ZoneMap";
import type { Zone, ZoneSummary, ZoneType, ZoneStatus, GeoJSONFeatureCollection } from "../types";

const ZONE_TYPES: ZoneType[] = ["Fairway", "Rough", "Perimeter", "Exclusion"];
const ZONE_STATUSES: ZoneStatus[] = ["Active", "Inactive"];

export default function PropertyDetail() {
  const { id } = useParams<{ id: string }>();
  const [zones, setZones] = useState<Zone[]>([]);
  const [geometries, setGeometries] = useState<Record<string, GeoJSON.Geometry>>({});
  const [summary, setSummary] = useState<ZoneSummary | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [pendingGeometry, setPendingGeometry] = useState<GeoJSON.Geometry | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [zoneType, setZoneType] = useState<ZoneType>("Fairway");
  const [mowerCount, setMowerCount] = useState("1");
  const [status, setStatus] = useState<ZoneStatus>("Active");
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function loadAll() {
    if (!id) return;
    const [exported, summaryData] = await Promise.all([
      api.exportZones(id),
      api.getZoneSummary(id),
    ]);
    const geomMap: Record<string, GeoJSON.Geometry> = {};
    const zoneList: Zone[] = exported.features.map((f) => {
      geomMap[f.properties.id as string] = f.geometry;
      return {
        id: f.properties.id as string,
        property_id: id,
        name: f.properties.name as string,
        zone_type: f.properties.zone_type as ZoneType,
        mower_count: f.properties.mower_count as number,
        status: f.properties.status as ZoneStatus,
        acreage: f.properties.acreage as number,
        understaffed: f.properties.understaffed as boolean,
      };
    });
    setGeometries(geomMap);
    setZones(zoneList);
    setSummary(summaryData);
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function handleDrawComplete(geometry: GeoJSON.Geometry) {
    setPendingGeometry(geometry);
    setDrawing(false);
  }

  async function handleZoneEdited(zoneId: string, geometry: GeoJSON.Geometry) {
    if (!id) return;
    try {
      await api.updateZone(id, zoneId, { geometry });
      loadAll();
    } catch (err: any) {
      alert(err?.response?.data?.error || "Could not save boundary edit.");
      loadAll(); // revert visual to server state
    }
  }

  async function handleCreateZone(e: React.FormEvent) {
    e.preventDefault();
    if (!id || !pendingGeometry) return;
    setFormError(null);
    try {
      await api.createZone(id, {
        name,
        zone_type: zoneType,
        mower_count: Number(mowerCount),
        status,
        geometry: pendingGeometry,
      });
      setName(""); setMowerCount("1"); setPendingGeometry(null);
      loadAll();
    } catch (err: any) {
      // TER-S02: backend validation error surfaced inline, not a generic message
      setFormError(err?.response?.data?.error || "Could not create zone.");
    }
  }

  async function handleDeleteZone(zoneId: string) {
    if (!id) return;
    if (!confirm("Delete this zone?")) return;
    await api.deleteZone(id, zoneId);
    loadAll();
  }

  async function handleExport() {
    if (!id) return;
    const data = await api.exportZones(id);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/geo+json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `property-${id}-zones.geojson`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    if (!id || !e.target.files?.[0]) return;
    const file = e.target.files[0];
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as GeoJSONFeatureCollection;
      const result = await api.importZones(id, parsed);
      if (result.errors?.length) {
        alert(`Imported ${result.imported} zones. Some features were skipped:\n${result.errors.join("\n")}`);
      }
      loadAll();
    } catch (err: any) {
      alert(err?.response?.data?.error || "Could not import file. Make sure it's a valid GeoJSON FeatureCollection.");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  return (
    <div className="h-full flex flex-col">
      <header className="bg-white border-b px-6 py-3 flex justify-between items-center">
        <Link to="/properties" className="text-sm text-slate-500">&larr; Properties</Link>
        <div className="flex gap-2">
          <button
            onClick={() => setDrawing((d) => !d)}
            className={`px-3 py-1.5 rounded text-sm ${drawing ? "bg-blue-600 text-white" : "bg-slate-200"}`}
          >
            {drawing ? "Drawing... click map to add points" : "Draw New Zone"}
          </button>
          <button onClick={handleExport} className="px-3 py-1.5 rounded text-sm bg-slate-200">
            Download GeoJSON
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="px-3 py-1.5 rounded text-sm bg-slate-200"
          >
            Upload GeoJSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".geojson,.json,application/geo+json"
            className="hidden"
            onChange={handleImportFile}
          />
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        <div className="flex-1 relative">
          <ZoneMap
            zones={zones}
            geometriesByZoneId={geometries}
            drawingEnabled={drawing}
            onDrawComplete={handleDrawComplete}
            onZoneEdited={handleZoneEdited}
          />
        </div>

        <aside className="w-80 bg-white border-l overflow-y-auto p-4">
          {summary && (
            <div className="mb-4 text-sm bg-slate-50 border rounded p-3">
              <div className="font-medium mb-1">Property Summary</div>
              <div>Zones: {summary.total_zones}</div>
              <div>Total acreage: {summary.total_acreage}</div>
              <div>Total mowers: {summary.total_mowers}</div>
              <div className={summary.understaffed_count > 0 ? "text-red-600 font-medium" : ""}>
                Understaffed zones: {summary.understaffed_count}
              </div>
            </div>
          )}

          {pendingGeometry && (
            <form onSubmit={handleCreateZone} className="border rounded p-3 mb-4 space-y-2 bg-amber-50">
              <div className="text-sm font-medium">New zone details</div>
              {formError && <div className="text-sm text-red-600">{formError}</div>}
              <input
                required
                placeholder="Zone name"
                className="w-full border rounded px-2 py-1 text-sm"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <select
                className="w-full border rounded px-2 py-1 text-sm"
                value={zoneType}
                onChange={(e) => setZoneType(e.target.value as ZoneType)}
              >
                {ZONE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <input
                type="number"
                min={0}
                placeholder="Mower count"
                className="w-full border rounded px-2 py-1 text-sm"
                value={mowerCount}
                onChange={(e) => setMowerCount(e.target.value)}
              />
              <select
                className="w-full border rounded px-2 py-1 text-sm"
                value={status}
                onChange={(e) => setStatus(e.target.value as ZoneStatus)}
              >
                {ZONE_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <div className="flex gap-2">
                <button className="bg-slate-900 text-white rounded px-3 py-1.5 text-sm flex-1">
                  Save Zone
                </button>
                <button
                  type="button"
                  onClick={() => { setPendingGeometry(null); setFormError(null); }}
                  className="bg-slate-200 rounded px-3 py-1.5 text-sm"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          <div className="text-sm font-medium mb-2">Zones</div>
          <div className="space-y-2">
            {zones.map((z) => (
              <div
                key={z.id}
                className={`border rounded p-3 text-sm ${z.understaffed ? "border-red-400 bg-red-50" : "border-slate-200"}`}
              >
                <div className="flex justify-between items-start">
                  <div className="font-medium">{z.name}</div>
                  <button onClick={() => handleDeleteZone(z.id)} className="text-xs text-red-600">
                    Delete
                  </button>
                </div>
                <div className="text-slate-500">{z.zone_type} · {z.status}</div>
                <div>{z.acreage?.toFixed(2)} acres · {z.mower_count} mower(s)</div>
                {z.understaffed && (
                  <div className="text-red-600 font-medium mt-1">⚠ Understaffed</div>
                )}
              </div>
            ))}
            {zones.length === 0 && (
              <div className="text-slate-400 text-sm">
                No zones yet. Click "Draw New Zone" or upload a GeoJSON file.
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
