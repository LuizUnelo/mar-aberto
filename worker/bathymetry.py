"""
Gera web/public/data/depth.json com a batimetria GEBCO (grade de 15", aqui a cada 30", ~900 m).
Roda uma vez (workflow "Batimetria"); o fundo do mar não muda a cada 3 horas.
Formato: profundidade_m = (q/3,5)^2; 255 = terra.
"""
from __future__ import annotations

import json
import sys
import zlib

import numpy as np

import collect as C
from collect import b64gz, get_text, log

SERVERS = ["https://coastwatch.pfeg.noaa.gov/erddap/griddap", "https://upwell.pfeg.noaa.gov/erddap/griddap"]
DATASETS = ["GEBCO_2025", "GEBCO_2024", "GEBCO_2023", "GEBCO_2022", "GEBCO_2021", "GEBCO_2020"]
STRIDE = 2  # 15" x 2 = 30"


def fetch():
    errs = []
    for ds in DATASETS:
        for base in SERVERS:
            url = f"{base}/{ds}.csv0?elevation[({C.LAT0}):{STRIDE}:({C.LAT1})][({C.LON0}):{STRIDE}:({C.LON1})]"
            try:
                return ds, get_text(url, tries=2, timeout=300)
            except Exception as e:
                errs.append(f"{ds}@{base.split('/')[2]}: {str(e)[:100]}")
    raise RuntimeError("; ".join(errs))


def main() -> int:
    ds, txt = fetch()
    rows = [l.split(",") for l in txt.strip().splitlines()]
    lats = np.array(sorted({float(r[0]) for r in rows}))
    lons = np.array(sorted({float(r[1]) for r in rows}))
    li = {v: i for i, v in enumerate(lats)}
    oi = {v: i for i, v in enumerate(lons)}
    z = np.full((len(lats), len(lons)), np.nan, dtype=np.float32)
    for r in rows:
        z[li[float(r[0])], oi[float(r[1])]] = float(r[2])
    depth = -z
    q = np.full(depth.shape, 255, dtype=np.uint8)
    sea = depth > 0
    q[sea] = np.clip(np.round(np.sqrt(depth[sea]) * 3.5), 0, 254).astype(np.uint8)
    raw = q.tobytes()
    out = {
        "source": f"{ds} (GEBCO, 15\" a cada 30\") via NOAA ERDDAP",
        "encoding": "depth_m=(q/3.5)^2; 255=terra",
        "lat0": float(lats[0]), "lat1": float(lats[-1]), "lon0": float(lons[0]), "lon1": float(lons[-1]),
        "nlat": len(lats), "nlon": len(lons),
        "maxDepth": int(np.nanmax(depth)), "n": int(q.size), "hash": zlib.crc32(raw),
        "b64": b64gz(q),
    }
    C.OUT.mkdir(parents=True, exist_ok=True)
    (C.OUT / "depth.json").write_text(json.dumps(out, separators=(",", ":")))
    log(f"Batimetria {ds}: grade {q.shape}, até {out['maxDepth']} m")
    return 0


if __name__ == "__main__":
    # uma região (python bathymetry.py rj) ou todas
    # sem argumento: só as regiões que ainda não têm depth.json
    keys = sys.argv[1:] or [k for k in C.REGIONS if (C.use_region(k) or not (C.OUT / "depth.json").exists())]
    falhas = 0
    for k in keys:
        C.use_region(k)
        try:
            main()
        except Exception as e:
            falhas += 1
            log(f"ERRO batimetria {k}: {str(e)[:300]}")
    sys.exit(1 if falhas else 0)
