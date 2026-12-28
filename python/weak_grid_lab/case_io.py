"""
Reproducible Case JSON export & import (schema: weak-grid-lab/case/v1).
Shared identically between the Web Lab UI and Python CLI so any screenshot
or experiment can be saved as a single JSON file and reproduced deterministically.
"""

from __future__ import annotations

import json
import math
from dataclasses import asdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .models import DisturbanceEvent, GFLParams, GFMParams, GridParams

CASE_SCHEMA = "weak-grid-lab/case/v1"


def dump_case_dict(
    grid: GridParams,
    gfl: GFLParams,
    gfm: GFMParams,
    event: DisturbanceEvent | None = None,
    *,
    dt: float = 1e-4,
    view_mode: str = "twin",
    preset: str = "custom",
    notes: str = "",
) -> dict[str, Any]:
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


def _filter_fields(cls, data: dict[str, Any]):
    valid = {f.name for f in cls.__dataclass_fields__.values()}
    return cls(**{k: v for k, v in data.items() if k in valid})


def _check_number(field: str, value: object, *, positive: bool = False) -> None:
    if type(value) not in (float, int) or not math.isfinite(value) or (positive and value <= 0):
        raise ValueError(f"Invalid {field}, expected a {'positive ' if positive else ''}finite number")


def load_case_dict(
    payload: dict[str, Any],
) -> tuple[GridParams, GFLParams, GFMParams, DisturbanceEvent, dict[str, Any]]:
    if not isinstance(payload, dict):
        raise TypeError("Expected a case JSON object")
    for field in ("grid", "gfl", "gfm", "event", "solver", "metadata"):
        if field in payload and not isinstance(payload[field], dict):
            raise ValueError(f"Expected an object for {field}")
    schema = payload.get("schema", "")
    if schema and schema != CASE_SCHEMA:
        raise ValueError(f"Unsupported case schema: {schema}")
    grid = _filter_fields(GridParams, payload.get("grid", {}))
    gfl = _filter_fields(GFLParams, payload.get("gfl", {}))
    gfm_raw = dict(payload.get("gfm", {}))
    if "variant" not in gfm_raw and "gfmVariant" in payload.get("solver", {}):
        gfm_raw["variant"] = payload["solver"]["gfmVariant"]
    gfm = _filter_fields(GFMParams, gfm_raw)
    event = _filter_fields(DisturbanceEvent, payload.get("event", {}))
    solver_meta = dict(payload.get("solver", {}))
    dt = solver_meta.get("dt", 1e-4)
    _check_number("solver.dt", dt, positive=True)
    if not 2e-5 <= dt <= 5e-4:
        raise ValueError("solver.dt must be between 0.00002 and 0.0005 seconds")
    _check_number("event.t_start", event.t_start)
    return grid, gfl, gfm, event, solver_meta


def save_case_file(path: str | Path, payload: dict[str, Any]) -> Path:
    p = Path(path)
    p.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    return p


def load_case_file(
    path: str | Path,
) -> tuple[GridParams, GFLParams, GFMParams, DisturbanceEvent, dict[str, Any]]:
    payload = json.loads(Path(path).read_text(encoding="utf-8"))
    return load_case_dict(payload)
