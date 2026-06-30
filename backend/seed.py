"""
Run on every container start. Creates tables if missing, and inserts
one demo property with 3 zones only if the database is empty —
safe to re-run, won't duplicate data on restarts.
"""
from app import create_app
from app.extensions import db
from app.models import User, Property, Zone
from geoalchemy2.shape import from_shape
from shapely.geometry import Polygon

app = create_app()

with app.app_context():
    db.session.execute(db.text("CREATE EXTENSION IF NOT EXISTS postgis"))
    db.session.commit()
    db.create_all()

    if Property.query.first() is None:
        demo_user = User.query.filter_by(email="demo@terrasync.com").first()
        if not demo_user:
            demo_user = User(email="demo@terrasync.com")
            demo_user.set_password("password123")
            db.session.add(demo_user)
            db.session.commit()

        # Roughly Bengaluru coordinates
        prop = Property(
            name="Bengaluru Golf Club",
            type="Golf Course",
            total_acreage=120,
            notes="Demo seed property.",
            owner_id=demo_user.id,
        )
        db.session.add(prop)
        db.session.commit()

        zones_data = [
            (
                "Front Nine Fairway", "Fairway", 4, "Active",
                Polygon([
                    (77.5946, 12.9716), (77.5966, 12.9716),
                    (77.5966, 12.9736), (77.5946, 12.9736),
                    (77.5946, 12.9716),
                ]),
            ),
            (
                "Back Nine Rough", "Rough", 1, "Active",
                Polygon([
                    (77.5970, 12.9716), (77.6000, 12.9716),
                    (77.6000, 12.9750), (77.5970, 12.9750),
                    (77.5970, 12.9716),
                ]),
            ),
            (
                "Clubhouse Perimeter", "Perimeter", 2, "Active",
                Polygon([
                    (77.5940, 12.9700), (77.5955, 12.9700),
                    (77.5955, 12.9712), (77.5940, 12.9712),
                    (77.5940, 12.9700),
                ]),
            ),
        ]

        for name, ztype, mowers, status, poly in zones_data:
            zone = Zone(
                property_id=prop.id,
                name=name,
                zone_type=ztype,
                mower_count=mowers,
                status=status,
                geom=from_shape(poly, srid=4326),
            )
            db.session.add(zone)

        db.session.commit()
        print("Seeded demo property with 3 zones.")
    else:
        print("Data already present, skipping seed.")
