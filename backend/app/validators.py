"""
Shared business logic for zones.
TER-S02 requires this NOT be duplicated between create/update routes,
so both call into validate_zone_payload() and compute_acreage_and_flag().
"""
from shapely.geometry import shape
from geoalchemy2.shape import to_shape
from .extensions import db
from sqlalchemy import func

from .models import Zone, ZONE_TYPES, ZONE_STATUSES


class ValidationError(Exception):
    def __init__(self, message: str, status_code: int = 400):
        self.message = message
        self.status_code = status_code
        super().__init__(message)


def validate_zone_payload(data: dict, partial: bool = False):
    """
    Raises ValidationError with a human-readable message on any bad input.
    partial=True allows PUT requests to omit fields that aren't being changed.
    """
    if not partial or "name" in data:
        if not data.get("name") or not str(data["name"]).strip():
            raise ValidationError("Zone name is required.")

    if not partial or "zone_type" in data:
        if data.get("zone_type") not in ZONE_TYPES:
            raise ValidationError(f"zone_type must be one of {ZONE_TYPES}.")

    if not partial or "status" in data:
        if data.get("status") not in ZONE_STATUSES:
            raise ValidationError(f"status must be one of {ZONE_STATUSES}.")

    if not partial or "mower_count" in data:
        mower_count = data.get("mower_count")
        if mower_count is None or not isinstance(mower_count, int) or mower_count < 0:
            raise ValidationError("mower_count must be a non-negative integer.")
        if mower_count == 0:
            raise ValidationError("A zone must have at least one assigned mower.")

    if not partial or "geometry" in data:
        geometry = data.get("geometry")
        if not geometry:
            raise ValidationError("A polygon geometry is required.")
        try:
            geom = shape(geometry)
        except Exception:
            raise ValidationError("Invalid GeoJSON polygon geometry.")
        if geom.geom_type != "Polygon":
            raise ValidationError("Zone geometry must be a Polygon.")
        if not geom.is_valid:
            raise ValidationError("Polygon geometry is self-intersecting or invalid.")


def compute_acreage_and_flag(zone: Zone):
    """Returns (acreage_in_acres, understaffed_bool). Understaffed is computed, never stored."""
    sq_meters = db.session.scalar(func.ST_Area(func.ST_GeogFromWKB(zone.geom)))
    acreage = (sq_meters or 0) / 4046.8564224
    understaffed = acreage > (zone.mower_count * 2)
    return acreage, understaffed
