"""
Scenario presets covering weak-grid and grid-forming/grid-following stability cases.
"""

from __future__ import annotations

from dataclasses import dataclass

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


PRESETS: dict[str, LabPreset] = {
    "strong_baseline": LabPreset(
        key="strong_baseline",
        name_zh="1. 强电网基准 (SCR=8)",
        name_en="1. Strong Grid Baseline (SCR=8)",
        description_zh="高短路比基准工况下，GFL 与 GFM 均具有正相位裕度，阶跃响应平稳收敛。",
        description_en="High-SCR baseline where both GFL and GFM are well-damped.",
        grid=GridParams(scr=8.0, xr_ratio=8.0),
        gfl=GFLParams(p_ref=0.8, f_pll=12.0),
        gfm=GFMParams(p_ref=0.8, j_virt=6.0, d_virt=25.0, x_v=0.15),
        event=DisturbanceEvent(kind="p_step", t_start=0.25, dp_step=0.2),
    ),
    "weak_pll_instability": LabPreset(
        key="weak_pll_instability",
        name_zh="2. 弱电网 PLL 失稳 (SCR=1.35)",
        name_en="2. Weak Grid PLL Instability (SCR=1.35)",
        description_zh="低短路比与 35 Hz PLL 带宽触发 GFL 约 18.4 Hz 次同步振荡失稳，同工况下 GFM 保持稳定。",
        description_en="Low SCR and 35 Hz PLL bandwidth trigger ~18.4 Hz GFL SSO while GFM remains stable.",
        grid=GridParams(scr=1.35, xr_ratio=8.0),
        gfl=GFLParams(p_ref=0.85, f_pll=35.0, zeta_pll=0.65),
        gfm=GFMParams(p_ref=0.85, j_virt=6.0, d_virt=25.0, x_v=0.15),
        event=DisturbanceEvent(kind="p_step", t_start=0.25, dp_step=0.05),
    ),
    "gfm_low_damping": LabPreset(
        key="gfm_low_damping",
        name_zh="3. 强电网低阻尼 VSG 摇摆",
        name_en="3. Stiff Grid Underdamped VSG Swing",
        description_zh="对偶失稳工况：强电网下阻尼 D 偏小且惯量 J 偏大时，VSG 出现欠阻尼功角摇摆，GFL 维持稳定。",
        description_en="Dual instability case: on a stiff grid with small D and large J, VSG shows poorly damped swing while GFL stays stable.",
        grid=GridParams(scr=8.0, xr_ratio=10.0),
        gfl=GFLParams(p_ref=0.8, f_pll=12.0),
        gfm=GFMParams(p_ref=0.8, j_virt=14.0, d_virt=1.5, x_v=0.06),
        event=DisturbanceEvent(kind="p_step", t_start=0.25, dp_step=0.15),
    ),
    "lvrt_fault": LabPreset(
        key="lvrt_fault",
        name_zh="4. 深度短路故障 LVRT (Vg→0.2pu)",
        name_en="4. Deep Fault LVRT (Vg→0.2pu)",
        description_zh="250 ms 对称电压跌落至 0.2 pu：对比 GFL 无功优先穿越与 GFM 自适应虚拟阻抗限流及功角恢复。",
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
        description_zh="电网频率按 -1.5 Hz/s 跌落：GFM 输出虚拟惯量与一次调频功率支撑，GFL 按设定值被动跟随。",
        description_en="Grid frequency drops at -1.5 Hz/s: GFM injects synthetic inertia power while GFL holds its setpoint.",
        grid=GridParams(scr=3.0, xr_ratio=7.0),
        gfl=GFLParams(p_ref=0.7, f_pll=14.0),
        gfm=GFMParams(p_ref=0.7, j_virt=8.0, d_virt=25.0),
        event=DisturbanceEvent(kind="freq_drop", t_start=0.25, df_hz=-0.5, rocof_hz_s=-1.5),
    ),
    "phase_jump": LabPreset(
        key="phase_jump",
        name_zh="6. 弱电网大相位跳变 (-35°)",
        name_en="6. Weak Grid Phase Jump (-35°)",
        description_zh="线路故障切除引发 -35° 电网相角突变：对比弱电网下 PLL 锁相冲击与 VSG 虚拟转子惯性过渡。",
        description_en="-35 deg grid phase jump comparing PLL angle transient vs VSG virtual-rotor inertial response.",
        grid=GridParams(scr=2.0, xr_ratio=7.0),
        gfl=GFLParams(p_ref=0.75, f_pll=18.0),
        gfm=GFMParams(p_ref=0.75, j_virt=6.0, d_virt=25.0),
        event=DisturbanceEvent(kind="phase_jump", t_start=0.25, phase_deg=-35.0),
    ),
}
