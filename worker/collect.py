"""
Robô de coleta do Mar Aberto.

Baixa os dados do mar para o litoral do ES, recorta, compacta e grava em web/public/data:
  index.json              o que existe e quando foi atualizado
  days/AAAA-MM-DD.json    temperatura, clorofila e correntes de cada dia (observado ou previsto)
  wx.json                 vento, pressão e ondas de 3 em 3 horas (previsão)

Fontes (todas públicas):
  NASA JPL MUR SST, via NOAA ERDDAP ............... temperatura observada (satélite)
  NOAA GFS e WaveWatch III, via ERDDAP do PacIOOS .. vento, pressão, ondas
  Copernicus Marine (precisa de conta gratuita) .... clorofila observada e prevista, correntes, temperatura prevista

Sem as credenciais do Copernicus o robô roda assim mesmo e grava só o que vem da NOAA.
Credenciais: variáveis COPERNICUSMARINE_SERVICE_USERNAME e COPERNICUSMARINE_SERVICE_PASSWORD.
"""

from __future__ import annotations

import base64
import datetime as dt
import gzip
import io
import json
import os
import sys
import time
from pathlib import Path
from zoneinfo import ZoneInfo

import numpy as np
import requests

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "web" / "public" / "data"
OUT = DATA
TZ = ZoneInfo("America/Sao_Paulo")

# Área do ES (mesma do site)
# Litorais cobertos. "dir" é a pasta dentro de data/ ("" = raiz, o ES desde o início).
REGIONS = {
    "es": {"box": (-21.9, -17.9, -41.25, -36.0), "dir": ""},
    "rj": {"box": (-25.0, -21.0, -45.0, -39.5), "dir": "rj"},
}
LAT0, LAT1, LON0, LON1 = REGIONS["es"]["box"]
SUB = ""  # subpasta da região atual no site publicado


def use_region(key: str) -> None:
    """Aponta as variáveis globais (área, pasta de saída) para uma região."""
    global LAT0, LAT1, LON0, LON1, OUT, SUB
    r = REGIONS[key]
    LAT0, LAT1, LON0, LON1 = r["box"]
    SUB = r["dir"]
    OUT = DATA / SUB if SUB else DATA
PAST_DAYS = 3  # dias observados antes de hoje
FUTURE_DAYS = 5  # dias de previsão depois de hoje

# o mesmo dado MUR em servidores diferentes da NOAA: se um bloquear, tenta o próximo
ERDDAP_MUR = [
    "https://coastwatch.pfeg.noaa.gov/erddap/griddap",
    "https://upwell.pfeg.noaa.gov/erddap/griddap",
    "https://polarwatch.noaa.gov/erddap/griddap",
]
ERDDAP_PACIOOS = "https://pae-paha.pacioos.hawaii.edu/erddap/griddap"

session = requests.Session()
session.headers["User-Agent"] = "mar-aberto/1.0 (coleta diaria; github.com/LuizUnelo/mar-aberto)"

log_lines: list[str] = []


def log(msg: str) -> None:
    print(msg, flush=True)
    log_lines.append(msg)


# ---------------------------------------------------------------- utilidades

def get_text(url: str, tries: int = 4, timeout: int = 180) -> str:
    last = None
    for k in range(tries):
        try:
            r = session.get(url, timeout=timeout)
            if r.status_code == 200:
                return r.text
            last = f"HTTP {r.status_code}: {r.text[:200]}"
        except requests.RequestException as e:  # rede instável
            last = str(e)
        time.sleep(5 * (k + 1))
    raise RuntimeError(f"falhou {url[:160]} -> {last}")


def b64gz(u8: np.ndarray) -> str:
    buf = io.BytesIO()
    with gzip.GzipFile(fileobj=buf, mode="wb", compresslevel=9, mtime=0) as f:
        f.write(u8.astype(np.uint8).tobytes())
    return base64.b64encode(buf.getvalue()).decode()


def quantize(a: np.ndarray, offset: float, scale: float) -> np.ndarray:
    q = np.full(a.shape, 255, dtype=np.uint8)
    ok = np.isfinite(a)
    q[ok] = np.clip(np.round((a[ok] - offset) / scale), 0, 254).astype(np.uint8)
    return q


def box(lats: np.ndarray, lons: np.ndarray) -> dict:
    return {
        "lat0": round(float(lats[0]), 5),
        "lat1": round(float(lats[-1]), 5),
        "lon0": round(float(lons[0]), 5),
        "lon1": round(float(lons[-1]), 5),
        "nlat": int(len(lats)),
        "nlon": int(len(lons)),
    }


def pack_sst(a, lats, lons, valid_at: str, source: str) -> dict:
    return {**box(lats, lons), "offset": 18, "scale": 0.05, "b64": b64gz(quantize(a, 18, 0.05)), "time": valid_at, "source": source}


def pack_chl(a, lats, lons, valid_at: str, source: str) -> dict:
    log_scale = 3.5 / 254
    with np.errstate(invalid="ignore", divide="ignore"):
        la = np.where(a > 0, np.log10(a), np.nan)
    return {**box(lats, lons), "logMin": -2, "logScale": log_scale, "b64": b64gz(quantize(la, -2, log_scale)), "time": valid_at, "source": source}


def pack_cur(u, v, lats, lons, valid_at: str, source: str) -> dict:
    q = np.concatenate([quantize(u, -2, 0.016).ravel(), quantize(v, -2, 0.016).ravel()])
    return {**box(lats, lons), "offset": -2, "scale": 0.016, "b64": b64gz(q), "time": valid_at, "source": source}


def csv_grid(text: str, nvars: int, lat_col: int, lon_col: int):
    """CSV do ERDDAP (sem cabeçalho) -> {tempo: [grades]} com latitudes e longitudes crescentes."""
    rows = [line.split(",") for line in text.strip().splitlines() if line]
    times = sorted({r[0] for r in rows})
    lats = np.array(sorted({float(r[lat_col]) for r in rows}))
    lons = np.array(sorted({float(r[lon_col]) for r in rows}))
    li = {v: i for i, v in enumerate(lats)}
    oi = {v: i for i, v in enumerate(lons)}
    ti = {v: i for i, v in enumerate(times)}
    grids = np.full((nvars, len(times), len(lats), len(lons)), np.nan, dtype=np.float32)
    first = len(rows[0]) - nvars
    for r in rows:
        t, y, x = ti[r[0]], li[float(r[lat_col])], oi[float(r[lon_col])]
        for k in range(nvars):
            s = r[first + k]
            if s not in ("", "NaN"):
                grids[k, t, y, x] = float(s)
    return times, lats, lons, grids


def local_date(iso: str) -> str:
    return dt.datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone(TZ).date().isoformat()


# ---------------------------------------------------------------- NOAA

def mur_days() -> dict[str, dict]:
    errs = []
    for base in ERDDAP_MUR:
        try:
            return mur_days_from(base)
        except Exception as e:
            errs.append(f"{base.split('/')[2]}: {str(e)[:120]}")
            log(f"AVISO MUR em {base.split('/')[2]} falhou: {str(e)[:120]}")
    raise RuntimeError("; ".join(errs))


def mur_days_from(base: str) -> dict[str, dict]:
    """Últimas composições MUR (uma por dia, ~2 dias de atraso)."""
    out: dict[str, dict] = {}
    txt = get_text(f"{base}/jplMURSST41.csv0?time[last-{PAST_DAYS + 2}:1:last]", tries=2, timeout=90)
    times = [l.strip() for l in txt.strip().splitlines()]
    for t in times:
        q = f"analysed_sst[({t})][({LAT0}):2:({LAT1})][({LON0}):2:({LON1})]"
        tt, lats, lons, g = csv_grid(get_text(f"{base}/jplMURSST41.csv0?{q}", tries=2, timeout=120), 1, 1, 2)
        a = g[0, 0]
        # a composição MUR é do dia anterior às 09 UTC: o dia do dado é a data em UTC
        day = t[:10]
        out[day] = pack_sst(a, lats, lons, t, "satélite (NASA MUR)")
        log(f"MUR {day}: {np.nanmin(a):.1f}–{np.nanmax(a):.1f} °C, grade {a.shape}")
    return out


def forecast_wx_pacioos() -> dict:
    """GFS (vento, pressão) e WW3 (ondas) de 3 em 3 h, de agora até o fim da previsão."""
    now = dt.datetime.now(dt.timezone.utc).replace(minute=0, second=0, microsecond=0)
    t0 = now - dt.timedelta(hours=now.hour % 3)
    t0s = t0.strftime("%Y-%m-%dT%H:%M:%SZ")
    la0, la1 = np.floor(LAT0 * 2) / 2, np.ceil(LAT1 * 2) / 2
    lo0, lo1 = np.floor(LON0 * 2) / 2 + 360, np.ceil(LON1 * 2) / 2 + 360
    lat_q = f"[({la0}):1:({la1})]"
    lon_q = f"[({lo0}):1:({lo1})]"
    gq = ",".join(f"{v}[({t0s}):1:(last)]{lat_q}{lon_q}" for v in ("ugrd10m", "vgrd10m", "prmslmsl"))
    gt, glats, glons, gg = csv_grid(get_text(f"{ERDDAP_PACIOOS}/ncep_global.csv0?{gq}", tries=2, timeout=60), 3, 1, 2)
    wq = ",".join(f"{v}[({t0s}):3:(last)][(0.0)]{lat_q}{lon_q}" for v in ("Thgt", "Tper", "Tdir"))
    wt, wlats, wlons, wg = csv_grid(get_text(f"{ERDDAP_PACIOOS}/ww3_global.csv0?{wq}", tries=2, timeout=60), 3, 2, 3)
    common = [t for t in gt if t in set(wt)]
    # só a sequência contínua de 3 em 3 h a partir do início
    seq = []
    for t in common:
        if not seq or (dt.datetime.fromisoformat(t.replace("Z", "+00:00")) - dt.datetime.fromisoformat(seq[-1].replace("Z", "+00:00"))).total_seconds() == 10800:
            seq.append(t)
        else:
            break
    gi = [gt.index(t) for t in seq]
    wi = [wt.index(t) for t in seq]
    nt, ny, nx = len(seq), len(glats), len(glons)
    u, v, p = gg[0][gi], gg[1][gi], gg[2][gi] / 100.0
    hs, tp, dp = wg[0][wi], wg[1][wi], wg[2][wi]
    specs = [("u", u, -32, 0.25), ("v", v, -32, 0.25), ("p", p, 990, 0.2), ("hs", hs, 0, 0.05), ("tp", tp, 0, 0.1), ("dp", dp, 0, 1.5)]
    buf = np.concatenate([quantize(a, o, s).ravel() for _, a, o, s in specs])
    log(f"Previsão GFS/WW3: {nt} horários de {seq[0]} a {seq[-1]}, grade {ny}x{nx}")
    return {
        "source": "NOAA GFS 0,5° e WaveWatch III, via ERDDAP do PacIOOS",
        "t0": seq[0],
        "dt_h": 3,
        "lat0": float(glats[0]),
        "lat1": float(glats[-1]),
        "lon0": float(glons[0]) - 360,
        "lon1": float(glons[-1]) - 360,
        "nt": nt,
        "nlat": ny,
        "nlon": nx,
        "vars": [{"name": n, "offset": o, "scale": s} for n, _, o, s in specs],
        "n": int(buf.size),
        "b64": b64gz(buf),
    }


OPEN_METEO = "https://api.open-meteo.com/v1/forecast"
OPEN_METEO_MARINE = "https://marine-api.open-meteo.com/v1/marine"
SITE = os.environ.get("SITE_URL", "https://luizunelo.github.io/mar-aberto")


def forecast_wx_openmeteo() -> dict:
    """Mesmas variáveis pela Open-Meteo (modelos GFS/ECMWF e ondas), grade de 0,5°."""
    lats = np.arange(np.floor(LAT0 * 2) / 2, np.ceil(LAT1 * 2) / 2 + 0.01, 0.5)
    lons = np.arange(np.floor(LON0 * 2) / 2, np.ceil(LON1 * 2) / 2 + 0.01, 0.5)
    pts = [(la, lo) for la in lats for lo in lons]
    q = {
        "latitude": ",".join(f"{la:.1f}" for la, _ in pts),
        "longitude": ",".join(f"{lo:.1f}" for _, lo in pts),
        "timezone": "GMT",
        "forecast_days": FUTURE_DAYS + 1,
    }

    def call(url: str, hourly: str, extra: dict) -> list[dict]:
        for k in range(4):
            r = session.get(url, params={**q, "hourly": hourly, **extra}, timeout=120)
            if r.status_code == 200:
                d = r.json()
                return d if isinstance(d, list) else [d]
            time.sleep(5 * (k + 1))
        raise RuntimeError(f"Open-Meteo HTTP {r.status_code}: {r.text[:200]}")

    wx = call(OPEN_METEO, "wind_speed_10m,wind_direction_10m,pressure_msl", {"wind_speed_unit": "ms"})
    wv = call(OPEN_METEO_MARINE, "wave_height,wave_period,wave_direction", {})
    times = wx[0]["hourly"]["time"]
    now = dt.datetime.now(dt.timezone.utc)
    start = now.replace(minute=0, second=0, microsecond=0) - dt.timedelta(hours=now.hour % 3)
    keep = [i for i, t in enumerate(times) if dt.datetime.fromisoformat(t + "+00:00") >= start and int(t[11:13]) % 3 == 0]
    nt, ny, nx = len(keep), len(lats), len(lons)

    def grid(src: list[dict], name: str) -> np.ndarray:
        a = np.full((nt, ny * nx), np.nan, dtype=np.float32)
        for p, d in enumerate(src):
            col = d.get("hourly", {}).get(name) or []
            for j, i in enumerate(keep):
                if i < len(col) and col[i] is not None:
                    a[j, p] = col[i]
        return a.reshape(nt, ny, nx)

    spd, ddir, p = grid(wx, "wind_speed_10m"), grid(wx, "wind_direction_10m"), grid(wx, "pressure_msl")
    rad = np.deg2rad(ddir)
    u, v = -spd * np.sin(rad), -spd * np.cos(rad)  # direção é de onde vem
    hs, tp, dp = grid(wv, "wave_height"), grid(wv, "wave_period"), grid(wv, "wave_direction")
    specs = [("u", u, -32, 0.25), ("v", v, -32, 0.25), ("p", p, 990, 0.2), ("hs", hs, 0, 0.05), ("tp", tp, 0, 0.1), ("dp", dp, 0, 1.5)]
    buf = np.concatenate([quantize(a, o, s).ravel() for _, a, o, s in specs])
    t0 = times[keep[0]] + ":00Z"
    log(f"Previsão Open-Meteo: {nt} horários de {t0}, grade {ny}x{nx}")
    return {
        "source": "Open-Meteo (modelos GFS e ECMWF; ondas do modelo marinho)",
        "t0": t0, "dt_h": 3,
        "lat0": float(lats[0]), "lat1": float(lats[-1]), "lon0": float(lons[0]), "lon1": float(lons[-1]),
        "nt": nt, "nlat": ny, "nlon": nx,
        "vars": [{"name": n, "offset": o, "scale": s} for n, _, o, s in specs],
        "n": int(buf.size), "b64": b64gz(buf),
    }


def previous_wx() -> dict:
    """A última previsão publicada no site, se ainda cobre as próximas horas."""
    r = session.get(f"{SITE}/data/{SUB + '/' if SUB else ''}wx.json", timeout=60)
    r.raise_for_status()
    wx = r.json()
    t0 = dt.datetime.fromisoformat(wx["t0"].replace("Z", "+00:00"))
    now = dt.datetime.now(dt.timezone.utc)
    k = int((now - t0).total_seconds() // (wx["dt_h"] * 3600))
    if k >= wx["nt"] - 8:
        raise RuntimeError("a previsão anterior já venceu")
    log(f"Mantida a previsão anterior, de {wx['t0']}")
    return wx


def forecast_wx() -> dict:
    errs = []
    for name, fn in (("PacIOOS", forecast_wx_pacioos), ("Open-Meteo", forecast_wx_openmeteo), ("site anterior", previous_wx)):
        try:
            return fn()
        except Exception as e:
            errs.append(f"{name}: {str(e)[:160]}")
            log(f"AVISO previsão via {name} falhou: {str(e)[:160]}")
    raise RuntimeError("; ".join(errs))


# ---------------------------------------------------------------- Copernicus

def copernicus_ready() -> bool:
    return bool(os.environ.get("COPERNICUSMARINE_SERVICE_USERNAME") and os.environ.get("COPERNICUSMARINE_SERVICE_PASSWORD"))


def cm_open(dataset_id: str, variables: list[str], start: dt.date, end: dt.date, depth: bool):
    import copernicusmarine as cm  # instalado no workflow

    kw = dict(
        dataset_id=dataset_id,
        variables=variables,
        minimum_longitude=LON0,
        maximum_longitude=LON1,
        minimum_latitude=LAT0,
        maximum_latitude=LAT1,
        start_datetime=f"{start.isoformat()}T00:00:00",
        end_datetime=f"{end.isoformat()}T23:59:59",
    )
    if depth:
        kw.update(minimum_depth=0, maximum_depth=1)
    kw["coordinates_selection_method"] = "inside"  # a previsão pode acabar antes do último dia pedido
    return cm.open_dataset(**kw)


def daily_frames(ds, var: str):
    """(dia, matriz lat x lon crescente) para cada passo de tempo."""
    da = ds[var]
    if "depth" in da.dims:
        da = da.isel(depth=0)
    da = da.sortby("latitude").sortby("longitude")
    lats = da["latitude"].values
    lons = da["longitude"].values
    for i in range(da.sizes["time"]):
        d = np.datetime_as_string(da["time"].values[i], unit="D")
        # produtos diários: marca o meio do dia para não virar a data no fuso de Brasília
        yield f"{d}T12:00:00Z", d, np.asarray(da.isel(time=i).values, dtype=np.float32), lats, lons


def copernicus(days: list[str], sst_by_day: dict, chl_by_day: dict, cur_by_day: dict) -> None:
    start = dt.date.fromisoformat(days[0])
    end = dt.date.fromisoformat(days[-1])

    def attempt(label: str, fn) -> None:
        try:
            fn()
        except Exception as e:  # um produto fora do ar não derruba o resto
            log(f"AVISO {label}: {type(e).__name__}: {str(e)[:300]}")

    def cur():
        ds = cm_open("cmems_mod_glo_phy-cur_anfc_0.083deg_P1D-m", ["uo", "vo"], start, end, True)
        us = {d: (t, a, la, lo) for t, d, a, la, lo in daily_frames(ds, "uo")}
        for t, d, a, la, lo in daily_frames(ds, "vo"):
            if d in us and d in days:
                cur_by_day[d] = pack_cur(us[d][1], a, la, lo, t, "modelo Copernicus (média do dia)")
        log(f"Correntes (modelo): {sorted(cur_by_day)}")

    def sst_model():
        ds = cm_open("cmems_mod_glo_phy-thetao_anfc_0.083deg_P1D-m", ["thetao"], start, end, True)
        n = 0
        for t, d, a, la, lo in daily_frames(ds, "thetao"):
            if d in days and d not in sst_by_day:  # satélite tem prioridade
                sst_by_day[d] = pack_sst(a, la, lo, t, "previsão de modelo (Copernicus)")
                n += 1
        log(f"Temperatura (modelo) preencheu {n} dia(s)")

    def sst_obs():
        # temperatura de satélite pelo Copernicus (OSTIA, 0,05°): reserva quando a NOAA não responde
        ds = cm_open("METOFFICE-GLO-SST-L4-NRT-OBS-SST-V2", ["analysed_sst"], start - dt.timedelta(days=3), end, False)
        n = 0
        for t, d, a, la, lo in daily_frames(ds, "analysed_sst"):
            if d in days and d not in sst_by_day:
                sst_by_day[d] = pack_sst(a - 273.15, la, lo, t, "satélite (OSTIA, Copernicus)")
                n += 1
        log(f"Temperatura (satélite OSTIA) preencheu {n} dia(s)")

    def chl_obs():
        ds = cm_open("cmems_obs-oc_glo_bgc-plankton_nrt_l4-gapfree-multi-4km_P1D", ["CHL"], start - dt.timedelta(days=3), end, False)
        for t, d, a, la, lo in daily_frames(ds, "CHL"):
            if d in days:
                chl_by_day[d] = pack_chl(a, la, lo, t, "satélite sem nuvem (Copernicus)")
        log(f"Clorofila (satélite): {sorted(chl_by_day)}")

    def chl_model():
        # o modelo (25 km) apaga as bordas de cor: só entra se não houver nenhum dia de satélite.
        # Nos dias sem satélite o site mostra o último satélite (as bordas duram dias).
        if chl_by_day:
            log("Clorofila (modelo) não usada: há satélite recente")
            return
        ds = cm_open("cmems_mod_glo_bgc-pft_anfc_0.25deg_P1D-m", ["chl"], start, end, True)
        n = 0
        for t, d, a, la, lo in daily_frames(ds, "chl"):
            if d in days and d not in chl_by_day:
                chl_by_day[d] = pack_chl(a, la, lo, t, "previsão de modelo (Copernicus, ~25 km)")
                n += 1
        log(f"Clorofila (modelo) preencheu {n} dia(s)")

    attempt("correntes", cur)
    attempt("temperatura de satélite (OSTIA)", sst_obs)
    attempt("temperatura do modelo", sst_model)
    attempt("clorofila observada", chl_obs)
    attempt("clorofila prevista", chl_model)


# ---------------------------------------------------------------- principal

def main_region() -> int:
    today = dt.datetime.now(TZ).date()
    days = [(today + dt.timedelta(days=k)).isoformat() for k in range(-PAST_DAYS, FUTURE_DAYS + 1)]
    log(f"Hoje (Brasília): {today}; dias: {days[0]} a {days[-1]}")

    sst_by_day: dict[str, dict] = {}
    chl_by_day: dict[str, dict] = {}
    cur_by_day: dict[str, dict] = {}
    wx = None
    errors = 0

    try:
        for d, pack in mur_days().items():
            if d in days:
                sst_by_day[d] = pack
    except Exception as e:
        errors += 1
        log(f"ERRO temperatura (MUR): {e}")

    try:
        wx = forecast_wx()
    except Exception as e:
        errors += 1
        log(f"ERRO previsão (GFS/WW3): {e}")

    if copernicus_ready():
        copernicus(days, sst_by_day, chl_by_day, cur_by_day)
    else:
        log("AVISO: sem credenciais do Copernicus; clorofila, correntes e previsão de temperatura ficam de fora")

    # o que faltar e já estava publicado no site continua valendo
    try:
        prev = session.get(f"{SITE}/data/{SUB + '/' if SUB else ''}index.json", timeout=60).json()
        for entry in prev.get("days", []):
            d = entry["date"]
            if d not in days or all(d in src for src in (sst_by_day, chl_by_day, cur_by_day)):
                continue
            old = session.get(f"{SITE}/data/{SUB + '/' if SUB else ''}days/{d}.json", timeout=60).json()
            kept = []
            for key, src in (("sst", sst_by_day), ("chl", chl_by_day), ("cur", cur_by_day)):
                # clorofila de modelo não é reaproveitada: o site mostra o último satélite nesses dias
                if d not in src and key in old and not (key == "chl" and "modelo" in old[key].get("source", "")):
                    src[d] = old[key]
                    kept.append(key)
            if kept:
                log(f"Mantido do site anterior: {d} {', '.join(kept)}")
    except Exception as e:
        log(f"AVISO não deu para ler o site anterior: {str(e)[:120]}")

    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "days").mkdir(exist_ok=True)
    index_days = []
    for d in days:
        entry = {"date": d}
        doc = {}
        for key, src in (("sst", sst_by_day), ("chl", chl_by_day), ("cur", cur_by_day)):
            if d in src:
                doc[key] = src[d]
                entry[key] = {"source": src[d]["source"], "time": src[d]["time"]}
        if doc:
            (OUT / "days" / f"{d}.json").write_text(json.dumps(doc, separators=(",", ":"), ensure_ascii=False))
            index_days.append(entry)
    if wx:
        (OUT / "wx.json").write_text(json.dumps(wx, separators=(",", ":"), ensure_ascii=False))

    index = {
        "updatedAt": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "today": today.isoformat(),
        "days": index_days,
        "wx": {"t0": wx["t0"], "nt": wx["nt"], "dt_h": 3} if wx else None,
        "log": log_lines[-40:],
    }
    (OUT / "index.json").write_text(json.dumps(index, indent=1, ensure_ascii=False))
    log(f"Gravado: {len(index_days)} dia(s) com dados; previsão: {'sim' if wx else 'não'}")

    if not index_days or not wx:
        log("Faltou temperatura ou previsão: o site publicado continua com a versão anterior.")
        return 1
    return 0 if errors == 0 else 0  # parcial ainda publica


def main() -> int:
    """Roda todas as regiões; falha só se nenhuma der certo (as que falharem ficam com a versão anterior do site)."""
    ok = 0
    for key in REGIONS:
        use_region(key)
        log_lines.clear()
        log(f"===== {key.upper()} =====")
        try:
            if main_region() == 0:
                ok += 1
            else:
                keep_previous(key)
        except Exception as e:
            log(f"ERRO região {key}: {type(e).__name__}: {str(e)[:200]}")
            keep_previous(key)
    return 0 if ok else 1


def keep_previous(key: str) -> None:
    """Copia do site publicado os arquivos da região que falhou, para ela não sumir do novo site."""
    base = f"{SITE}/data/{SUB + '/' if SUB else ''}"
    try:
        ix = session.get(base + "index.json", timeout=60)
        ix.raise_for_status()
        (OUT / "days").mkdir(parents=True, exist_ok=True)
        (OUT / "index.json").write_text(ix.text)
        for e in ix.json().get("days", []):
            r = session.get(f"{base}days/{e['date']}.json", timeout=60)
            if r.ok:
                (OUT / "days" / f"{e['date']}.json").write_text(r.text)
        r = session.get(base + "wx.json", timeout=60)
        if r.ok:
            (OUT / "wx.json").write_text(r.text)
        log(f"{key.upper()}: mantida a versão anterior publicada")
    except Exception as e:
        log(f"{key.upper()}: sem versão anterior ({str(e)[:100]})")


if __name__ == "__main__":
    sys.exit(main())
