export type PropertyType = "Golf Course" | "Airport" | "Corporate Campus" | "Other";
export type ZoneType = "Fairway" | "Rough" | "Perimeter" | "Exclusion";
export type ZoneStatus = "Active" | "Inactive";

export interface Property {
  id: string;
  name: string;
  type: PropertyType;
  total_acreage: number;
  notes: string;
  created_at: string;
}

export interface Zone {
  id: string;
  property_id: string;
  name: string;
  zone_type: ZoneType;
  mower_count: number;
  status: ZoneStatus;
  acreage: number | null;
  understaffed: boolean | null;
}

export interface ZoneSummary {
  total_zones: number;
  total_acreage: number;
  total_mowers: number;
  understaffed_count: number;
}

export interface GeoJSONPolygonFeature {
  type: "Feature";
  geometry: { type: "Polygon"; coordinates: number[][][] };
  properties: Record<string, unknown>;
}

export interface GeoJSONFeatureCollection {
  type: "FeatureCollection";
  features: GeoJSONPolygonFeature[];
}
