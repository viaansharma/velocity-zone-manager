# Velocity Zone Manager

A full-stack zone management tool for TerraSync's robotic mower fleet platform.
Built for Ottermap × TerraSync Round 2 (TER-S01 + TER-S02).

## Stack

- **Frontend:** React 18 + TypeScript (strict), OpenLayers (raw, no wrapper), Tailwind CSS, Axios, React Router
- **Backend:** Flask, Flask-SQLAlchemy, GeoAlchemy2, Flask-JWT-Extended, Shapely
- **Database:** PostgreSQL + PostGIS
- **Infra:** Docker Compose (3 services: frontend, backend, postgres)

## Running it

From a clean checkout:

```bash
docker compose up --build
```

- Frontend: http://localhost:5173
- Backend API: http://localhost:5000
- Postgres: localhost:5432 (user/pass/db: `velocity`/`velocity`/`velocity`)

On first boot, `seed.py` runs automatically (via the backend service's `command` in
`docker-compose.yml`), creates the PostGIS extension, runs `db.create_all()`, and —
if no properties exist yet — inserts one demo property ("Bengaluru Golf Club") with
3 pre-drawn zones, owned by a demo user:

- **email:** `demo@terrasync.com`
- **password:** `password123`

The login page pre-fills these credentials for convenience. The seed is idempotent —
restarting the stack won't duplicate data.

## Design decisions

### Geometry storage: PostGIS, not JSONB

Zone polygons are stored as `Geometry(Polygon, 4326)` columns via GeoAlchemy2, not as
raw JSONB. This was a deliberate tradeoff:

- **Acreage** is computed with `ST_Area(ST_GeogFromWKB(geom))`, casting to `geography`
  so the area calculation accounts for the curvature of the earth and is accurate
  regardless of latitude — a JSONB + Shapely-in-Python approach would need an equivalent
  projection step to avoid wildly wrong areas, or accept approximate planar math.
- It sets up the **zone conflict detection bonus** (`ST_Intersects`) and spatial indexing
  (GiST) for free, without restructuring storage later.
- Cost: requires the `postgis/postgis` Docker image instead of plain `postgres`, and
  GeoAlchemy2 as a dependency. Given the domain (real-world geospatial polygons), this
  was worth it over a JSONB shortcut.

### Understaffed flag is computed, not stored

Per TER-S02, `understaffed` is calculated on every API response
(`acreage > mower_count * 2`) inside `compute_acreage_and_flag()` in
`backend/app/validators.py` — never written to the `zones` table. This avoids the flag
going stale if a property's geometry or mower count changes without a write path that
remembers to recompute it.

### Validation logic — single source of truth

`validate_zone_payload()` in `backend/app/validators.py` is called by `create_zone`,
`update_zone`, and `import_zones` (GeoJSON upload) — all three routes in
`backend/app/routes_zones.py`. None of them duplicate the mower-count-zero check or
geometry validation independently.

### Auth

JWT issued on signup/login, stored in `localStorage` on the frontend, attached via an
Axios request interceptor. Protected routes (`/properties`, `/properties/:id`) redirect
to `/login` if no token/user is present in `AuthContext`.

## API

All endpoints from the required contract are implemented — see `backend/app/routes_*.py`.
Error responses are always `{"error": "human readable message"}` with an appropriate
HTTP status code (400 for validation, 401 for bad auth, 404 for missing resources).

## Tests

```bash
docker compose exec backend pytest
```

Covers signup/login and the TER-S02 zero-mower-count rejection (`backend/test_app.py`).

## Known limitations / honest notes

- Zone ownership is scoped to the Property's owner — there's no multi-user sharing of a
  single property in this version.
- The Modify interaction on the map currently lets you drag any vertex of any zone;
  there's no separate "select to edit" gate — clicking a zone and dragging a vertex
  edits it directly, then auto-saves on `modifyend`.
- No pagination on `/properties` — fine at demo scale, would need it for a real fleet
  with hundreds of properties.

---

## AI Workflow

*(Fill this in honestly based on your actual process — this section is scored and a
generic answer scores the same as leaving it blank. Below is the structure to fill in,
with notes on what a strong answer looks like for each question.)*

### Q1 — Which AI tool(s), and for what specifically?

> Replace with your real answer. Be specific per task, e.g.: "Claude (claude.ai) for
> scaffolding the GeoAlchemy2 model layer and the OpenLayers Draw/Modify interaction
> wiring, since I hadn't used either library before. GitHub Copilot for autocompleting
> repetitive Flask route boilerplate (the CRUD pattern across properties/zones)."

### Q2 — One example of AI output you accepted with no changes

> Paste your actual prompt and the actual output you used verbatim. Example shape:
> **Prompt:** "Write a Flask error handler that returns JSON instead of HTML for 404
> and 500 errors."
> **Output used as-is:** the `@app.errorhandler(404)` / `@app.errorhandler(500)` pair
> in `app/__init__.py`.

### Q3 — One example of AI output you rejected or significantly edited

> This is the most heavily weighted sub-question — be concrete about *why* it was wrong.
> Example shape: "I asked for the acreage calculation and got a planar Shapely `.area`
> computed directly on lon/lat coordinates, which is wrong — degrees aren't a unit of
> area, so the number was nonsense at any real-world scale. I rewrote it to use
> `ST_Area` on a `geography` cast in PostGIS instead, which respects the earth's
> curvature."

### Q4 — One part you did yourself, and why AI wasn't the right tool

> Example shape: "Deciding between PostGIS and JSONB for geometry storage. This was an
> architectural tradeoff specific to this domain's future requirements (conflict
> detection, accurate acreage) — not a coding task, so I reasoned through it myself
> rather than asking AI to pick, since the right answer depends on judgment calls about
> what TerraSync would need next, not retrievable facts."
# velocity-zone-manager
