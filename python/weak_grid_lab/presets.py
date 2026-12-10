"""
Curated engineering presets highlighting key weak-grid & GFM/VSG stability phenomena.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict

from .models import DisturbanceEvent, GFLParams, GFMParams, GridParams


@dataclass
class LabPreset:
    key: str
    name_zh: str
    name_en: str
    description_zh: str
    description_en: str
    grid: GridParams
    gfl: GFLParams
    gfm: GFMParams
    event: DisturbanceEvent


PRESETS: Dict[str, LabPreset] = {
    "strong_baseline": LabPreset(
        key="strong_baseline",
        name_zh="1. 强电网基准 (SCR=8)",
        name_en="1. Strong Grid Baseline (SCR=8)",
        description_zh="高短路比强电网下，GFL 与 GFM 均具充裕相位裕度，响应平稳。",
        description_en="High-SCR stiff grid where both GFL and GFM are well-damped.",
        grid=GridParams(scr=8.0, xr_ratio=8.0),
        gfl=GFLParams(p_ref=0.8, f_pll=12.0),
        gfm=GFMParams(p_ref=0.8, j_virt=6.0, d_virt=25.0, x_v=0.15),
        event=DisturbanceEvent(kind="p_step", t_start=0.25, dp_step=0.2),
    ),
    "weak_pll_instability": LabPreset(
        key="weak_pll_instability",
        name_zh="2. 弱电网 PLL 失稳 (SCR=1.35)",
        name_en="2. Weak Grid PLL Instability (SCR=1.35)",
        description_zh="极低短路比 + 较高 PLL 带宽触发 GFL 次同步振荡失稳；GFM/VSG 构网自主同步仍保持稳定！",
        description_en="Low SCR + high PLL bandwidth triggers GFL SSO instability while GFM stays stable.",
        grid=GridParams(scr=1.35, xr_ratio=8.0),
        gfl=GFLParams(p_ref=0.85, f_pll=35.0, zeta_pll=0.65),
        gfm=GFMParams(p_ref=0.85, j_virt=6.0, d_virt=25.0, x_v=0.15),
        event=DisturbanceEvent(kind="p_step", t_start=0.25, dp_step=0.05),
    ),
    "gfm_low_damping": LabPreset(
        key="gfm_low_damping",
        name_zh="3. 强电网低阻尼 VSG 摇摆",
        name_en="3. Stiff Grid Underdamped VSG Swing",
        description_zh="对偶失稳现象：在强电网下若 VSG 阻尼 D 过小且惯量 J 过大，GFM 反现次同步功角摇摆！",
        description_en="Dual instability: on a stiff grid with tiny D and large J, GFM exhibits underdamped SSO swing.",
        grid=GridParams(scr=8.0, xr_ratio=10.0),
        gfl=GFLParams(p_ref=0.8, f_pll=12.0),
        gfm=GFMParams(p_ref=0.8, j_virt=14.0, d_virt=1.5, x_v=0.06),
        event=DisturbanceEvent(kind="p_step", t_start=0.25, dp_step=0.15),
    ),
    "lvrt_fault": LabPreset(
        key="lvrt_fault",
        name_zh="4. 深度短路故障 LVRT (Vg→0.2pu)",
        name_en="4. Deep Fault LVRT (Vg→0.2pu)",
        description_zh="250 ms 深度电压跌落：观察 GFL 无功优先穿越 vs GFM 自适应虚拟阻抗限流与功角暂态恢复。",
        description_en="250 ms deep voltage sag comparing GFL reactive priority vs GFM virtual-impedance LVRT.",
        grid=GridParams(scr=3.0, xr_ratio=7.0),
        gfl=GFLParams(p_ref=0.8, f_pll=10.0, lvrt_enabled=True),
        gfm=GFMParams(p_ref=0.8, j_virt=6.0, d_virt=25.0, vi_lvrt_enabled=True, p_freeze_lvrt=True),
        event=DisturbanceEvent(kind="sag", t_start=0.25, duration=0.25, v_sag=0.20),
    ),
    "freq_inertia": LabPreset(
        key="freq_inertia",
        name_zh="5. 电网频率跌落 (Δf=-0.5Hz)",
        name_en="5. Grid Frequency Drop (Δf=-0.5Hz)",
        description_zh="电网频率以 -1.5 Hz/s 跌落：GFM 释放虚拟惯量与一次调频功率支撑电网，GFL 仅被动跟随。",
        description_en="Grid frequency drops at -1.5 Hz/s: GFM injects synthetic inertia power while GFL passively follows.",
        grid=GridParams(scr=3.0, xr_ratio=7.0),
        gfl=GFLParams(p_ref=0.7, f_pll=14.0),
        gfm=GFMParams(p_ref=0.7, j_virt=8.0, d_virt=25.0),
        event=DisturbanceEvent(kind="freq_drop", t_start=0.25, df_hz=-0.5, rocof_hz_s=-1.5),
    ),
    "phase_jump": LabPreset(
        key="phase_jump",
        name_zh="6. 弱电网大相位跳变 (-35°)",
        name_en="6. Weak Grid Phase Jump (-35°)",
        description_zh="线路故障切除引发 -35° 电网相角突变：对比 PLL 锁相冲击与 VSG 虚拟转子惯性缓冲。",
        description_en="-35 deg grid phase jump comparing PLL angle shock vs VSG virtual rotor inertial buffering.",
        grid=GridParams(scr=2.0, xr_ratio=7.0),
        gfl=GFLParams(p_ref=0.75, f_pll=18.0),
        gfm=GFMParams(p_ref=0.75, j_virt=6.0, d_virt=25.0),
        event=DisturbanceEvent(kind="phase_jump", t_start=0.25, phase_deg=-35.0),
    ),
}
