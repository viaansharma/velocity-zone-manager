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
- Backend API: http://localhost:5001
- Postgres: localhost:5432 (user/pass/db: `velocity`/`velocity`/`velocity`)

Note: the backend is mapped to host port **5001** (not 5000) because port 5000 is
occupied by macOS's AirPlay Receiver on most Macs. Inside the Docker network the
backend still runs on port 5000; only the host-side mapping changed. The frontend's
`VITE_API_URL` is set accordingly in `docker-compose.yml`.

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
to `/login` if no token/user is present in `AuthContext`. Access token lifetime is set
to 7 days (`JWT_ACCESS_TOKEN_EXPIRES` in `app/__init__.py`) instead of the
Flask-JWT-Extended default of 15 minutes — the default caused every request to start
silently failing with 401 mid-way through a manual testing session, which looked like
an auth bug but was actually just the token expiring.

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

### Q1 — Which AI tool(s), and for what specifically?

I used Claude (Claude.ai, Sonnet) for the full build. Specifically: scaffolding the
Flask backend (app factory, SQLAlchemy/GeoAlchemy2 models, JWT auth routes, the
Property/Zone CRUD routes, the GeoJSON import/export endpoints), scaffolding the React
+ TypeScript + OpenLayers frontend (the `ZoneMap` component handling draw/modify/
zoom-to-extent, the `AuthContext`, the Axios API client, and the page components), and
writing the `docker-compose.yml` + Dockerfiles. I also used it interactively for
debugging two real runtime issues that only showed up once I actually ran the stack
locally: a port conflict during `docker compose up`, and a 401 error when creating
zones.

### Q2 — One example of AI output you accepted with no changes

**Prompt:** "Docker reported: `Error response from daemon: ports are not available:
exposing port TCP 0.0.0.0:5000 -> 127.0.0.1:0: listen tcp 0.0.0.0:5000: bind: address
already in use` — here's my full `docker compose up --build` output, help me fix it."

**Output used as-is:** remap the backend service's host port from `5000:5000` to
`5001:5000` in `docker-compose.yml`, and update the frontend's `VITE_API_URL`
environment variable from `http://localhost:5000` to `http://localhost:5001` to match.
The diagnosis (port 5000 is occupied by macOS's AirPlay Receiver, not by Docker itself)
and the fix were both correct on the first attempt — I applied both edits directly with
no changes.

### Q3 — One example of AI output you rejected or significantly edited

When zone creation started returning 401 errors, I pasted backend logs showing
`POST /properties/.../zones HTTP/1.1" 401`. The first diagnosis offered was that the
frontend's Axios interceptor might be failing to attach the `Authorization` header on
that specific POST call, and it suggested I inspect the Network tab to confirm whether
the header was present. I did that, and it turned out the header *was* present — but
when I screenshotted the full Network tab, it showed every single request (including
GET requests for the zone list and export, which had worked moments earlier in the same
session) failing with 401, not just zone creation. That ruled out a frontend bug
specific to the POST call. The actual cause was that Flask-JWT-Extended's default
token lifetime is 15 minutes, and my testing session had run longer than that, so the
token had simply expired. The fix was to set `JWT_ACCESS_TOKEN_EXPIRES` to a longer
value in `app/__init__.py`, not anything related to how the frontend sends headers. I
caught the mismatch myself by noticing that *all* endpoints were failing at once, not
just the one being actively debugged, which is what pointed toward an expired token
rather than a per-request bug.

### Q4 — One part you did yourself, and why AI wasn't the right tool there

Actually clicking through the running app in the browser — drawing zones on the map,
dragging vertices to edit them, refreshing the page to confirm edits persisted,
uploading/downloading GeoJSON files, and triggering the zero-mower validation error to
see the real error message — was all done by hand. AI can scaffold correct-looking code,
but it can't click an OpenLayers map or visually confirm that a polygon redraws in the
right color after an edit; that kind of end-to-end behavioral verification only happens
by actually using the product, which is also exactly the kind of check the "don't
submit without testing `docker compose up --build` end to end" rule in the brief is
getting at.