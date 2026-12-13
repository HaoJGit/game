'use strict'
// 纯合成逻辑：无 wx / 渲染依赖，可在 Node 下直接单测。
// 规则来源：GDD v2 第3章（四方向 flood fill / 三合一 / 固定落点 / 递归连锁 / MAX_LEVEL 保护）
// 与 UX 规格 §3（提示打分 / 打乱守恒重排 / 不留死局）

const SIDE = 6
const EMPTY = 0

// 等级表：索引 0 占位，1..7 为真实等级。后续扩展 L8-L10 只需在此追加，并把 maxLevel 参数传入。
// color 为缺图时的兜底配色；img 为美术贴纸相对路径。
const LEVELS = [
  { lv: 0, name: '', img: '', color: '#2a2233' },
  { lv: 1, name: '淀粉粒', img: 'img/levels/L1.png', color: '#f3e2c0' },
  { lv: 2, name: '面糊', img: 'img/levels/L2.png', color: '#e9c98b' },
  { lv: 3, name: '生肠', img: 'img/levels/L3.png', color: '#e3a978' },
  { lv: 4, name: '烤肠', img: 'img/levels/L4.png', color: '#d98850' },
  { lv: 5, name: '脆皮肠', img: 'img/levels/L5.png', color: '#cf6a3a' },
  { lv: 6, name: '爆辣肠', img: 'img/levels/L6.png', color: '#d33b26' },
  { lv: 7, name: '传说肠', img: 'img/levels/L7.png', color: '#ffd24a' }
]
const MAX_LEVEL = LEVELS.length - 1

function createGrid() {
  const g = new Array(SIDE)
  for (let r = 0; r < SIDE; r++) {
    g[r] = new Array(SIDE)
    for (let c = 0; c < SIDE; c++) g[r][c] = EMPTY
  }
  return g
}

function cloneGrid(grid) {
  const g = new Array(SIDE)
  for (let r = 0; r < SIDE; r++) g[r] = grid[r].slice()
  return g
}

function inBounds(r, c) {
  return r >= 0 && r < SIDE && c >= 0 && c < SIDE
}

function countEmpty(grid) {
  let n = 0
  for (let r = 0; r < SIDE; r++) {
    for (let c = 0; c < SIDE; c++) if (grid[r][c] === EMPTY) n++
  }
  return n
}

// 四方向 flood fill：只收集与起点同等级、上下左右连通的格子（斜角不算）。
// 用显式栈迭代，避免递归深度风险。
function floodFill(grid, row, col, level) {
  if (!inBounds(row, col) || grid[row][col] !== level) return []
  const seen = new Uint8Array(SIDE * SIDE)
  const comp = []
  const stack = [row * SIDE + col]
  seen[row * SIDE + col] = 1
  while (stack.length) {
    const idx = stack.pop()
    const r = (idx / SIDE) | 0
    const c = idx % SIDE
    comp.push({ row: r, col: c })
    // 上 / 下 / 左 / 右
    const nb = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]
    for (let k = 0; k < 4; k++) {
      const nr = nb[k][0], nc = nb[k][1]
      if (!inBounds(nr, nc)) continue
      const ni = nr * SIDE + nc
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
  if (!inBounds(row, col)) return { ok: false, reason: 'oob' }
  if (grid[row][col] !== EMPTY) return { ok: false, reason: 'occupied' }
  if (level < 1 || level > (maxLevel || MAX_LEVEL)) return { ok: false, reason: 'level' }
  grid[row][col] = level
  const steps = resolve(grid, row, col, maxLevel, onStep)
  return { ok: true, steps: steps }
}

// 纯计算：模拟在某空格投放后的结果，不修改传入的 grid。供 hint 打分与打乱评分。
// 返回 { mergeCnt, endLevel } 或 null（非空格 / 非法等级）。
function simulatePlace(grid, row, col, level, maxLevel) {
  if (!inBounds(row, col) || grid[row][col] !== EMPTY) return null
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
  let best = null
  for (let r = 0; r < SIDE; r++) {
    for (let c = 0; c < SIDE; c++) {
      if (grid[r][c] !== EMPTY) continue
      const sim = simulatePlace(grid, r, c, selectedLevel, cap)
      if (!sim) continue
      const dist = Math.abs(r - (SIDE - 1) / 2) + Math.abs(c - (SIDE - 1) / 2)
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
  let n = 0
  for (let r = 0; r < SIDE; r++) {
    for (let c = 0; c < SIDE; c++) {
      if (grid[r][c] !== EMPTY) continue
      const sim = simulatePlace(grid, r, c, level, cap)
      if (sim && sim.mergeCnt > 0) n++
    }
  }
  return n
}

function hasMergeMove(grid, level, maxLevel) {
  return countImmediateMoves(grid, level, maxLevel) > 0
}

// 打乱：把棋盘现有物品视为多重集，守恒重排（不增删、不改级）。
// 最多尝试 attempts 次，取「用 selectedLevel 投放时可立即合成的落点数」最多的布局，尽量不留死局。
// 返回新 grid；物品<=1 时返回 null（无意义，不扣次数）。
function shuffleGrid(grid, selectedLevel, maxLevel, attempts) {
  const levels = []
  const positions = []
  for (let r = 0; r < SIDE; r++) {
    for (let c = 0; c < SIDE; c++) {
      if (grid[r][c] !== EMPTY) {
        levels.push(grid[r][c])
        positions.push(r * SIDE + c)
      }
    }
  }
  if (levels.length <= 1) return null

  const tries = attempts || 40
  const cap = maxLevel || MAX_LEVEL
  let best = null
  let bestScore = -1
  const originalKey = levels.join(',')
  for (let t = 0; t < tries; t++) {
    // Fisher-Yates 洗多重集
    const arr = levels.slice()
    for (let i = arr.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0
      const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp
    }
    const key = arr.join(',')
    const g = createGrid()
    for (let i = 0; i < positions.length; i++) {
      g[(positions[i] / SIDE) | 0][positions[i] % SIDE] = arr[i]
    }
    // 尽量不与洗前完全相同
    let score = countImmediateMoves(g, selectedLevel, cap)
    if (key === originalKey) score -= 1000
    if (score > bestScore) { bestScore = score; best = g }
    if (bestScore >= 2) break // 已有多个可合成落点，够好，提前收工
  }
  return best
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
  floodFill, resolve, place, simulatePlace,
  findHint, countImmediateMoves, hasMergeMove,
  shuffleGrid, hasAnyMergeMove
}
