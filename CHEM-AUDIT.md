# 单机与联机共用的化学结算

以下数据从当前模块读取。共 68 条分环境半反应，自动生成 1024 条总反应。数值沿用项目电势模型，未逐项独立实测。

## 极酸 SO₂ 与 Cl₂

```json
{
  "id": "auto:Cl2/Cl:acid+S6/S4:acid",
  "name": "Cl2 + SO2 + 2H2O → 2Cl- + SO4^2- + 4H+",
  "oxidant": "Cl2",
  "reductant": "SO2",
  "oxidantCoef": 1,
  "reductantCoef": 1,
  "reactants": [
    {
      "species": "Cl2",
      "coef": 1
    },
    {
      "species": "SO2",
      "coef": 1
    },
    {
      "species": "H2O",
      "coef": 2
    }
  ],
  "products": [
    {
      "species": "Cl-",
      "coef": 2
    },
    {
      "species": "SO4^2-",
      "coef": 1
    },
    {
      "species": "H+",
      "coef": 4
    }
  ],
  "environment": "acid",
  "environmentIon": "H+",
  "environmentCoef": 0,
  "environmentProductCoef": 4,
  "waterCoef": 2,
  "waterProductCoef": 0,
  "acidE0": {
    "oxidant": 1.36,
    "reductant": 0.17
  },
  "sourceHalfReactions": [
    "Cl2/Cl:acid",
    "S6/S4:acid"
  ],
  "deltaE": 1.19
}
```

各投 1.00 mol 时，消耗 2.00 mol 水，生成 4.00 mol 背景 H⁺。按本局规则，结算量为 1 + 1 + 4 = 6.00 mol，奖励上限 5.00 mol。溶液容量增加 3.00 mol。水作为背景溶剂参与配平和日志。

## 常见组合审计

下表将每种原料各放入 1 mol，取当前环境稳定形态后按最大正电势差选第一步。后续还会继续搜索连锁。

| 初始物种 | 环境 | 首步 | ΔE / V |
| --- | --- | --- | --- |
| SO2 + Cl2 | acid | Cl2 + SO2 + 2H2O → 2Cl- + SO4^2- + 4H+ | 1.19 |
| SO2 + Cl2 | base | Cl2 + SO3^2- + 2OH- → 2Cl- + SO4^2- + H2O | 2.29 |
| H2S + Cl2 | acid | Cl2 + H2S → 2Cl- + S + 2H+ | 1.21 |
| H2S + Cl2 | base | Cl2 + S2- → 2Cl- + S | 1.69 |
| MnO4- + I- | acid | 2MnO4- + 16H+ + 10I- → 2Mn2+ + 8H2O + 5I2 | 0.98 |
| MnO4- + I- | base | 2MnO4- + H2O + I- → 2MnO2 + 2OH- + IO3- | 0.09 |
| Cr2O7^2- + Fe2+ | acid | Cr2O7^2- + 14H+ + 6Fe2+ → 2Cr3+ + 7H2O + 6Fe3+ | 0.56 |
| Cr2O7^2- + Fe2+ | base | CrO4^2- + 4H2O + 3Fe(OH)2 → Cr(OH)3 + 2OH- + 3Fe(OH)3 | 0.43 |
| NO3- + Fe2+ | acid | NO3- + 2H+ + 2Fe2+ → NO2- + H2O + 2Fe3+ | 0.07 |
| NO3- + Fe2+ | base | NO3- + H2O + 2Fe(OH)2 → NO2- + 2Fe(OH)3 | 0.57 |
| ClO- + I- | acid | ClO- + 2H+ + 2I- → Cl- + H2O + I2 | 0.36 |
| ClO- + I- | base | 3ClO- + I- → 3Cl- + IO3- | 0.39 |
| O2 + Fe2+ | acid | O2 + 4H+ + 4Fe2+ → 2H2O + 4Fe3+ | 0.46 |
| O2 + Fe2+ | base | O2 + 2H2O + 4Fe(OH)2 → 4Fe(OH)3 | 0.96 |

补齐酸性 S/H₂S，修复 S²⁻ 原子数解析、I₂/I⁻ 逆向系数、银和铬两种环境下的系数差异。硫酸根/SO₂ 与 Cl₂/Cl⁻ 原已存在，已移除硫的额外手工改写。极碱下 SO₂、H₂S、重铬酸根分别按亚硫酸根、硫离子、铬酸根处理。ΔE 使用反应对的电势，避免同一物种在不同氧化还原对中的电势混用。

## 极碱金属半反应

| 还原半反应 | 游戏 E° / V |
| --- | --- |
| Mg(OH)2 + 2e- → Mg + 2OH- | -2.69 |
| Al(OH)4- + 3e- → Al + 4OH- | -2.36 |
| Fe(OH)3 + e- → Fe(OH)2 + OH- | -0.56 |
| Fe(OH)2 + 2e- → Fe + 2OH- | -0.89 |
| Cu(OH)2 + 2e- → Cu + 2OH- | -0.22 |
| Ag2O + H2O + 2e- → 2Ag + 2OH- | 0.34 |
| Zn(OH)4^2- + 2e- → Zn + 4OH- | -1.19 |
| MnO4- + 2H2O + 3e- → MnO2 + 4OH- | 0.59 |
| MnO2 + 2e- + 2H2O → Mn(OH)2 + 2OH- | -0.15 |
| Mn(OH)2 + 2e- → Mn + 2OH- | -1.55 |
| CrO4^2- + 4H2O + 3e- → Cr(OH)3 + 5OH- | -0.13 |
| Cr(OH)3 + e- → Cr(OH)2 + OH- | -0.80（估算） |
| Cr(OH)3 + 3e- → Cr + 3OH- | -1.00 |

Al(OH)4-、Zn(OH)4^2- 是计入容量的络离子，其他指定金属的沉淀不计容量。Ag+ 和 Cu+ 每两份生成一份氧化物，无法成对的 0.01 mol 暂存至下一次同种配对或切酸时归还。切回酸性时，可逆表内的氢氧化物等量转回阳离子，Ag2O、Cu2O 转回双倍 mol 的阳离子。

## 特殊物种与精度

NaH、NaN3、P2O3、N2O、N2O5、NO2、MnO4^2- 保留数据库记录，未进入抽牌池。I2O5、Cl2O、SO3、P2O5、Cr2O3、CrO3、Mn2O7 使用 SPECIAL_REACTIONS 单向形式水解，随后按 REVERSIBLE_FORMS 的 14 对酸碱形态转换。极酸下 CrO3 先变为 CrO4^2-，每两份合为一份 Cr2O7^2-，余 0.01 mol 铬酸根留在溶液。切酸不会脱水生成原氧化物。形态转换不参与电子或反应消耗统计，不产生额外反应奖励。无机物形态采用游戏规则模型，未求解真实溶度、酸碱平衡或速率。反应进度取两侧可用组数的小值，用量和产量分别保留至 0.01 mol，两种原料任一用量不足以舍入至 0.01 mol 时不执行。
