"""
Fetch and simplify official CAOP GeoJSON boundaries for the 11 municipalities
of the Região Autónoma da Madeira (Madeira + Porto Santo) in WGS84.
Writes atlas-piddar/src/data/madeira_geo.json.
"""
import json
import math
import urllib.request
from pathlib import Path

OUT_PATH = Path(__file__).resolve().parent.parent / "src" / "data" / "madeira_geo.json"

MADEIRA_CONCELHOS = {
    "Calheta": "Calheta",
    "Calheta (R.A.M.)": "Calheta",
    "Câmara de Lobos": "Câmara de Lobos",
    "Funchal": "Funchal",
    "Machico": "Machico",
    "Ponta do Sol": "Ponta do Sol",
    "Porto Moniz": "Porto Moniz",
    "Porto Santo": "Porto Santo",
    "Ribeira Brava": "Ribeira Brava",
    "Santa Cruz": "Santa Cruz",
    "Santana": "Santana",
    "São Vicente": "São Vicente",
}


def fetch_json(url: str):
    req = urllib.request.Request(url, headers={"User-Agent": "AtlasPIDDAR/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def perpendicular_distance(pt, line_start, line_end):
    x, y = pt
    x1, y1 = line_start
    x2, y2 = line_end
    dx, dy = x2 - x1, y2 - y1
    if dx == 0 and dy == 0:
        return math.hypot(x - x1, y - y1)
    t = max(0.0, min(1.0, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)))
    return math.hypot(x - (x1 + t * dx), y - (y1 + t * dy))


def douglas_peucker(points, epsilon):
    if len(points) <= 3:
        return points
    dmax = 0.0
    index = 0
    for i in range(1, len(points) - 1):
        d = perpendicular_distance(points[i], points[0], points[-1])
        if d > dmax:
            index = i
            dmax = d
    if dmax > epsilon:
        left = douglas_peucker(points[: index + 1], epsilon)
        right = douglas_peucker(points[index:], epsilon)
        return left[:-1] + right
    return [points[0], points[-1]]


def simplify_ring(ring, epsilon=0.0012):
    if len(ring) <= 5:
        return [[round(p[0], 4), round(p[1], 4)] for p in ring]
    simplified = douglas_peucker(ring, epsilon)
    if len(simplified) < 4:
        return []
    if simplified[0] != simplified[-1]:
        simplified.append(simplified[0])
    return [[round(p[0], 4), round(p[1], 4)] for p in simplified]


def filter_and_simplify_geometry(geom, concelho_name: str):
    """Simplify polygons and drop tiny islets/Desertas/Selvagens far from main islands."""
    gtype = geom["type"]
    polys = [geom["coordinates"]] if gtype == "Polygon" else geom["coordinates"]
    kept = []
    for poly in polys:
        outer = poly[0]
        # Compute bounding box to drop Selvagens (lat < 31.5) and Desertas (lon > -16.65 and lat < 32.6)
        lons = [p[0] for p in outer]
        lats = [p[1] for p in outer]
        min_lon, max_lon = min(lons), max(lons)
        min_lat, max_lat = min(lats), max(lats)
        # Skip Selvagens
        if max_lat < 32.0:
            continue
        # Skip Desertas (belong to Santa Cruz, located south-east of Madeira around lat 32.4-32.58, lon -16.58 to -16.46)
        if concelho_name == "Santa Cruz" and max_lat < 32.60:
            continue
        # Drop tiny rock islets (< ~0.004 deg span)
        if (max_lon - min_lon) < 0.004 and (max_lat - min_lat) < 0.004:
            continue
        simp_outer = simplify_ring(outer, epsilon=0.0011)
        if len(simp_outer) >= 4:
            kept.append([simp_outer])
    if not kept:
        return None
    if len(kept) == 1:
        return {"type": "Polygon", "coordinates": kept[0]}
    return {"type": "MultiPolygon", "coordinates": kept}


def discover_and_download():
    candidates = [
        "https://raw.githubusercontent.com/nmota/caop_GeoJSON/master/geograficas/Madeira/MadeiraConcelhos.geojson",
    ]

    for url in candidates:
        try:
            print("Trying:", url)
            data = fetch_json(url)
            feats = data.get("features", [])
            if not feats:
                continue
            matched = []
            for f in feats:
                props = f.get("properties", {}) or {}
                raw_name = (
                    props.get("Concelho")
                    or props.get("CONCELHO")
                    or props.get("Municipio")
                    or props.get("MUNICIPIO")
                    or props.get("NAME_2")
                    or props.get("name")
                    or props.get("Designacao")
                    or ""
                )
                distrito = str(
                    props.get("Distrito")
                    or props.get("DISTRITO")
                    or props.get("Ilha")
                    or props.get("ILHA")
                    or props.get("NAME_1")
                    or ""
                )
                # Disambiguate Calheta (Madeira vs Açores) by longitude or distrito
                norm = MADEIRA_CONCELHOS.get(raw_name.strip())
                if not norm:
                    continue
                if norm == "Calheta":
                    # Check if it's in Madeira (lon around -17.2) vs Azores (lon around -28)
                    geom_str = json.dumps(f["geometry"])
                    if "-28." in geom_str or "-27." in geom_str or "Açores" in distrito or "Jorge" in distrito:
                        continue
                # Verify coordinates are WGS84 (lon between -18 and -15)
                geom = f["geometry"]
                # Extract first coordinate
                c = geom["coordinates"]
                while isinstance(c[0], list):
                    c = c[0]
                if not (-18.5 < c[0] < -15.5 and 32.0 < c[1] < 33.5):
                    continue
                simp = filter_and_simplify_geometry(geom, norm)
                if simp:
                    island = "Porto Santo" if norm == "Porto Santo" else "Madeira"
                    matched.append({
                        "type": "Feature",
                        "properties": {
                            "concelho": norm,
                            "ilha": island,
                        },
                        "geometry": simp,
                    })
            # Deduplicate by concelho
            by_name = {}
            for m in matched:
                by_name[m["properties"]["concelho"]] = m
            if len(by_name) == 11:
                print(f"SUCCESS! Found all 11 RAM municipalities from {url}")
                out = {
                    "type": "FeatureCollection",
                    "features": [by_name[k] for k in sorted(by_name.keys())],
                }
                OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
                OUT_PATH.write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
                print(f"Wrote {OUT_PATH} ({OUT_PATH.stat().st_size / 1024:.1f} KB)")
                return True
            else:
                print(f"  Matched {len(by_name)}/11 municipalities ({sorted(by_name.keys())})")
        except Exception as e:
            print("  Failed:", e)
    return False


if __name__ == "__main__":
    ok = discover_and_download()
    if not ok:
        raise SystemExit("Could not fetch all 11 RAM municipalities GeoJSON.")
