# 弱电网与构网型逆变器（GFM / VSG & 下垂直控）交互式失稳实验室

[English](README.md) | 简体中文

> **在线交互式实验室（GitHub Pages）：** **[https://hhxx6666.github.io/weak-grid-lab/](https://hhxx6666.github.io/weak-grid-lab/)** — 免安装，浏览器内直接运行 10 kHz RK4 实时仿真。
>
> **单文件离线版：** 可在 [GitHub Releases](https://github.com/hhxx6666/weak-grid-lab/releases) 下载 `weak-grid-lab-standalone.html`（或直接双击仓库内的 [`dist/weak-grid-lab-standalone.html`](dist/weak-grid-lab-standalone.html)）离线运行。

一个轻量级、零外部依赖、开源的 Web + Python 电力电子稳定性仿真实验室。在浏览器中以 **10 kHz（步长 100 µs）RK4 电磁暂态步长** 实时探索弱电网次同步振荡（SSO）、虚拟惯量、低电压穿越（LVRT）、广义阻抗奈奎斯特判据、模态参与因子与二维稳定域相图，并附带与公开 IEEE 经典文献解析公式的交叉校验。

![15 秒交互实录：点击二维 SCR × f_PLL 稳定域相图从 SCR = 4.00 跳至 1.35，GFL 爆发 18.4 Hz 次同步振荡、极点跨入右半平面且 PLL 参与因子主导、GFM/VSG 保持稳定，一键导出配对 CSV 拖入 TraceLab CSV 自动标红超差区间](docs/weak-grid-demo.gif)

*15 秒闭环演示：点击二维 `SCR × f_PLL` 稳定域相图从绿区 `SCR = 4.00` 跨过 `Re(λ) = 0` 白线跳至 `SCR = 1.35`，GFL 出现 **18.4 Hz 次同步振荡**、极点进入右半平面且 PLL 状态主导参与因子，GFM/VSG 保持平稳；随后导出配对 CSV 载入 [TraceLab CSV](https://hhxx6666.github.io/tracelab-csv/)，自动按 `trigger_event` 对齐并标红 `±0.10 pu` 超差区间。静态界面见 [docs/ui_dashboard.png](docs/ui_dashboard.png)，定量文献基准曲线见 [docs/stability_comparison.png](docs/stability_comparison.png)。*

## 功能结构

1. **双构网型控制架构对比（`vsg_va` 与 `droop_dvc`）**：
   - **架构 A — 动态虚拟导纳 VSG（`vsg_va`，14 阶）**：摇摆方程（虚拟惯量 $J$ / 阻尼 $D$）、动态虚拟定子导纳、内环 dq 电流 PI 与自适应虚拟阻抗圆形限流。
   - **架构 B — P-f / Q-V 下垂直控 GFM（`droop_dvc`，11 阶）**：一阶有功滤波下垂（$\Delta\omega = (P_{\text{ref}} - P_f)/D$，无显式转子惯量状态）、无内环电流 PI 直接电压调制、高通暂态主动阻尼与门槛虚拟阻抗（TVI）限流。
   - 两种结构在弱电网（`SCR = 1.35`）下均维持小信号稳定（同工况 GFL 出现 18.4 Hz 次同步振荡），且在强电网低阻尼（`SCR = 8.0, D = 1.5`）下均出现对偶失稳（特征频率分别为 1.69 Hz 与 20.65 Hz）。
2. **二维稳定域相图（`SCR × f_PLL` 与 `GFM` 相图）**：
   - 实时计算二维热图并以白线标出 $\max \text{Re}(\lambda) = 0$ 稳定边界；点击任意点可直接跳转工况，当当前参数超出相图坐标范围时会在边沿给出超界指示。
3. **模态参与因子、悬浮读数与精确参数键入**：
   - 浏览器端通过复位移反迭代求解左右特征向量并计算归一化参与因子 $p_{ki} = \frac{|V_{ki} W_{ik}|}{\sum_m |V_{mi} W_{im}|}$；示波器、奈奎斯特、波特图与极点图均支持鼠标悬浮读数，所有控制参数支持滑块拖动与直接数值键入。
4. **可复现工况文件导出/导入（`weak-grid-lab/case/v1`）**：
   - 将全部电网/控制器参数、GFM 架构与注入扰动导出为单个 JSON（示例 [weak_grid_pll_sso.json](examples/weak_grid_pll_sso.json)），可在浏览器与 Python CLI（`run-case`）之间复现同一算例。工况文件保存一次扰动及其起始时刻 `event.t_start`（秒）。两端接受的步长 `solver.dt` 为 20 至 500 µs，默认 100 µs。
5. **GFL / GFM 配对时域 CSV 导出（适配 TraceLab CSV）**：
   - 默认以 10 kHz 求解，每 20 步记录一次，CSV 采样率为 500 Hz。导出列名一致的 `GFM`（基准）与 `GFL`（待测）时域波形 CSV（含 `time_s`、`freq_Hz`、`P_pu`、`Q_pu`、`Vp_pu`、`Ig_pu`、`delta_deg`、`va..ic` 及扰动时刻 `0 -> 1` 的 `trigger_event` 列），可直接拖入 [TraceLab CSV](https://hhxx6666.github.io/tracelab-csv/) 做触发对齐与超差区间统计。

## 文献基准校验与解析核验

运行 `PYTHONPATH=python python -m weak_grid_lab.cli benchmark` 可完整复现以下数据：

### 1. Sun (2011) / Wen et al. (2015) IEEE TPEL 解析 dq 阻抗判据 vs. 15 阶非线性 ODE

使用独立闭式频域 2×2 导纳矩阵 $\mathbf{Y}_{\text{Wen2015}}(j\omega)$ + Sun (2011) 广义奈奎斯特判据求得的 GFL 临界短路比 $SCR_{\text{crit}}$（$P_{\text{ref}} = 0.80\text{ pu}$）：

| $f_{\text{PLL}}$ (Hz) | $X/R$ | $SCR_{\text{crit}}$（解析模型） | $SCR_{\text{crit}}$（15 阶 ODE） | 相对误差 | 临界振荡频率（解析 vs. ODE） |
| :---: | :---: | :---: | :---: | :---: | :---: |
| 12.0 | 8.0 | 2.2366 | 2.2205 | **0.72%** | 22.74 Hz vs. 22.61 Hz |
| 20.0 | 8.0 | 2.9661 | 2.9448 | **0.72%** | 30.39 Hz vs. 30.33 Hz |
| 35.0 | 8.0 | 3.6437 | 3.6109 | **0.91%** | 42.13 Hz vs. 41.64 Hz |
| 20.0 | 4.0 | 2.7610 | 2.7382 | **0.83%** | 29.31 Hz vs. 28.89 Hz |

### 2. Kundur (1994, Ch. 12) 二阶摇摆方程解析模态 vs. 14 阶 VSG ODE（$J=6\text{ s}, D=25$）

| $SCR$ | $f_{\text{Kundur}}$ | $f_{\text{ODE}}$ | 频率相对误差 | $\zeta_{\text{Kundur}}$ vs. $\zeta_{\text{ODE}}$ |
| :---: | :---: | :---: | :---: | :---: |
| 8.0 | 2.157 Hz | 2.125 Hz | **1.47%** | 0.152 vs. 0.111 |
| 3.0 | 1.564 Hz | 1.557 Hz | **0.45%** | 0.207 vs. 0.178 |
| 1.5 | 1.063 Hz | 1.075 Hz | **1.17%** | 0.298 vs. 0.276 |

> **为什么 $\zeta_{\text{ODE}}$ 低于 $\zeta_{\text{Kundur}}$（在 `SCR=8` 时偏低约 27%，在 `SCR=1.5` 时收敛至 7%）？**
> 经典二阶无损摇摆公式未计入有功测量滤波环节（$\tau_p = 5\text{ ms}$）相位滞后、虚拟定子与 LC 滤波电磁暂态、线路电阻 $R_g + R_v$ 及内环电流环动态。这些滞后环节在较高机电振荡频率下会等效引入负阻尼，因此强网（`SCR=8`, $f_n = 2.13\text{ Hz}$）下阻尼折减最显著，随电网变弱（`SCR=1.5`, $f_n = 1.08\text{ Hz}$）自然收敛。频率吻合在 1.5% 内同时准确反映强网阻尼折减，正是 14 阶高保真模型区别于二阶简化模型的物理依据。

### 3. 解析 11×11 雅可比 vs. 中心差分（$\varepsilon = 10^{-6}$）核验

以 `droop_dvc` 的闭式手推解析雅可比对照实时数值差分雅可比：
- **矩阵元素最大绝对误差**：`4.76 × 10⁻⁷`
- **全部特征值最大绝对误差**：`1.09 × 10⁻⁷`

### 4. 跨构网架构稳定性对照（`GFL` vs. `GFM-VSG` vs. `GFM-Droop`）

`cli benchmark` 第 4 节输出全部 6 个场景的跨架构对照表：在弱网 PLL 失稳工况（`SCR=1.35`）下两种构网实现均稳定，在强网低阻尼工况（`SCR=8.0, D=1.5`）下均呈现对偶失稳（`1.69 Hz` vs. `20.65 Hz`）。

## 适用域与建模边界（Scope of Validity）

1. **局部指标 vs. 全局稳定**：在不稳定工况（$\max \text{Re}(\lambda) > 0$）下，线性化所围绕的平衡点并非吸引子，s 平面极点与 GNC 仅提供**局部小信号失稳判据**；非线性极限环、限幅振荡与暂态功角失步须结合时域轨迹及 `δ-Δf` / `P-δ` 相图综合判断。
2. **饱和与 LVRT 大信号期不适用小信号判据**：小信号阻抗（GNC / Bode）与特征值均假设系统处于未饱和的光滑稳态；在深度 LVRT 电压跌落、触发 `I_max / V_max` 限幅或自适应虚拟阻抗限流期间，线性小信号判据**不成立**（顶部固定状态栏会切换为黄色提示并列出激活的限幅项）。
3. **中心差分雅可比精度**：实时分析采用中心差分（$\varepsilon = 10^{-6}$），虽在标幺化常规工况下与解析雅可比吻合至 $10^{-7}$ 量级，但在极端病态参数下仍建议以时域积分与 Python 基准双重复核。

## 工程笔记与已知局限

- **为何采用标幺化 dq 平均模型与 10 kHz RK4 步长**：固定 100 µs 步长的平均值桥臂模型足以在浏览器端实时分辨 PLL、外环功率同步、内环电流与 LCL 滤波器在数百赫兹内的主导动态，且无 PWM 开关刚性开销。相应代价是未计入开关谐波、死区畸变以及数字控制采样与 PWM 装载延时（典型 $1.5 T_s$），因此千赫兹以上的高频谐振不在本工具的覆盖范围内。
- **为何同时保留两种 GFM 实现**：同时实现 14 阶虚拟导纳 VSG 与 11 阶无内环下垂直控，是为了确认弱网稳定与强网低阻尼失稳属于构网同步机理的共性现象，而不是某一组摇摆方程参数调出来的特例。
- **当前验证边界**：现有自动化校验覆盖 Sun (2011) / Wen (2015) / Kundur (1994) 文献解析基准、11×11 解析雅可比核验以及 18 组 Python-JS 金标点，但尚未纳入硬件在环（HIL）或实验室真实逆变器示波器实测波形；后续计划通过 `TraceLab CSV` 链路补充实测对照数据。

## 快速开始

### 1. 免安装直接体验（在线或单文件离线）

- **在线打开（GitHub Pages）：** 直接访问 **[https://hhxx6666.github.io/weak-grid-lab/](https://hhxx6666.github.io/weak-grid-lab/)**。
- **零依赖离线打开：** 双击 [`dist/weak-grid-lab-standalone.html`](dist/weak-grid-lab-standalone.html)（或在 [GitHub Releases](https://github.com/hhxx6666/weak-grid-lab/releases) 下载附件）即可运行完整实验室。
- **联动 TraceLab CSV 定量对比：** 点击顶部栏 **数据 / 导出 ▾ → 导出 GFM + GFL 配对 CSV (TraceLab)**，随后直接拖入 **[TraceLab CSV](https://hhxx6666.github.io/tracelab-csv/)**（自动识别 `time_s` 时间列与 `trigger_event` 触发沿）。

### 2. 自动化测试（Python + 浏览器/Node JS）、外部基准与工况复现

```bash
# 0) 可选：以可编辑模式安装，直接启用 `weak-grid-lab` CLI 命令
python -m pip install -e .
weak-grid-lab --version

# 1) Python 物理、双构网架构、参与因子、外部基准、CLI 与 JSON 回归测试（12 项）
python -m unittest discover -s python/tests -v

# 2) 浏览器/Node JavaScript 引擎测试（26 项，含 18 组 Python-JS 金标对差、LVRT 警告横幅触发、惯量响应、相图、JSON 与 CSV 导出）
node web/tests/test_web_engine.js
# 或直接在浏览器打开 web/tests/runner.html 运行同一套测试！

# 3) 运行 4 节外部基准报告（Sun/Wen、Kundur、解析雅可比、跨架构矩阵）
PYTHONPATH=python python -m weak_grid_lab.cli benchmark

# 4) 在 Python 中直接复现浏览器导出的工况 JSON
PYTHONPATH=python python -m weak_grid_lab.cli run-case examples/weak_grid_pll_sso.json

# 5) 重新打包并校验单文件离线 HTML
PYTHONPATH=python python -m weak_grid_lab.bundle
PYTHONPATH=python python -m weak_grid_lab.bundle --check
```

仓库内置 GitHub Actions 持续集成工作流（`.github/workflows/ci.yml`：同步运行 Python 测试、外部基准、Node JS 测试与单文件构建校验）与 GitHub Pages 自动部署工作流（`.github/workflows/pages.yml`）。版本记录见 [CHANGELOG.md](CHANGELOG.md)。

## 引用

如果这个实验室用在了学术工作中，请通过 [`CITATION.cff`](CITATION.cff) 引用（GitHub 会据此显示 **Cite this repository** 按钮），或使用：

```bibtex
@software{wu2026weakgrid,
  author  = {Wu, Jiawei},
  title   = {WeakGrid-GFM Lab: Interactive Weak-Grid Stability Laboratory for GFL and Grid-Forming (GFM/VSG & Droop-DVC) Inverters},
  year    = {2026},
  version = {0.3.1},
  url     = {https://github.com/hhxx6666/weak-grid-lab},
  license = {MIT}
}
```

## 开源协议

MIT License — 详见 [LICENSE](LICENSE)。
