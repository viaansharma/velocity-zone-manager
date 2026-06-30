from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from shapely.geometry import shape, mapping
from geoalchemy2.shape import from_shape, to_shape

from .extensions import db
from .models import Property, Zone
from .validators import validate_zone_payload, compute_acreage_and_flag, ValidationError

zones_bp = Blueprint("zones", __name__, url_prefix="/properties/<property_id>/zones")


def _owned_property(property_id, user_id):
    return Property.query.filter_by(id=property_id, owner_id=user_id).first()


def _zone_response(zone: Zone):
    acreage, understaffed = compute_acreage_and_flag(zone)
    return zone.to_dict(acreage=acreage, understaffed=understaffed)


@zones_bp.get("")
@jwt_required()
def list_zones(property_id):
    prop = _owned_property(property_id, get_jwt_identity())
    if not prop:
        return jsonify({"error": "Property not found."}), 404
    zones = Zone.query.filter_by(property_id=property_id).all()
    return jsonify([_zone_response(z) for z in zones])


@zones_bp.post("")
@jwt_required()
def create_zone(property_id):
    prop = _owned_property(property_id, get_jwt_identity())
    if not prop:
        return jsonify({"error": "Property not found."}), 404

    data = request.get_json(silent=True) or {}
    try:
        validate_zone_payload(data, partial=False)
    except ValidationError as e:
        return jsonify({"error": e.message}), e.status_code

    geom_shape = shape(data["geometry"])
    zone = Zone(
        property_id=property_id,
        name=data["name"].strip(),
        zone_type=data["zone_type"],
        mower_count=data["mower_count"],
        status=data["status"],
        geom=from_shape(geom_shape, srid=4326),
    )
    db.session.add(zone)
    db.session.commit()
    return jsonify(_zone_response(zone)), 201


@zones_bp.put("/<zone_id>")
@jwt_required()
def update_zone(property_id, zone_id):
    prop = _owned_property(property_id, get_jwt_identity())
    if not prop:
        return jsonify({"error": "Property not found."}), 404
    zone = Zone.query.filter_by(id=zone_id, property_id=property_id).first()
    if not zone:
        return jsonify({"error": "Zone not found."}), 404

    data = request.get_json(silent=True) or {}
    try:
        validate_zone_payload(data, partial=True)
    except ValidationError as e:
        return jsonify({"error": e.message}), e.status_code

    if "name" in data:
        zone.name = data["name"].strip()
    if "zone_type" in data:
        zone.zone_type = data["zone_type"]
    if "status" in data:
        zone.status = data["status"]
    if "mower_count" in data:
        zone.mower_count = data["mower_count"]
    if "geometry" in data:
        zone.geom = from_shape(shape(data["geometry"]), srid=4326)

    db.session.commit()
    return jsonify(_zone_response(zone))


@zones_bp.delete("/<zone_id>")
@jwt_required()
def delete_zone(property_id, zone_id):
    prop = _owned_property(property_id, get_jwt_identity())
    if not prop:
        return jsonify({"error": "Property not found."}), 404
    zone = Zone.query.filter_by(id=zone_id, property_id=property_id).first()
    if not zone:
        return jsonify({"error": "Zone not found."}), 404
    db.session.delete(zone)
    db.session.commit()
    return jsonify({"deleted": True})


@zones_bp.get("/summary")
@jwt_required()
def zones_summary(property_id):
    prop = _owned_property(property_id, get_jwt_identity())
    if not prop:
        return jsonify({"error": "Property not found."}), 404

    zones = Zone.query.filter_by(property_id=property_id).all()
    total_acreage = 0.0
    total_mowers = 0
    understaffed_count = 0
    for z in zones:
        acreage, understaffed = compute_acreage_and_flag(z)
        total_acreage += acreage
        total_mowers += z.mower_count
        if understaffed:
            understaffed_count += 1

    return jsonify({
        "total_zones": len(zones),
        "total_acreage": round(total_acreage, 3),
        "total_mowers": total_mowers,
        "understaffed_count": understaffed_count,
    })


@zones_bp.get("/export")
@jwt_required()
def export_zones(property_id):
    prop = _owned_property(property_id, get_jwt_identity())
    if not prop:
        return jsonify({"error": "Property not found."}), 404

    zones = Zone.query.filter_by(property_id=property_id).all()
    features = []
    for z in zones:
        acreage, understaffed = compute_acreage_and_flag(z)
        geom_shape = to_shape(z.geom)
        features.append({
            "type": "Feature",
            "geometry": mapping(geom_shape),
            "properties": {
                "id": z.id,
                "name": z.name,
                "zone_type": z.zone_type,
                "mower_count": z.mower_count,
                "status": z.status,
                "acreage": round(acreage, 3),
                "understaffed": understaffed,
            },
        })

    return jsonify({"type": "FeatureCollection", "features": features})


@zones_bp.post("/import")
@jwt_required()
def import_zones(property_id):
    prop = _owned_property(property_id, get_jwt_identity())
    if not prop:
        return jsonify({"error": "Property not found."}), 404

    data = request.get_json(silent=True) or {}
    if data.get("type") != "FeatureCollection" or not isinstance(data.get("features"), list):
        return jsonify({"error": "Uploaded file must be a valid GeoJSON FeatureCollection."}), 400

    created = []
    errors = []
    for idx, feature in enumerate(data["features"]):
        geometry = feature.get("geometry")
        props = feature.get("properties") or {}
        if not geometry or geometry.get("type") != "Polygon":
            errors.append(f"Feature {idx}: only Polygon geometries are supported, got {geometry.get('type') if geometry else 'none'}.")
            continue

        payload = {
            "name": props.get("name") or f"Imported Zone {idx + 1}",
            "zone_type": props.get("zone_type") or "Fairway",
            "mower_count": props.get("mower_count") if isinstance(props.get("mower_count"), int) else 1,
            "status": props.get("status") or "Active",
            "geometry": geometry,
        }
        try:
            validate_zone_payload(payload, partial=False)
        except ValidationError as e:
            errors.append(f"Feature {idx}: {e.message}")
            continue

        zone = Zone(
            property_id=property_id,
            name=payload["name"],
            zone_type=payload["zone_type"],
            mower_count=payload["mower_count"],
            status=payload["status"],
            geom=from_shape(shape(geometry), srid=4326),
        )
        db.session.add(zone)
        created.append(zone)

    db.session.commit()
    return jsonify({
        "imported": len(created),
        "errors": errors,
        "zones": [_zone_response(z) for z in created],
    }), 201 if created else 400
