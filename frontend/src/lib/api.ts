import axios from "axios";
import type {
  Property,
  Zone,
  ZoneSummary,
  GeoJSONFeatureCollection,
} from "../types";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

export const api = axios.create({ baseURL: API_URL });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// ---- Auth ----
export async function signup(email: string, password: string) {
  const { data } = await api.post("/auth/signup", { email, password });
  return data;
}

export async function login(email: string, password: string) {
  const { data } = await api.post("/auth/login", { email, password });
  return data;
}

// ---- Properties ----
export async function listProperties(search?: string, type?: string) {
  const { data } = await api.get<Property[]>("/properties", {
    params: { search, type },
  });
  return data;
}

export async function createProperty(payload: Partial<Property>) {
  const { data } = await api.post<Property>("/properties", payload);
  return data;
}

export async function updateProperty(id: string, payload: Partial<Property>) {
  const { data } = await api.put<Property>(`/properties/${id}`, payload);
  return data;
}

export async function deleteProperty(id: string) {
  await api.delete(`/properties/${id}`);
}

// ---- Zones ----
export async function listZones(propertyId: string) {
  const { data } = await api.get<Zone[]>(`/properties/${propertyId}/zones`);
  return data;
}

export interface ZoneInput {
  name: string;
  zone_type: string;
  mower_count: number;
  status: string;
  geometry: GeoJSON.Geometry;
}

export async function createZone(propertyId: string, payload: ZoneInput) {
  const { data } = await api.post<Zone>(
    `/properties/${propertyId}/zones`,
    payload
  );
  return data;
}

export async function updateZone(
  propertyId: string,
  zoneId: string,
  payload: Partial<ZoneInput>
) {
  const { data } = await api.put<Zone>(
    `/properties/${propertyId}/zones/${zoneId}`,
    payload
  );
  return data;
}

export async function deleteZone(propertyId: string, zoneId: string) {
  await api.delete(`/properties/${propertyId}/zones/${zoneId}`);
}

export async function getZoneSummary(propertyId: string) {
  const { data } = await api.get<ZoneSummary>(
    `/properties/${propertyId}/zones/summary`
  );
  return data;
}

export async function exportZones(propertyId: string) {
  const { data } = await api.get<GeoJSONFeatureCollection>(
    `/properties/${propertyId}/zones/export`
  );
  return data;
}

export async function importZones(
  propertyId: string,
  collection: GeoJSONFeatureCollection
) {
  const { data } = await api.post(
    `/properties/${propertyId}/zones/import`,
    collection
  );
  return data;
}
