'use strict'
// 纯合成逻辑：无 wx / 渲染依赖，可在 Node 下直接单测。
// 规则来源：GDD v2 第3章（四方向 flood fill / 三合一 / 固定落点 / 递归连锁 / MAX_LEVEL 保护）
// 与 UX 规格 §3（提示打分 / 打乱守恒重排 / 不留死局）

// SIDE 是「默认/正式关」边长。逻辑函数一律按传入 grid.length 推导实际边长，
// 因此第一关 3×3、第二关 7×7 共用同一套规则，7×7 行为与改造前完全一致。
const SIDE = 7
const EMPTY = 0

// 等级表：索引 0 占位，1..7 为真实等级。后续扩展 L8-L10 只需在此追加，并把 maxLevel 参数传入。
// color 为缺图时的兜底配色；img 为美术贴纸相对路径。
const LEVELS = [
  { lv: 0, name: '', img: '', color: '#2a2233' },
  { lv: 1, name: '淀粉粒', img: 'img/L1.png', color: '#f3e2c0' },
  { lv: 2, name: '面糊', img: 'img/L2.png', color: '#e9c98b' },
  { lv: 3, name: '生肠', img: 'img/L3.png', color: '#e3a978' },
  { lv: 4, name: '烤肠', img: 'img/L4.png', color: '#d98850' },
  { lv: 5, name: '脆皮肠', img: 'img/L5.png', color: '#cf6a3a' },
  { lv: 6, name: '爆辣肠', img: 'img/L6.png', color: '#d33b26' },
  { lv: 7, name: '传说肠', img: 'img/L7.png', color: '#ffd24a' }
]
const MAX_LEVEL = LEVELS.length - 1

function createGrid(side) {
  const n = side || SIDE
  const g = new Array(n)
  for (let r = 0; r < n; r++) {
    g[r] = new Array(n)
    for (let c = 0; c < n; c++) g[r][c] = EMPTY
  }
  return g
}

function cloneGrid(grid) {
  const n = grid.length
  const g = new Array(n)
  for (let r = 0; r < n; r++) g[r] = grid[r].slice()
  return g
}

function inBounds(r, c, grid) {
  const n = grid ? grid.length : SIDE
  return r >= 0 && r < n && c >= 0 && c < n
}

function countEmpty(grid) {
  const n = grid.length
  let cnt = 0
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) if (grid[r][c] === EMPTY) cnt++
  }
  return cnt
}

// 四方向 flood fill：只收集与起点同等级、上下左右连通的格子（斜角不算）。
// 用显式栈迭代，避免递归深度风险。
function floodFill(grid, row, col, level) {
  const n = grid.length
  if (!inBounds(row, col, grid) || grid[row][col] !== level) return []
  const seen = new Uint8Array(n * n)
  const comp = []
  const stack = [row * n + col]
  seen[row * n + col] = 1
  while (stack.length) {
    const idx = stack.pop()
    const r = (idx / n) | 0
    const c = idx % n
    comp.push({ row: r, col: c })
    // 上 / 下 / 左 / 右
    const nb = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]
    for (let k = 0; k < 4; k++) {
      const nr = nb[k][0], nc = nb[k][1]
      if (!inBounds(nr, nc, grid)) continue
      const ni = nr * n + nc
      if (seen[ni]) continue
      if (grid[nr][nc] !== level) continue
      seen[ni] = 1
      stack.push(ni)
    }
  }
  return comp
}

// 连锁结算（GDD resolve 的迭代等价实现）：
// 从落点出发，连通块 >=3 则清空其余格、落点升一级，继续以落点检查新等级，直到不能合成或到达 maxLevel。
// onStep(step) 逐级回调，供场景播动画/音效；step = { row, col, from, to, cells }。
// 返回 steps 数组。
function resolve(grid, row, col, maxLevel, onStep) {
  const steps = []
  let r = row, c = col
  let guard = 0
  const cap = maxLevel || MAX_LEVEL
  while (guard++ <= cap) {
    const lv = grid[r][c]
    if (lv === EMPTY || lv >= cap) break
    const comp = floodFill(grid, r, c, lv)
    if (comp.length < 3) break
    for (let i = 0; i < comp.length; i++) {
      const cell = comp[i]
      if (cell.row !== r || cell.col !== c) grid[cell.row][cell.col] = EMPTY
    }
    const to = lv + 1
    grid[r][c] = to
    const step = { row: r, col: c, from: lv, to: to, cells: comp }
    steps.push(step)
    if (onStep) onStep(step)
    // 结果留在同一落点，继续检查新等级
  }
  return steps
}

// 投放并结算。返回 { ok, reason?, steps }。
function place(grid, row, col, level, maxLevel, onStep) {
  if (!inBounds(row, col, grid)) return { ok: false, reason: 'oob' }
  if (grid[row][col] !== EMPTY) return { ok: false, reason: 'occupied' }
  if (level < 1 || level > (maxLevel || MAX_LEVEL)) return { ok: false, reason: 'level' }
  grid[row][col] = level
  const steps = resolve(grid, row, col, maxLevel, onStep)
  return { ok: true, steps: steps }
}

// 纯计算：模拟在某空格投放后的结果，不修改传入的 grid。供 hint 打分与打乱评分。
// 返回 { mergeCnt, endLevel } 或 null（非空格 / 非法等级）。
function simulatePlace(grid, row, col, level, maxLevel) {
  if (!inBounds(row, col, grid) || grid[row][col] !== EMPTY) return null
  const cap = maxLevel || MAX_LEVEL
  if (level < 1 || level > cap) return null
  const tmp = cloneGrid(grid)
  tmp[row][col] = level
  const steps = resolve(tmp, row, col, cap, null)
  return { mergeCnt: steps.length, endLevel: tmp[row][col] }
}

// 提示：遍历所有空格模拟投放并打分。优先级 endLevel 高 > mergeCnt 大 > 靠近棋盘中心。
// 返回 { row, col, mergeCnt, endLevel } 或 null（无空格 / 无任何落点）。
function findHint(grid, selectedLevel, maxLevel) {
  const cap = maxLevel || MAX_LEVEL
  const n = grid.length
  let best = null
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (grid[r][c] !== EMPTY) continue
      const sim = simulatePlace(grid, r, c, selectedLevel, cap)
      if (!sim) continue
      const dist = Math.abs(r - (n - 1) / 2) + Math.abs(c - (n - 1) / 2)
      if (!best ||
          sim.endLevel > best.endLevel ||
          (sim.endLevel === best.endLevel && sim.mergeCnt > best.mergeCnt) ||
          (sim.endLevel === best.endLevel && sim.mergeCnt === best.mergeCnt && dist < best.dist)) {
        best = { row: r, col: c, mergeCnt: sim.mergeCnt, endLevel: sim.endLevel, dist: dist }
      }
    }
  }
  return best
}

// 是否存在「用 level 投放到空格能立即合成」的落点。用于满盘判定与打乱评分。
function countImmediateMoves(grid, level, maxLevel) {
  const cap = maxLevel || MAX_LEVEL
  const side = grid.length
  let cnt = 0
  for (let r = 0; r < side; r++) {
    for (let c = 0; c < side; c++) {
      if (grid[r][c] !== EMPTY) continue
      const sim = simulatePlace(grid, r, c, level, cap)
      if (sim && sim.mergeCnt > 0) cnt++
    }
  }
  return cnt
}

function hasMergeMove(grid, level, maxLevel) {
  return countImmediateMoves(grid, level, maxLevel) > 0
}

// 打乱：整盘（含空格）全盘洗牌，棋子可落到原本空着的位置；多重集守恒（不增删、不改级）。
// 最多尝试 attempts 次，取「用 selectedLevel 投放时可立即合成的落点数」最多的布局，尽量不留死局。
// 返回新 grid；棋子<=1 时返回 null（无意义，不扣次数）。
function shuffleGrid(grid, selectedLevel, maxLevel, attempts) {
  // 全盘一起洗（含空格），棋子不再局限原有位置；边长随当前关卡（3×3 / 7×7）
  const n = grid.length
  const cells = []
  let occupied = 0
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const v = grid[r][c]
      cells.push(v)
      if (v !== EMPTY) occupied++
    }
  }
  if (occupied <= 1) return null

  const tries = attempts || 40
  const cap = maxLevel || MAX_LEVEL
  // 输入布局签名。打乱结果必须与之不同，否则连续打乱看起来「排列没变」（主理人 2026-12-14 反馈）。
  const inputSig = cells.join(',')
  let bestScore = -Infinity
  let pool = [] // 同最高分候选池：随机取一个，避免每次都收敛到同一个最高分布局
  for (let t = 0; t < tries; t++) {
    // Fisher-Yates 洗整盘（空格也参与，棋子可落到任意格）
    const arr = cells.slice()
    for (let i = arr.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0
      const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp
    }
    const sig = arr.join(',')
    if (sig === inputSig) continue // 硬排除：与打乱前完全相同的排列，直接丢弃
    const g = createGrid(n)
    for (let i = 0; i < arr.length; i++) {
      g[(i / n) | 0][i % n] = arr[i]
    }
    // 打分：尽量保留多个可合成落点（不留死局）；同分的都进池，最后随机选
    const score = countImmediateMoves(g, selectedLevel, cap)
    if (score > bestScore) { bestScore = score; pool = [g] }
    else if (score === bestScore) pool.push(g)
  }
  if (!pool.length) return null // 无有效重排的情况
  return pool[(Math.random() * pool.length) | 0]
}

// 全盘消解：反复扫描整盘，对每个「四方向连通同级>=3」的块从其落点做 resolve，
// 直到全盘再无可合成块。用于打乱后自动合并（打乱是全盘重排，不存在单一投放落点）。
// 每完成一级合成回调 onStep(step)，供上层收集动画帧。返回本轮全部 steps（按发生顺序）。
function resolveAll(grid, maxLevel, onStep) {
  const cap = maxLevel || MAX_LEVEL
  const n = grid.length
  const all = []
  let guard = 0
  // 每轮至少消掉一个三连；上限 = 格子数 * 等级数，防病态死循环
  const maxRounds = n * n * cap
  while (guard++ < maxRounds) {
    let start = null
    // 找一个可合成的落点（该格非空、未满级、连通块>=3）
    for (let r = 0; r < n && !start; r++) {
      for (let c = 0; c < n && !start; c++) {
        const lv = grid[r][c]
        if (lv === EMPTY || lv >= cap) continue
        if (floodFill(grid, r, c, lv).length >= 3) start = { row: r, col: c }
      }
    }
    if (!start) break
    const steps = resolve(grid, start.row, start.col, cap, onStep)
    if (!steps.length) break // 理论上不会发生，保险退出
    for (let i = 0; i < steps.length; i++) all.push(steps[i])
  }
  return all
}

// 满盘且无任何等级能立即合成时的兜底判定：给定一组可投放等级，检查是否存在合成机会。
function hasAnyMergeMove(grid, levels, maxLevel) {
  for (let i = 0; i < levels.length; i++) {
    if (hasMergeMove(grid, levels[i], maxLevel)) return true
  }
  return false
}

module.exports = {
  SIDE, EMPTY, LEVELS, MAX_LEVEL,
  createGrid, cloneGrid, inBounds, countEmpty,
  floodFill, resolve, resolveAll, place, simulatePlace,
  findHint, countImmediateMoves, hasMergeMove,
  shuffleGrid, hasAnyMergeMove
}
