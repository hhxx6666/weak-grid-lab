"""Weak Grid & GFM/VSG Interactive Instability Lab — Python Reference & Verification Engine."""

from __future__ import annotations

import importlib.metadata
import re
from pathlib import Path

from .analysis import analyze_small_signal, compute_participation_factors
from .benchmarks import run_all_benchmarks, verify_analytical_vs_fd_jacobian
from .case_io import dump_case_dict, load_case_dict, load_case_file, save_case_file
from .models import DisturbanceEvent, GFLParams, GFMParams, GridParams
from .presets import PRESETS, LabPreset
from .solver import gfl_equilibrium, gfm_equilibrium, simulate_inverter, state_names_for


def _read_version() -> str:
    pyproject = Path(__file__).resolve().parents[2] / "pyproject.toml"
    if pyproject.is_file():
        match = re.search(r'(?m)^version\s*=\s*"([^"]+)"', pyproject.read_text(encoding="utf-8"))
        if match:
            return match.group(1)
    try:
        return importlib.metadata.version("weak-grid-lab")
    except importlib.metadata.PackageNotFoundError:
        return "0.0.0"


__version__ = _read_version()

__all__ = [
    "PRESETS",
    "DisturbanceEvent",
    "GFLParams",
    "GFMParams",
    "GridParams",
    "LabPreset",
    "__version__",
    "analyze_small_signal",
    "compute_participation_factors",
    "dump_case_dict",
    "gfl_equilibrium",
    "gfm_equilibrium",
    "load_case_dict",
    "load_case_file",
    "run_all_benchmarks",
    "save_case_file",
    "simulate_inverter",
    "state_names_for",
    "verify_analytical_vs_fd_jacobian",
]
