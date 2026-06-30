import uuid
import bcrypt
from datetime import datetime
from geoalchemy2 import Geometry
from .extensions import db


def gen_uuid():
    return str(uuid.uuid4())


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.String, primary_key=True, default=gen_uuid)
    email = db.Column(db.String, unique=True, nullable=False, index=True)
    password_hash = db.Column(db.String, nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    def set_password(self, raw_password: str):
        self.password_hash = bcrypt.hashpw(
            raw_password.encode("utf-8"), bcrypt.gensalt()
        ).decode("utf-8")

    def check_password(self, raw_password: str) -> bool:
        return bcrypt.checkpw(
            raw_password.encode("utf-8"), self.password_hash.encode("utf-8")
        )

    def to_dict(self):
        return {"id": self.id, "email": self.email}


PROPERTY_TYPES = ("Golf Course", "Airport", "Corporate Campus", "Other")
ZONE_TYPES = ("Fairway", "Rough", "Perimeter", "Exclusion")
ZONE_STATUSES = ("Active", "Inactive")


class Property(db.Model):
    __tablename__ = "properties"

    id = db.Column(db.String, primary_key=True, default=gen_uuid)
    name = db.Column(db.String, nullable=False)
    type = db.Column(db.String, nullable=False)
    total_acreage = db.Column(db.Float, nullable=False, default=0)
    notes = db.Column(db.Text, default="")
    owner_id = db.Column(db.String, db.ForeignKey("users.id"), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    zones = db.relationship(
        "Zone", backref="property", cascade="all, delete-orphan", lazy="select"
    )

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "type": self.type,
            "total_acreage": self.total_acreage,
            "notes": self.notes,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class Zone(db.Model):
    __tablename__ = "zones"

    id = db.Column(db.String, primary_key=True, default=gen_uuid)
    property_id = db.Column(
        db.String, db.ForeignKey("properties.id"), nullable=False, index=True
    )
    name = db.Column(db.String, nullable=False)
    zone_type = db.Column(db.String, nullable=False)
    mower_count = db.Column(db.Integer, nullable=False, default=0)
    status = db.Column(db.String, nullable=False, default="Active")
    # Stored as PostGIS geometry, SRID 4326 (WGS84 lon/lat — matches GeoJSON)
    geom = db.Column(Geometry(geometry_type="POLYGON", srid=4326), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    def to_dict(self, acreage=None, understaffed=None):
        return {
            "id": self.id,
            "property_id": self.property_id,
            "name": self.name,
            "zone_type": self.zone_type,
            "mower_count": self.mower_count,
            "status": self.status,
            "acreage": round(acreage, 3) if acreage is not None else None,
            "understaffed": understaffed,
        }
