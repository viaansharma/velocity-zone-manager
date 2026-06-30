import React, { useEffect, useRef } from "react";
import "ol/ol.css";
import Map from "ol/Map";
import View from "ol/View";
import TileLayer from "ol/layer/Tile";
import VectorLayer from "ol/layer/Vector";
import VectorSource from "ol/source/Vector";
import OSM from "ol/source/OSM";
import { Draw, Modify, Select } from "ol/interaction";
import { GeoJSON as OlGeoJSON } from "ol/format";
import { Style, Fill, Stroke } from "ol/style";
import { fromLonLat } from "ol/proj";
import type Feature from "ol/Feature";
import type { Zone } from "../types";

// India-centered default view, used when a property has no zones yet.
const DEFAULT_CENTER = fromLonLat([78.9629, 20.5937]);
const DEFAULT_ZOOM = 4.2;

const geojsonFormat = new OlGeoJSON({
  featureProjection: "EPSG:3857",
  dataProjection: "EPSG:4326",
});

function styleForZone(zone?: Zone, selected = false): Style {
  const understaffed = zone?.understaffed;
  const fill = understaffed ? "rgba(239,68,68,0.35)" : "rgba(34,197,94,0.25)";
  const stroke = selected ? "#2563eb" : understaffed ? "#dc2626" : "#16a34a";
  return new Style({
    fill: new Fill({ color: fill }),
    stroke: new Stroke({ color: stroke, width: selected ? 3 : 2 }),
  });
}

interface ZoneMapProps {
  zones: Zone[];
  // GeoJSON geometries keyed by zone id, kept separate from zone metadata
  // because geometry comes from the backend export endpoint.
  geometriesByZoneId: Record<string, GeoJSON.Geometry>;
  drawingEnabled: boolean;
  onDrawComplete: (geometry: GeoJSON.Geometry) => void;
  onZoneEdited: (zoneId: string, geometry: GeoJSON.Geometry) => void;
  onZoneSelected?: (zoneId: string | null) => void;
}

export default function ZoneMap({
  zones,
  geometriesByZoneId,
  drawingEnabled,
  onDrawComplete,
  onZoneEdited,
  onZoneSelected,
}: ZoneMapProps) {
  const mapRef = useRef<HTMLDivElement | null>(null);
  const mapObj = useRef<Map | null>(null);
  const vectorSource = useRef(new VectorSource());
  const drawInteraction = useRef<Draw | null>(null);
  const modifyInteraction = useRef<Modify | null>(null);

  // Initialize map once
  useEffect(() => {
    if (!mapRef.current) return;

    const vectorLayer = new VectorLayer({
      source: vectorSource.current,
      style: (feature) => {
        const zoneId = feature.get("zoneId");
        const zone = zones.find((z) => z.id === zoneId);
        return styleForZone(zone);
      },
    });

    const map = new Map({
      target: mapRef.current,
      layers: [new TileLayer({ source: new OSM() }), vectorLayer],
      view: new View({ center: DEFAULT_CENTER, zoom: DEFAULT_ZOOM }),
    });

    const modify = new Modify({ source: vectorSource.current });
    modify.on("modifyend", (e) => {
      e.features.forEach((f) => {
        const zoneId = f.get("zoneId");
        if (!zoneId) return;
        const geom = f.getGeometry();
        if (!geom) return;
        const geojson = JSON.parse(
          geojsonFormat.writeGeometry(geom)
        ) as GeoJSON.Geometry;
        onZoneEdited(zoneId, geojson);
      });
    });
    map.addInteraction(modify);
    modifyInteraction.current = modify;

    const select = new Select();
    select.on("select", (e) => {
      const feature = e.selected[0];
      onZoneSelected?.(feature ? feature.get("zoneId") : null);
    });
    map.addInteraction(select);

    mapObj.current = map;
    return () => map.setTarget(undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync zone geometries -> vector source whenever zones/geometries change
  useEffect(() => {
    vectorSource.current.clear();
    const features: Feature[] = [];

    for (const zone of zones) {
      const geometry = geometriesByZoneId[zone.id];
      if (!geometry) continue;
      const feature = geojsonFormat.readFeature({
        type: "Feature",
        geometry,
        properties: {},
      }) as Feature;
      feature.set("zoneId", zone.id);
      features.push(feature);
    }

    vectorSource.current.addFeatures(features);

    // Zoom to extent of all zones, or fall back to default India view
    if (mapObj.current) {
      const extent = vectorSource.current.getExtent();
      const isValidExtent =
        isFinite(extent[0]) && isFinite(extent[1]) &&
        isFinite(extent[2]) && isFinite(extent[3]);
      if (features.length > 0 && isValidExtent) {
        mapObj.current.getView().fit(extent, {
          padding: [40, 40, 40, 40],
          maxZoom: 18,
          duration: 300,
        });
      } else {
        mapObj.current.getView().setCenter(DEFAULT_CENTER);
        mapObj.current.getView().setZoom(DEFAULT_ZOOM);
      }
    }
  }, [zones, geometriesByZoneId]);

  // Toggle draw interaction
  useEffect(() => {
    const map = mapObj.current;
    if (!map) return;

    if (drawInteraction.current) {
      map.removeInteraction(drawInteraction.current);
      drawInteraction.current = null;
    }

    if (drawingEnabled) {
      const draw = new Draw({
        source: vectorSource.current,
        type: "Polygon",
      });
      draw.on("drawend", (e) => {
        const geom = e.feature.getGeometry();
        if (!geom) return;
        const geojson = JSON.parse(
          geojsonFormat.writeGeometry(geom)
        ) as GeoJSON.Geometry;
        onDrawComplete(geojson);
        // Remove the temp drawn feature; it'll be re-added once the
        // backend confirms creation and zones/geometriesByZoneId updates.
        vectorSource.current.removeFeature(e.feature);
      });
      map.addInteraction(draw);
      drawInteraction.current = draw;
    }
  }, [drawingEnabled, onDrawComplete]);

  return <div ref={mapRef} className="w-full h-full min-h-[500px]" />;
}
