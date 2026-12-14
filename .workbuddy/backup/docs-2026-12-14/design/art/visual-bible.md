# 《合成肠摊》视觉圣经 Visual Bible

> 版本 v1.0 · 作者 林绘澄（art-director）· 适用：微信小游戏 canvas 场景制 · 纯合成玩法 7×7 三合一棋盘
> 本文件是美术与视觉表现的单一事实来源。所有背景图、UI 叠加、按钮样式均须对齐本文；偏离需在此标注。

---

## 0. 视觉锚点来源（已阅读确认）

用户提供 7 张等级图（桌面 1.png ~ 7.png），逐张确认风格锚点：

| 等级 | 主体 | 关键视觉特征 |
|---|---|---|
| L1 淀粉粒 | 奶白圆润淀粉球堆 | 奶白/暖白、Q弹高光、深棕描边 |
| L2 面糊碗 | 蓝边小熊碗 + 蛋黄色面糊 | 蓝白撞色、圆润厚涂、粗描边 |
| L3 生肠 | 粉色生肠 | 粉嫩、光滑高光、深粉描边 |
| L4 烤肠 | 橙红烤肠 + 斜切花纹 + 木签 | 橙红渐变、油亮高光、深红棕描边 |
| L5 脆皮肠 | 脆屑烤肠 + 番茄酱 | 金黄脆屑、暖橙、红描边 |
| L6 爆辣肠 | 红肠 + 火焰 + 辣椒 | 高饱和红但不过曝、发光点缀 |
| L7 皇冠黄金肠 | 金色发光肠 + 皇冠 + 星光 | 金黄发光、星芒、暖金氛围 |

**共性提炼**：卡通厚涂（cartoon thick-painterly）、Q弹半透明高光点、深色描边（深棕/深红棕）、暖色为主、可爱不刺眼、越高级越带发光质感。背景必须服务棋子——棋子是暖色高饱和主体，背景须暖调但更柔、更低对比、中央更干净。

**现有代码风格锚点**（`minigame/js/ui.js`、`js/scenes/menu.js`）：
- `ui.PAL` 深色夜空底 `bgTop #141024 / bgMid #231734 / bgBot #33203a`；金 `#ffd97a`、琥珀 `#ffc93c`、红 `#d92b1f`。
- `fatTitle`：白字 + 深棕粗描边 `#4a2b17`。
- `fatBtn v2`：立体底边（下方 3px 深色 `dark`）+ 圆角 + 描边 `rgba(0,0,0,0.22)` 2px + 白字无阴影加粗。

---

## 1. 整体视觉基调

1. **暖调可爱厚涂**：全程沿用等级图的卡通厚涂 + Q弹高光 + 深棕描边语言。背景是"舞台"，棋子是"主角"：背景暖调柔和、低饱和、低对比；棋子保持高饱和发光，形成天然主角层级。
2. **中央净区原则（关键）**：所有棋盘背景中央约 60% 宽高的正方形区域必须是干净、柔和、低细节的"净区"，供 7×7 棋盘格子叠加。场景氛围（灯笼、招牌、摊位台、雪花、樱花等）只分布在四周画框带（上/下/左/右边缘）。宁可四周热闹，中央绝不抢戏。
3. **一眼看清棋子**：任何背景纹理不得与奶白（L1）、粉（L3）、橙红（L4/L5）、红（L6）、金（L7）棋子撞色或形成高对比噪点；净区用暖米色/暖棕的柔光渐变，保证深描边棋子在任何底色上都有轮廓对比。
4. **发光但克制**：允许暖光晕、灯泡、星芒等发光元素，但仅限边缘装饰，亮度柔和（soft glow），禁止霓虹级高饱和、纯白过曝、硬边强光——"可爱吸引人，不刺眼"是硬指标。
5. **夜市地摊身份**：四张皮肤是同一地摊在四种情境下的换装（日常/过年/落雪/樱花），共同的识别符是：暖灯泡串、木质摊位台面、布棚/遮阳篷、竹签桶/小道具。保持系列感，让用户一眼认出"这是同一个肠摊"。

### 色板建议（Hex）

| 角色 | 色值 | 用途 |
|---|---|---|
| 主色·暖橙 | `#ff9a4d` / `#ff8a3d` | 主按钮、烤肠主色、暖光核心 |
| 主色·深棕描边 | `#4a2b17` / `#7a3f22` | 文字/按钮描边、棋子轮廓呼应 |
| 辅助·奶油米 | `#fff3e0` / `#ffeed2` | 棋盘净区底色、卡片底、正文暖白 |
| 辅助·粉橘 | `#ffb3a7` / `#ffc9b8` | 生肠粉、樱花粉、柔和点缀 |
| 辅助·天蓝 | `#7ec8ff` / `#5fa8ee` | 面糊碗蓝、雪夜冷调点缀、辅助按钮 |
| 强调·金 | `#ffd97a` / `#ffc93c` | 皇冠金、选中态、高亮、进度 |
| 强调·暖红 | `#e0452f` / `#d92b1f` | 爆辣红、警示、次数角标（原重开按钮已删） |
| 底色·夜幕紫棕 | `#2a1d2e` / `#3a2436` | 背景暗部、压暗遮罩（沿用 PAL 夜色系） |

> 净区专用渐变建议：中心 `#fff3e0` → 边缘 `#f0d8bd`（暖米→暖沙），整体亮度中高但饱和度低，棋子描边清晰可见。

---

## 2. 背景图规格（4 张棋盘皮肤 + 1 张首页背景）

### 生成通则（每张 prompt 已内置，无需额外添加）
- 棋盘背景统一 **1024×1024 正方形**；首页背景 **1024×1536 竖屏**。
- 所有 prompt 均为可直接复制的**英文全文**，已包含风格词、构图约束与负面约束。
- 关键构图口令贯穿所有背景：`clean empty central area for a 7x7 grid overlay, decorations only along the borders, no text, no letters, no grid lines, no characters`。棋盘格与棋子由 canvas 绘制，图片里**不要**出现格子、文字、角色。

---

### 2.1 普通夜市地摊 · `bg_board_stall.png`

**中文主题名**：暖灯夜市·淀粉肠摊（日常）

**建议尺寸**：1024×1024

**ImageGen Prompt（英文全文）**：

```
A cute cartoon thick-painterly illustration of a cozy Chinese night market grilled-sausage food stall at dusk, warm soft pastel color palette, glossy jelly-like highlights, clean thick dark-brown outlines, gentle warm glowing string lights, kawaii and eye-friendly, low contrast, not harsh, not over-saturated. Cozy night market stall identity: a small wooden cart counter along the bottom edge, a striped canvas awning and hanging warm-yellow lantern bulbs along the top edge, bamboo skewers, sauce bottles and a small signboard (no readable text) tucked into the side borders, soft bokeh lights in the background. IMPORTANT composition: the central 60 percent of the image is a clean, calm, softly lit empty area with a smooth warm cream-to-sandy gradient (#fff3e0 to #f0d8bd), very low detail and low contrast, reserved for a 7x7 game board grid to be overlaid on top; keep the center visually quiet and uncluttered so colorful game pieces stay readable. Place ALL props, lanterns, awning and decorations strictly along the top, bottom and side borders, framing the scene like a picture frame. No grid lines, no text, no letters, no characters, no people, no harsh neon, no pure white glare, no strong shadows in the center. Square composition.
```

---

### 2.2 中国过年场景 · `bg_board_newyear.png`

**中文主题名**：红火新年·肠摊贺岁

**建议尺寸**：1024×1024

**ImageGen Prompt（英文全文）**：

```
A cute cartoon thick-painterly illustration of a cozy Chinese Lunar New Year themed night market sausage stall, festive but soft and eye-friendly, warm red and gold pastel color palette, glossy jelly-like highlights, clean thick dark-brown outlines, gentle glowing lantern light, kawaii style, low contrast, not harsh, not over-saturated. New Year decorations: red paper lanterns and a string of small warm bulbs along the top border, red couplet banners and golden tassels along the side borders, a few plum blossoms and small firecracker motifs tucked into the corners, a wooden stall counter along the bottom edge, all in soft rounded cute shapes (no readable Chinese characters or text). IMPORTANT composition: the central 60 percent of the image is a clean, calm, softly lit empty area with a smooth warm cream-to-light-peach gradient (#fff3e0 to #f7dcc4), very low detail and low contrast, reserved for a 7x7 game board grid to be overlaid on top; keep the center visually quiet so colorful game pieces stay readable. Place ALL festive decorations strictly along the top, bottom and side borders, framing the scene like a picture frame. No grid lines, no text, no letters, no characters, no harsh neon red, no pure white glare, no strong shadows in the center. Square composition.
```

---

### 2.3 冬天下雪 · `bg_board_snow.png`

**中文主题名**：雪夜热肠·暖摊迎冬

**建议尺寸**：1024×1024

**ImageGen Prompt（英文全文）**：

```
A cute cartoon thick-painterly illustration of a cozy snowy winter night market sausage stall, warm glowing stall against a soft cool blue snowy dusk, gentle contrast, soft pastel palette, glossy jelly-like highlights, clean thick dark-brown outlines, kawaii and eye-friendly, low contrast, not harsh, not over-saturated. Winter details: soft snowflakes and snow piled on a wooden stall counter along the bottom edge, a small awning dusted with snow and warm-yellow bulbs along the top border, frosty bushes and a tiny snowman (no face detail, no text) tucked into the side borders, warm lamp glow contrasting softly with pale blue snow. IMPORTANT composition: the central 60 percent of the image is a clean, calm, softly lit empty area with a smooth warm cream-to-pale-sandy gradient (#fff3e0 to #f2e2d2), kept warm and bright, very low detail and low contrast, reserved for a 7x7 game board grid to be overlaid on top; do NOT make the center dark or blue, keep it visually quiet so colorful game pieces stay readable. Place ALL snow, awning, bulbs and decorations strictly along the top, bottom and side borders, framing the scene like a picture frame. No grid lines, no text, no letters, no characters, no harsh neon, no pure white glare, no strong shadows in the center. Square composition.
```

---

### 2.4 春日樱花夜市 · `bg_board_sakura.png`

**中文主题名**：樱吹雪·春夜肠摊（用户拍板第4皮肤，明亮粉嫩不刺眼）

**建议尺寸**：1024×1024

**ImageGen Prompt（英文全文）**：

```
A cute cartoon thick-painterly illustration of a cozy spring cherry-blossom night market sausage stall, bright soft pink and pastel palette, warm and gentle, glossy jelly-like highlights, clean thick dark-brown outlines, soft glowing lantern light, kawaii and eye-friendly, low contrast, not harsh, not over-saturated, no harsh neon pink. Sakura details: pink cherry blossom branches and hanging warm-yellow lantern bulbs along the top border, drifting soft pink petals and a wooden stall counter along the bottom edge, small blossom bushes and a tiny spring signboard (no readable text) along the side borders, pale pink and warm cream tones with a gentle spring glow. IMPORTANT composition: the central 60 percent of the image is a clean, calm, softly lit empty area with a smooth warm cream-to-light-pink gradient (#fff3e0 to #fbe4e0), very low detail and low contrast, reserved for a 7x7 game board grid to be overlaid on top; keep the center visually quiet and mostly cream so colorful game pieces stay readable. Place ALL blossoms, petals, lanterns and decorations strictly along the top, bottom and side borders, framing the scene like a picture frame. No grid lines, no text, no letters, no characters, no harsh neon, no pure white glare, no strong shadows in the center. Square composition.
```

---

### 2.5 首页背景 · `bg_home_new.jpg`

**中文主题名**：夜市招牌·首页主视觉（与棋盘同系列，仅换背景，UI 结构与按钮不变）

**建议尺寸**：1024×1536（竖屏）

**首页特殊约束**：首页顶部会被 0~45% 高度的深色渐变遮罩压暗（`rgba(20,8,4,0.55)→0`）以保证 `fatTitle` 白字可读，因此**顶部区域元素须偏暗/偏空**，把视觉亮点放在中下部；同时首页是滚动内容（天数徽章、债务卡、多个胖按钮），主体需整体偏暗偏柔，避免与白色卡片 `#fff2f0`、白字抢对比。

**ImageGen Prompt（英文全文）**：

```
A cute cartoon thick-painterly illustration of a cozy Chinese night market grilled-sausage food stall as a vertical background for a mobile game home screen, warm soft pastel color palette, glossy jelly-like highlights, clean thick dark-brown outlines, gentle warm glowing string lights, kawaii and eye-friendly, low contrast, not harsh, not over-saturated. Vertical portrait composition: cozy night market stall scene with a wooden cart counter near the lower third, striped canvas awning and hanging warm-yellow lantern bulbs across the upper area, bamboo skewers, sauce bottles and small props near the bottom and side borders, soft warm bokeh lights, a dark dusky purple-brown night sky at the very top. IMPORTANT composition: the top 40 percent should be relatively dark, simple and uncluttered (a title will be placed over it), and the middle-to-lower area should be a calm, softly lit, low-detail warm background so that white UI cards and colorful buttons overlaid on top stay clearly readable; keep the overall image muted and low contrast, never busy. No text, no letters, no characters, no people, no grid lines, no harsh neon, no pure white glare. Vertical portrait composition, 2:3 aspect ratio.
```

---

## 3. 棋盘格 UI 叠加建议

目标：让 7×7 格子清晰可点，同时 L1–L7 棋子在任何格子底色上都轮廓分明、颜色不被污染。

- **棋盘底板**：在净区中央叠加一块圆角半透明底板，`rgba(255,243,224,0.35)` ~ `rgba(60,38,28,0.18)` 视皮肤明度微调；作用是压低背景纹理、统一棋子衬底，而不是盖住背景氛围。圆角半径建议 16–20px。
- **普通格底色**：暖白半透明 `rgba(255,246,232,0.28)`，圆角 10px；格间隙 6–8px，让棋盘"分格"感来自格子本身而非背景图。
- **普通格描边**：`rgba(122,63,34,0.28)`（呼应深棕描边），线宽 1.5px。深描边棋子落在浅格上对比充足。
- **可放置/可合成高亮**：底色升为 `rgba(255,217,122,0.30)`（强调金），描边 `#ffc93c` 2px + 轻微发光 `shadowColor rgba(255,201,60,0.7) / shadowBlur 12`；用于提示键与拖拽中的合法目标，呼吸式透明度（0.7~1.0）循环。
- **选中/按下态**：描边加粗至 3px、颜色 `#ff9a4d`（暖橙主色），底板轻微放大 1.03 倍 + 阴影加深，给出"捏住"的 Q弹手感（呼应棋子质感）。
- **空格 vs 有子格**：空格保持最淡（`rgba(255,246,232,0.20)`），有子格底稍实，进一步突出棋子。
- **可读性红线**：叠加层整体不透明度不得让中心背景亮度提升超过约 20%（避免把棋子奶白高光"吃掉"）；任何高亮都不得使用纯白或高饱和青/紫，防止与棋子撞色。深色夜幕皮肤（如默认 PAL 夜空）若作为棋盘底，须先铺暖米半透明底板再画格子。

---

## 4. 辅助功能按钮视觉样式（提示 / 打乱 / 撤回 / 交换）

严格对齐 `fatBtn v2`：立体底边（下方 3px 深色 `dark`）+ 圆角 `r = min(16, h*0.36)` + 描边 `rgba(0,0,0,0.22)` 2px + 白字加粗无阴影。四个按钮用不同填充色区分功能，但共用同一结构与色温（暖调、不刺眼）。重开按钮已于 2026-12-14 删除（回主页即可重开），原第 4 格改为「交换」，沿用其暖橙红 `#ff8a5a`。

| 按钮 | fill（正面） | dark（立体底边） | 图标建议 | 视觉语义 |
|---|---|---|---|---|
| 提示 | `#5fa8ee` 天蓝 | `#4a8ed0` | 灯泡/问号 | 冷静、指引，呼应 L2 碗蓝 |
| 打乱 | `#8c6cff` 紫 | `#6f52d6` | 交叉箭头 | 变化、洗牌，沿用交易所紫 |
| 撤回 | `#40c4b5` 青绿 | `#2ea395` | 回退箭头 | 安全、回退，沿用摊位升级青 |
| 交换 | `#ff8a5a` 暖橙红 | `#d96f22` | 双向换箭头 | 交换、位置调整；沿用原重开位配色，警示但克制 |

- **尺寸与排布**：四按钮等宽成一行（x=12+i×90），宽 80px / 间距 10px / 高 40px；字号 14px bold；图标 16–18px 置于文字左侧或上方。
- **交换选择态**：按钮切 `#ffd97a` 金底 + 深棕字「取消」，棋盘已选第一粒套暖金高亮环（3px + 1px 深棕内描边）。
- **状态**：
  - 不可用（如无可撤回步骤、提示次数用尽）：fill 降饱和灰 `#c9bcb2` / dark `#b0a49a`，文字 `#fff` 或深灰 `#6b6472`，透明度 0.85。
  - 按下：整体上移 1–2px 并消除底边露出（模拟按下嵌入），或 bottom edge 收窄至 1px；松开回弹。
  - 有次数角标（提示/撤回剩余次）：右上角小圆形徽章 `#ffd97a` 底 + 深棕数字，圆角描边呼应金强调色。
- **一致性红线**：不使用阴影文字（沿用"看得清为先"原则）；描边始终是 `rgba(0,0,0,0.22)` 2px；任何按钮不得比"开始营业"主按钮 `#ff8a3d` 更抢眼——主次分明。

---

## 5. 待用户/主理人确认与风险

- **待拍板**：第 4 皮肤主题已定为"春日樱花夜市"（明亮粉嫩不刺眼），prompt 已按此撰写；如需更换主题名请回传以便同步改 prompt。
- **引擎对齐**：本方案为 canvas 位图背景 + 程序绘制格子/按钮，不涉及 shader/后处理；图片以 `bg.cover()` 类似机制铺满，需确认 `bg.js` 对新文件名（`bg_board_*`、`bg_home_new`）的加载与缩放（cover/contain）策略——存在风险，请主理人转程基岩核对。
- **可访问性**：本版本视觉分级建议 **Basic**；UX 规格（design-strategist 产出）应引用此分级。关键文本已按现有规范使用白字/深描边保证对比；色盲模式、文本缩放属更高分级，本期不含。
- **生成后校验**：5 张图生成后请回传给我做资产审计（净区是否够干净、是否有意外文字/格子、是否刺眼），不符合则给出迭代 prompt。
