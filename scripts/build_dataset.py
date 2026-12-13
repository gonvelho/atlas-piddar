"""
Build the unified PIDDAR dataset for Atlas PIDDAR from:
  1. PIDDAR_RAM_2026_Execucao_vs_Previsto.xlsx
  2. programacao_piddar.xlsx

Writes atlas-piddar/src/data/piddar_data.json
"""
import hashlib
import json
import math
import re
from collections import Counter, defaultdict
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent.parent
OUT_PATH = Path(__file__).resolve().parent.parent / "src" / "data" / "piddar_data.json"

EXCEL_EXEC = ROOT / "PIDDAR_RAM_2026_Execucao_vs_Previsto.xlsx"
EXCEL_PROG = ROOT / "programacao_piddar.xlsx"

# Centroids of the 11 municipalities of RAM (WGS84 lon, lat)
CONCELHO_CENTERS = {
    "Funchal": (-16.915, 32.660),
    "Câmara de Lobos": (-16.985, 32.680),
    "Ribeira Brava": (-17.058, 32.688),
    "Ponta do Sol": (-17.105, 32.695),
    "Calheta": (-17.185, 32.755),
    "Porto Moniz": (-17.175, 32.835),
    "São Vicente": (-17.040, 32.795),
    "Santana": (-16.905, 32.790),
    "Machico": (-16.770, 32.730),
    "Santa Cruz": (-16.820, 32.688),
    "Porto Santo": (-16.340, 33.065),
}

# Specific landmarks / parishes -> (concelho, lon, lat)
# Ordered from most specific to general
LOCATION_RULES = [
    # Porto Santo
    (r"\bpico castelo\b", "Porto Santo", -16.334, 33.081),
    (r"\bporto santo\b", "Porto Santo", -16.340, 33.062),
    (r"\bvila baleira\b", "Porto Santo", -16.334, 33.060),
    # Porto Moniz
    (r"\bporto moniz\b", "Porto Moniz", -17.170, 32.866),
    (r"\bseixal\b", "Porto Moniz", -17.107, 32.822),
    (r"\bribeira da janela\b", "Porto Moniz", -17.152, 32.845),
    (r"\bachadas da cruz\b", "Porto Moniz", -17.209, 32.843),
    # São Vicente
    (r"\bs[aã]o vicente\b", "São Vicente", -17.043, 32.802),
    (r"\bboaventura\b", "São Vicente", -16.973, 32.818),
    (r"\bponta delgada\b", "São Vicente", -16.993, 32.823),
    # Santana
    (r"\bsantana\b", "Santana", -16.883, 32.805),
    (r"\bfaial\b", "Santana", -16.850, 32.789),
    (r"\bs[aã]o jorge\b", "Santana", -16.906, 32.827),
    (r"\barco de s[aã]o jorge\b", "Santana", -16.948, 32.825),
    (r"\bs[aã]o roque do faial\b", "Santana", -16.854, 32.771),
    (r"\bilha\b.*\bsantana\b|\bpico ruivo\b|\bqueimadas\b", "Santana", -16.915, 32.785),
    # Machico
    (r"\bcani[çc]al\b", "Machico", -16.737, 32.738),
    (r"\bponta de s[aã]o louren[çc]o\b", "Machico", -16.705, 32.743),
    (r"\bporto da cruz\b", "Machico", -16.828, 32.773),
    (r"\bmachico\b", "Machico", -16.766, 32.719),
    (r"\b[aá]gua de pena\b", "Machico", -16.774, 32.703),
    (r"\bsanto ant[oó]nio da serra\b|\bsanto da serra\b", "Machico", -16.817, 32.724),
    # Santa Cruz
    (r"\baeroporto\b", "Santa Cruz", -16.778, 32.694),
    (r"\bcani[çc]o\b|\bgarajau\b|\breis magos\b", "Santa Cruz", -16.837, 32.649),
    (r"\bcamacha\b", "Santa Cruz", -16.845, 32.679),
    (r"\bgaula\b", "Santa Cruz", -16.814, 32.671),
    (r"\bsanta cruz\b", "Santa Cruz", -16.794, 32.688),
    (r"\bporto novo\b", "Santa Cruz", -16.809, 32.662),
    # Funchal
    (r"\beco parque do funchal\b|\bch[aã]o da lagoa\b|\bmonte\b", "Funchal", -16.903, 32.685),
    (r"\bporto do funchal\b|\bpontinha\b|\bfrente mar.*funchal\b", "Funchal", -16.912, 32.642),
    (r"\bhospital.*n[eé]lio\b|\bhospital central\b|\bhospital.*madeira\b|\bhcm\b", "Funchal", -16.925, 32.649),
    (r"\bfunchal\b|\bquinta magn[oó]lia\b|\bs[aã]o martinho\b|\bs[aã]o gon[çc]alo\b|\bsanto ant[oó]nio\b|\bs[aã]o pedro\b|\bs[aã]o roque\b|\bimaculado\b|\bse\b.*funchal|\bpestana j[uú]nior\b|\btecnopolo\b|\buniversidade da madeira\b|\bbarreiros\b|\blido\b|\bsocorros\b|\bpraia formosa\b", "Funchal", -16.912, 32.655),
    # Câmara de Lobos
    (r"\bcurral das freiras\b", "Câmara de Lobos", -16.968, 32.721),
    (r"\bestreito de c[aâ]mara de lobos\b", "Câmara de Lobos", -16.976, 32.662),
    (r"\bquinta grande\b|\bjardim da serra\b|\bcabo gir[aã]o\b", "Câmara de Lobos", -17.004, 32.665),
    (r"\bc[aâ]mara de lobos\b", "Câmara de Lobos", -16.977, 32.651),
    # Ribeira Brava
    (r"\bribeira brava\b", "Ribeira Brava", -17.064, 32.673),
    (r"\bserra de [aá]gua\b|\bencumeada\b", "Ribeira Brava", -17.022, 32.735),
    (r"\bcampan[aá]rio\b", "Ribeira Brava", -17.037, 32.668),
    (r"\btabua\b", "Ribeira Brava", -17.081, 32.681),
    # Ponta do Sol
    (r"\bponta do sol\b", "Ponta do Sol", -17.104, 32.681),
    (r"\bmadalena do mar\b", "Ponta do Sol", -17.136, 32.702),
    (r"\bcanhas\b", "Ponta do Sol", -17.115, 32.704),
    # Calheta
    (r"\bpaul do mar\b", "Calheta", -17.228, 32.758),
    (r"\bjardim do mar\b", "Calheta", -17.211, 32.739),
    (r"\bprazeres\b|\bfaj[aã] da ovelha\b|\bponta do pargo\b", "Calheta", -17.245, 32.790),
    (r"\barco da calheta\b|\bestreito da calheta\b", "Calheta", -17.152, 32.716),
    (r"\bcalheta\b|\braba[çc]al\b|\bpaul da serra\b", "Calheta", -17.175, 32.742),
]

DEPT_SHORT = {
    "42 – PGR": ("PGR", "Presidência do Governo Regional"),
    "43 – SRTAC": ("SRTAC", "Turismo, Ambiente e Cultura"),
    "44 – SRE": ("SRE", "Economia"),
    "45 – SREC": ("SREC", "Educação, Ciência e Tecnologia"),
    "46 – SRS": ("SRS", "Saúde e Proteção Civil"),
    "47 – SRF": ("SRF", "Finanças"),
    "48 – SRAP": ("SRAP", "Agricultura e Pescas"),
    "49 – SRITJ": ("SRITJ", "Inclusão, Trabalho e Juventude"),
    "50 – SREI": ("SREI", "Equipamentos e Infraestruturas"),
}


def deterministic_jitter(code: str, base_lon: float, base_lat: float, radius=0.011):
    h = int(hashlib.md5(code.encode("utf-8")).hexdigest()[:8], 16)
    angle = (h % 360) * math.pi / 180.0
    dist = (((h >> 8) % 100) / 100.0) * radius
    return round(base_lon + math.cos(angle) * dist, 4), round(base_lat + math.sin(angle) * dist * 0.72, 4)


def geocode_project(code: str, title: str, entity: str):
    text = f"{title} {entity}".lower()
    for pattern, concelho, lon, lat in LOCATION_RULES:
        if re.search(pattern, text):
            jlon, jlat = deterministic_jitter(code, lon, lat)
            return {
                "scope": "local",
                "concelho": concelho,
                "ilha": "Porto Santo" if concelho == "Porto Santo" else "Madeira",
                "lon": jlon,
                "lat": jlat,
            }
    return {
        "scope": "regional",
        "concelho": "Âmbito Regional",
        "ilha": "RAM",
        "lon": None,
        "lat": None,
    }


def parse_period(val):
    if not val:
        return None, None
    years = [int(y) for y in re.findall(r"\d{4}", str(val))]
    if not years:
        return None, None
    return years[0], years[-1]


def safe_float(val):
    if val is None or val == "":
        return 0.0
    try:
        v = float(val)
        return 0.0 if math.isnan(v) else round(v, 2)
    except Exception:
        return 0.0


def load_programacao():
    wb = openpyxl.load_workbook(EXCEL_PROG, read_only=True, data_only=True)

    # 1. Resumo_PIDDAR: pluriannual budget 2024..2030+
    plurianual_by_code = {}
    ws_res = wb["Resumo_PIDDAR"]
    for row in list(ws_res.iter_rows(values_only=True))[1:]:
        if not row[0]:
            continue
        code = str(row[0]).strip()
        plurianual_by_code[code] = {
            "numPortarias": int(row[2] or 0),
            "years": {
                "2024": safe_float(row[4]),
                "2025": safe_float(row[5]),
                "2026": safe_float(row[6]),
                "2027": safe_float(row[7]),
                "2028": safe_float(row[8]),
                "2029": safe_float(row[9]),
                "2030": safe_float(row[10]),
                ">2030": safe_float(row[11]),
            },
            "totalProgramadoPortarias": safe_float(row[12]),
        }

    # 2. Portarias_Vigentes
    vigentes_by_code = defaultdict(list)
    ws_vig = wb["Portarias_Vigentes"]
    for row in list(ws_vig.iter_rows(values_only=True))[1:]:
        codes_str = f"{row[0] or ''} {row[1] or ''}"
        codes = set(re.findall(r"\d{5}", codes_str))
        if not codes:
            continue
        entry = {
            "diploma": str(row[3] or "").strip(),
            "data": str(row[4] or "")[:10],
            "tipo": str(row[5] or "Vigente").strip(),
            "estado": "Vigente",
            "altera": str(row[6] or "").strip() or None,
            "substituidaPor": None,
            "objeto": str(row[2] or "").strip()[:240],
            "total": safe_float(row[17]),
            "pdf": str(row[21] or "").strip() or None,
            "years": {
                "2024": safe_float(row[9]),
                "2025": safe_float(row[10]),
                "2026": safe_float(row[11]),
                "2027": safe_float(row[12]),
                "2028": safe_float(row[13]),
                "2029": safe_float(row[14]),
                "2030": safe_float(row[15]),
                ">2030": safe_float(row[16]),
            },
        }
        for c in codes:
            vigentes_by_code[c].append(entry)

    # 3. Historico_Reprogramacoes
    reprog_by_code = defaultdict(list)
    ws_hist = wb["Historico_Reprogramacoes"]
    for row in list(ws_hist.iter_rows(values_only=True))[1:]:
        codes = set(re.findall(r"\d{5}", str(row[0] or "")))
        if not codes:
            continue
        entry = {
            "diploma": str(row[2] or "").strip(),
            "data": str(row[3] or "")[:10],
            "tipo": "Reprogramada",
            "estado": str(row[4] or "Substituída").strip(),
            "altera": None,
            "substituidaPor": str(row[5] or "").strip() or None,
            "objeto": str(row[1] or "").strip()[:240],
            "total": safe_float(row[14]),
            "pdf": str(row[15] or "").strip() or None,
            "years": {
                "2024": safe_float(row[6]),
                "2025": safe_float(row[7]),
                "2026": safe_float(row[8]),
                "2027": safe_float(row[9]),
                "2028": safe_float(row[10]),
                "2029": safe_float(row[11]),
                "2030": safe_float(row[12]),
                ">2030": safe_float(row[13]),
            },
        }
        for c in codes:
            reprog_by_code[c].append(entry)

    wb.close()
    return plurianual_by_code, vigentes_by_code, reprog_by_code


def main():
    plurianual_by_code, vigentes_by_code, reprog_by_code = load_programacao()

    wb = openpyxl.load_workbook(EXCEL_EXEC, read_only=True, data_only=True)
    ws = wb["Projetos Comuns (579)"]
    rows = list(ws.iter_rows(values_only=True))[4:]
    wb.close()

    projects = []
    for r in rows:
        if not r[0]:
            continue
        code = str(r[0]).strip()
        dept_raw = str(r[1] or "").strip()
        dept_short, dept_name = DEPT_SHORT.get(dept_raw, (dept_raw, dept_raw))
        programa = str(r[4] or "").strip()
        medida = str(r[5] or "").strip()
        titulo = str(r[6] or "").strip()
        entidade = str(r[7] or "").strip()
        p26_str = str(r[8] or "").strip()
        p27_str = str(r[9] or "").strip()
        start26, end26 = parse_period(p26_str)
        start27, end27 = parse_period(p27_str)
        delay_years = (end27 - end26) if (end26 is not None and end27 is not None) else 0

        previsto26 = safe_float(r[10])
        executado26 = safe_float(r[11])
        por_executar26 = safe_float(r[12]) if r[12] is not None else round(max(0.0, previsto26 - executado26), 2)
        if por_executar26 == 0 and previsto26 > executado26:
            por_executar26 = round(previsto26 - executado26, 2)
        taxa26 = round((executado26 / previsto26 * 100.0), 1) if previsto26 > 0 else 0.0
        programado27 = safe_float(r[14])
        var27 = round(programado27 - previsto26, 2)

        is_delayed = delay_years > 0
        is_zero = executado26 == 0.0
        is_critical = is_delayed and is_zero

        if is_critical:
            severity = "critical"
        elif delay_years >= 3:
            severity = "severe_delay"
        elif delay_years > 0:
            severity = "delayed"
        elif is_zero:
            severity = "zero_exec"
        else:
            severity = "normal"

        geo = geocode_project(code, titulo, entidade)

        # Combine portarias timeline sorted by date
        reprog_list = reprog_by_code.get(code, [])
        vig_list = vigentes_by_code.get(code, [])
        seen_diplomas = set()
        portarias = []
        for item in sorted(reprog_list + vig_list, key=lambda x: x["data"] or ""):
            key = (item["diploma"], item["estado"])
            if key not in seen_diplomas:
                seen_diplomas.add(key)
                portarias.append(item)

        has_reprog = len(reprog_list) > 0
        pluri = plurianual_by_code.get(code)

        projects.append({
            "code": code,
            "deptRaw": dept_raw,
            "deptShort": dept_short,
            "deptName": dept_name,
            "programa": programa,
            "medida": medida,
            "titulo": titulo,
            "entidade": entidade,
            "periodo2026": p26_str,
            "periodo2027": p27_str,
            "startYear": start26 or start27 or 2026,
            "end2026": end26 or 2026,
            "end2027": end27 or 2027,
            "delayYears": delay_years,
            "previsto2026": previsto26,
            "executado2026": executado26,
            "porExecutar2026": por_executar26,
            "taxaExecucao2026": taxa26,
            "programado2027": programado27,
            "var2027vs2026": var27,
            "isDelayed": is_delayed,
            "isZeroExec": is_zero,
            "isCritical": is_critical,
            "hasReprogramacao": has_reprog,
            "reprogCount": len(reprog_list),
            "severity": severity,
            "geo": geo,
            "plurianual": pluri,
            "portarias": portarias,
        })

    # Sanity assertions against verified counts
    assert len(projects) == 579, f"Expected 579 projects, got {len(projects)}"
    delayed_cnt = sum(1 for p in projects if p["isDelayed"])
    zero_cnt = sum(1 for p in projects if p["isZeroExec"])
    critical_cnt = sum(1 for p in projects if p["isCritical"])
    union_cnt = sum(1 for p in projects if p["isDelayed"] or p["isZeroExec"])
    reprog_cnt = sum(1 for p in projects if p["hasReprogramacao"])
    local_cnt = sum(1 for p in projects if p["geo"]["scope"] == "local")
    local_union_cnt = sum(1 for p in projects if p["geo"]["scope"] == "local" and (p["isDelayed"] or p["isZeroExec"]))

    assert delayed_cnt == 395, f"Expected 395 delayed, got {delayed_cnt}"
    assert zero_cnt == 288, f"Expected 288 zero exec, got {zero_cnt}"
    assert critical_cnt == 202, f"Expected 202 critical, got {critical_cnt}"
    assert union_cnt == 481, f"Expected 481 union, got {union_cnt}"

    concelho_counts = Counter(p["geo"]["concelho"] for p in projects if p["isDelayed"] or p["isZeroExec"])

    payload = {
        "meta": {
            "generatedFrom": [EXCEL_EXEC.name, EXCEL_PROG.name],
            "totalComuns": len(projects),
            "totalAdiadosOuZero": union_cnt,
            "totalPrazoAdiado": delayed_cnt,
            "totalExecucaoZero": zero_cnt,
            "totalCriticos": critical_cnt,
            "totalComReprogramacao": reprog_cnt,
            "totalLocalizados": local_cnt,
            "totalLocalizadosAdiados": local_union_cnt,
        },
        "departments": [
            {"raw": k, "short": v[0], "name": v[1]}
            for k, v in DEPT_SHORT.items()
        ],
        "projects": projects,
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")

    print(f"Dataset written to {OUT_PATH} ({OUT_PATH.stat().st_size / 1024:.1f} KB)")
    print(f"Counts verified: 579 comuns | 481 adiado/zero | 395 prazo adiado | 288 zero | 202 criticos | {reprog_cnt} c/ reprogramacao")
    print(f"Geolocalized: {local_cnt} total ({local_union_cnt} adiados/zero)")
    print("By concelho (adiados/zero):", concelho_counts.most_common())


if __name__ == "__main__":
    main()
