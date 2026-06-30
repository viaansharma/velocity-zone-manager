from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from .extensions import db
from .models import Property, PROPERTY_TYPES

properties_bp = Blueprint("properties", __name__, url_prefix="/properties")


@properties_bp.get("")
@jwt_required()
def list_properties():
    user_id = get_jwt_identity()
    q = Property.query.filter_by(owner_id=user_id)

    search = request.args.get("search")
    type_filter = request.args.get("type")
    if search:
        q = q.filter(Property.name.ilike(f"%{search}%"))
    if type_filter:
        q = q.filter(Property.type == type_filter)

    properties = q.order_by(Property.created_at.desc()).all()
    return jsonify([p.to_dict() for p in properties])


@properties_bp.post("")
@jwt_required()
def create_property():
    user_id = get_jwt_identity()
    data = request.get_json(silent=True) or {}

    name = (data.get("name") or "").strip()
    ptype = data.get("type")
    if not name:
        return jsonify({"error": "Property name is required."}), 400
    if ptype not in PROPERTY_TYPES:
        return jsonify({"error": f"type must be one of {PROPERTY_TYPES}."}), 400

    prop = Property(
        name=name,
        type=ptype,
        total_acreage=data.get("total_acreage") or 0,
        notes=data.get("notes") or "",
        owner_id=user_id,
    )
    db.session.add(prop)
    db.session.commit()
    return jsonify(prop.to_dict()), 201


def _get_owned_property_or_404(property_id, user_id):
    prop = Property.query.filter_by(id=property_id, owner_id=user_id).first()
    return prop


@properties_bp.get("/<property_id>")
@jwt_required()
def get_property(property_id):
    prop = _get_owned_property_or_404(property_id, get_jwt_identity())
    if not prop:
        return jsonify({"error": "Property not found."}), 404
    return jsonify(prop.to_dict())


@properties_bp.put("/<property_id>")
@jwt_required()
def update_property(property_id):
    prop = _get_owned_property_or_404(property_id, get_jwt_identity())
    if not prop:
        return jsonify({"error": "Property not found."}), 404

    data = request.get_json(silent=True) or {}
    if "name" in data:
        if not str(data["name"]).strip():
            return jsonify({"error": "Property name cannot be empty."}), 400
        prop.name = data["name"].strip()
    if "type" in data:
        if data["type"] not in PROPERTY_TYPES:
            return jsonify({"error": f"type must be one of {PROPERTY_TYPES}."}), 400
        prop.type = data["type"]
    if "total_acreage" in data:
        prop.total_acreage = data["total_acreage"]
    if "notes" in data:
        prop.notes = data["notes"]

    db.session.commit()
    return jsonify(prop.to_dict())


@properties_bp.delete("/<property_id>")
@jwt_required()
def delete_property(property_id):
    prop = _get_owned_property_or_404(property_id, get_jwt_identity())
    if not prop:
        return jsonify({"error": "Property not found."}), 404
    db.session.delete(prop)
    db.session.commit()
    return jsonify({"deleted": True})
