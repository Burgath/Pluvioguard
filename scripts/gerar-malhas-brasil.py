import shapefile, json
from shapely.geometry import shape, MultiPolygon, Polygon
from shapely.ops import unary_union

KX, LON0, LAT0, PADU = 88, -57.8, -22.4, 20
TOL_UF = 0.2   # estados: detalhe maior não é necessário
TOL_MUN = 0.03 # municípios: tolerância baixa, senão as formas colapsam em triângulos

def to_xy(lon, lat):
    return (PADU + (lon - LON0) * KX, PADU + (LAT0 - lat) * 100)

def b36(n):
    if n == 0: return "0"
    sign = "-" if n < 0 else ""
    n = abs(n); digs = ""
    while n: n, r = divmod(n, 36); digs = "0123456789abcdefghijklmnopqrstuvwxyz"[r] + digs
    return sign + digs

def encode_rings(polys):
    out = []
    for poly in polys:
        rings = [poly.exterior] + list(poly.interiors)
        for ring in rings:
            pts = [(round(x * 10), round(y * 10)) for x, y in ring.coords]
            # remove repetidos consecutivos e o último (fecha com Z)
            clean = []
            for p in pts:
                if not clean or clean[-1] != p: clean.append(p)
            if len(clean) > 1 and clean[0] == clean[-1]: clean.pop()
            if len(clean) < 3: continue
            parts = [b36(clean[0][0]), b36(clean[0][1])]
            px, py = clean[0]
            for x, y in clean[1:]:
                parts += [b36(x - px), b36(y - py)]; px, py = x, y
            out.append(" ".join(parts))
    return "|".join(out)

def to_poly_list(geom):
    if geom.geom_type == "Polygon": return [geom]
    return list(geom.geoms)

def project(geom):
    from shapely.ops import transform
    return transform(lambda x, y, z=None: to_xy(x, y), geom)

# UFs
ufr = shapefile.Reader("/home/claude/malhas/BR_UF_2025/BR_UF_2025", encoding="utf-8")
uf_cod = {}
ufs_out = []
for sr, rec in zip(ufr.shapes(), ufr.records()):
    g = shape(sr.__geo_interface__)
    if not g.is_valid: g = g.buffer(0)
    g = project(g.simplify(TOL_UF, preserve_topology=True))
    uf_cod[rec[0]] = rec[2]
    ufs_out.append([rec[2], rec[1], encode_rings(to_poly_list(g))])
json.dump(ufs_out, open("/home/claude/gerado/ufs.json", "w"), ensure_ascii=False)

# Municípios
mr = shapefile.Reader("/home/claude/malhas/BR_Municipios_2025/BR_Municipios_2025", encoding="utf-8")
fields = [f[0] for f in mr.fields[1:]]
ix = {n: i for i, n in enumerate(fields)}
RAW = []; erros = 0
for sr, rec in zip(mr.shapes(), mr.records()):
    try:
        g = shape(sr.__geo_interface__)
        if not g.is_valid: g = g.buffer(0)
        gp = project(g.simplify(TOL_MUN, preserve_topology=True))
        rp = gp.representative_point()
        polys = to_poly_list(gp)
        enc = encode_rings(polys)
        RAW.append([str(rec[ix["CD_MUN"]]), rec[ix["NM_MUN"]], round(rp.x, 1), round(rp.y, 1), enc, rec[ix["SIGLA_UF"]]])
    except Exception as e:
        erros += 1
with open("/home/claude/gerado/geo-brasil.js", "w", encoding="utf-8") as f:
    f.write("/* Contornos oficiais dos municípios do Brasil (IBGE, malha 2025), simplificados. */\n")
    f.write("var RAW=" + json.dumps(RAW, ensure_ascii=False, separators=(",", ":")) + ";\n")
with open("/home/claude/gerado/uf-brasil.js", "w", encoding="utf-8") as f:
    f.write("/* Contornos dos estados e do DF (IBGE, malha 2025). */\n")
    f.write("var UFS=" + json.dumps(ufs_out, ensure_ascii=False, separators=(",", ":")) + ";\n")
print("municipios:", len(RAW), "erros:", erros, "ufs:", len(ufs_out))
