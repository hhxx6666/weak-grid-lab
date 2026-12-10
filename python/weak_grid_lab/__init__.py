"""Weak Grid & GFM/VSG Interactive Instability Lab — Python Reference & Verification Engine."""

from .models import GridParams, GFLParams, GFMParams, DisturbanceEvent
from .solver import gfl_equilibrium, gfm_equilibrium, simulate_inverter, state_names_for
from .analysis import analyze_small_signal, compute_participation_factors
from .benchmarks import run_all_benchmarks, verify_analytical_vs_fd_jacobian
from .case_io import dump_case_dict, load_case_dict, save_case_file, load_case_file
from .presets import PRESETS, LabPreset

__all__ = [
    "GridParams",
    "GFLParams",
    "GFMParams",
    "DisturbanceEvent",
    "gfl_equilibrium",
    "gfm_equilibrium",
    "simulate_inverter",
    "analyze_small_signal",
    "PRESETS",
    "LabPreset",
]
