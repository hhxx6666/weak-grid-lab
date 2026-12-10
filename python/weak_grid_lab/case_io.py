"""
Reproducible Case JSON export & import (schema: weak-grid-lab/case/v1).
Shared identically between the Web Lab UI and Python CLI so any screenshot
or experiment can be saved as a single JSON file and reproduced deterministically.
"""

from __future__ import annotations

import json
from dataclasses import asdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

from .models import DisturbanceEvent, GFLParams, GFMParams, GridParams

CASE_SCHEMA = "weak-grid-lab/case/v1"


def dump_case_dict(
    grid: GridParams,
    gfl: GFLParams,
    gfm: GFMParams,
    event: Optional[DisturbanceEvent] = None,
    *,
    dt: float = 1e-4,
    view_mode: str = "twin",
    preset: str = "custom",
    notes: str = "",
) -> Dict[str, Any]:
    return {
        "schema": CASE_SCHEMA,
        "metadata": {
            "exported_at": datetime.now(timezone.utc).isoformat(),
            "preset": preset,
            "notes": notes,
        },
        "solver": {
            "dt": dt,
            "viewMode": view_mode,
            "gfmVariant": gfm.variant,
        },
        "grid": asdict(grid),
        "gfl": asdict(gfl),
        "gfm": asdict(gfm),
        "event": asdict(event) if event is not None else {"kind": "none"},
    }


def _filter_fields(cls, data: Dict[str, Any]):
    valid = {f.name for f in cls.__dataclass_fields__.values()}
    return cls(**{k: v for k, v in data.items() if k in valid})


def load_case_dict(
    payload: Dict[str, Any],
) -> Tuple[GridParams, GFLParams, GFMParams, DisturbanceEvent, Dict[str, Any]]:
    schema = payload.get("schema", "")
    if schema and not schema.startswith("weak-grid-lab/case/"):
        raise ValueError(f"Unsupported case schema: {schema}")
    grid = _filter_fields(GridParams, payload.get("grid", {}))
    gfl = _filter_fields(GFLParams, payload.get("gfl", {}))
    gfm_raw = dict(payload.get("gfm", {}))
    if "variant" not in gfm_raw and "gfmVariant" in payload.get("solver", {}):
        gfm_raw["variant"] = payload["solver"]["gfmVariant"]
    gfm = _filter_fields(GFMParams, gfm_raw)
    event = _filter_fields(DisturbanceEvent, payload.get("event", {}))
    solver_meta = dict(payload.get("solver", {}))
    return grid, gfl, gfm, event, solver_meta


def save_case_file(path: str | Path, payload: Dict[str, Any]) -> Path:
    p = Path(path)
    p.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    return p


def load_case_file(
    path: str | Path,
) -> Tuple[GridParams, GFLParams, GFMParams, DisturbanceEvent, Dict[str, Any]]:
    payload = json.loads(Path(path).read_text(encoding="utf-8"))
    return load_case_dict(payload)
