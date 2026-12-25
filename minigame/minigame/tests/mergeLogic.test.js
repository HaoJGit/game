'use strict'
// 纯逻辑自检脚本（验证驱动）。运行：node js/__test_mergeLogic.js
const L = require('../js/mergeLogic.js')
let pass = 0, fail = 0
function ok(name, cond) { if (cond) { pass++; console.log('  PASS ' + name) } else { fail++; console.log('  FAIL ' + name) } }
function eq(name, a, b) { ok(name + ' (' + JSON.stringify(a) + ' == ' + JSON.stringify(b) + ')', JSON.stringify(a) === JSON.stringify(b)) }

// 1) flood fill 只走四方向：斜角不算连通
{
  const g = L.createGrid()
  g[0][0] = 1; g[1][1] = 1; g[0][2] = 1 // (0,0)与(1,1)斜角；(0,0)与(0,2)隔空格
  eq('四方向：斜角不连通', L.floodFill(g, 0, 0, 1).length, 1)
  const g2 = L.createGrid()
  g2[0][0] = 1; g2[0][1] = 1; g2[0][2] = 1 // 纯净横向三连
  eq('四方向：横向连通', L.floodFill(g2, 0, 0, 1).length, 3)
}

// 2) 三合一：结果留在最后落点，其余清空
{
  const g = L.createGrid()
  g[2][2] = 1; g[2][3] = 1
  const res = L.place(g, 2, 4, 1) // 落在 (2,4)
  ok('三合一发生合成', res.steps.length === 1)
  eq('合成结果留落点 (2,4)=L2', g[2][4], 2)
  eq('连通块其余清空 (2,2)', g[2][2], 0)
  eq('连通块其余清空 (2,3)', g[2][3], 0)
}

// 3) 递归连锁：L1 三合一成 L2 后，落点周围已有两个 L2 -> 连锁成 L3
{
  const g = L.createGrid()
  // 落点 (2,2)。左右各放一个 L1 与其连通，凑成三连；再在 (1,2)(3,2) 放 L2 作为连锁燃料
  g[2][1] = 1; g[2][3] = 1; g[2][2] = 0
  g[1][2] = 2; g[3][2] = 2
  const res = L.place(g, 2, 2, 1)
  ok('连锁：至少两级', res.steps.length >= 2)
  eq('连锁结果留落点 (2,2)=L3', g[2][2], 3)
  eq('连锁燃料 L2(1,2) 被清', g[1][2], 0)
  eq('连锁燃料 L2(3,2) 被清', g[3][2], 0)
}

// 4) 落点固定：合成不移动到棋盘中心
{
  const g = L.createGrid()
  g[5][0] = 1; g[5][1] = 1
  L.place(g, 5, 2, 1)
  eq('落点固定：结果在 (5,2)', g[5][2], 2)
  eq('落点固定：中心未被占用', g[2][2], 0)
}

// 5) MAX_LEVEL 保护：满级不再合成，不死循环
{
  const g = L.createGrid()
  g[0][0] = L.MAX_LEVEL; g[0][1] = L.MAX_LEVEL; g[0][2] = L.MAX_LEVEL
  const res = L.place(g, 0, 3, L.MAX_LEVEL)
  ok('满级：无合成步骤', res.steps.length === 0)
  eq('满级：等级不被突破', g[0][0], L.MAX_LEVEL)
}

// 6) 已占用格不可投放
{
  const g = L.createGrid(); g[1][1] = 3
  const res = L.place(g, 1, 1, 1)
  ok('已占用格拒绝投放', res.ok === false && res.reason === 'occupied')
}

// 7) 打乱守恒：多重集不变，物品数不变
{
  const g = L.createGrid()
  g[0][0] = 1; g[0][1] = 2; g[1][1] = 2; g[3][4] = 4; g[5][5] = 1
  const before = []
  for (let r = 0; r < L.SIDE; r++) for (let c = 0; c < L.SIDE; c++) if (g[r][c]) before.push(g[r][c])
  const s = L.shuffleGrid(g, 1, L.MAX_LEVEL, 40)
  const after = []
  for (let r = 0; r < L.SIDE; r++) for (let c = 0; c < L.SIDE; c++) if (s[r][c]) after.push(s[r][c])
  before.sort(); after.sort()
  eq('打乱：等级与数量守恒', after, before)
  ok('打乱：物品数不变', after.length === before.length)
  ok('打乱：<=1 件返回 null', L.shuffleGrid(L.createGrid(), 1, L.MAX_LEVEL, 40) === null)
}

// 7a2) 全盘洗牌：棋子可落到原本空着的格子（主理人反馈「空白格也可以去」）
{
  const g = L.createGrid()
  // 左上 2×2 放 4 颗，其余全空
  g[0][0] = 1; g[0][1] = 2; g[1][0] = 3; g[1][1] = 4
  let landedOutside = false, checked = 0
  for (let i = 0; i < 200; i++) {
    const s = L.shuffleGrid(g, 1, L.MAX_LEVEL, 40)
    if (!s) continue
    // 原本空着的格子（左下区域）现在有棋子 → 说明空格参与了洗牌
    if (s[3][3] || s[5][5] || s[6][6] || s[0][6] || s[6][0]) landedOutside = true
    // 守恒：非空数仍为 4
    let cnt = 0
    for (let r = 0; r < L.SIDE; r++) for (let c = 0; c < L.SIDE; c++) if (s[r][c]) cnt++
    if (cnt !== 4) throw new Error('全盘洗牌后棋子数应守恒为4，实际' + cnt)
    checked++
  }
  ok('全盘洗牌：棋子能落到原本空着的格子', landedOutside && checked > 0)
}

// 7a) 连续打乱：每次结果都必须与打乱前不同（主理人反馈「两次打乱排列一样」）
{
  const g = L.createGrid()
  const vals = [1,1,2,2,3,3,4,5,6,7,1,2,3,4,5]
  let k = 0
  for (let r = 1; r < L.SIDE; r++) for (let c = 1; c < L.SIDE; c++) if (k < vals.length) g[r][c] = vals[k++]
  function sig(grid) {
    const a = []
    for (let r = 0; r < L.SIDE; r++) for (let c = 0; c < L.SIDE; c++) a.push(grid[r][c])
    return a.join(',')
  }
  let cur = g, checked = 0
  for (let i = 0; i < 40; i++) {
    const next = L.shuffleGrid(cur, 1, L.MAX_LEVEL, 40)
    if (!next) break
    if (sig(next) === sig(cur)) throw new Error('连续打乱不应与打乱前排列相同（第' + (i + 1) + '次）')
    cur = next; checked++
  }
  ok('连续打乱每次都与打乱前不同（' + checked + ' 次）', checked === 40)
}

// 7b) 全盘消解：打乱后任意位置的三连都自动合并（resolveAll）
{
  const g = L.createGrid()
  // 两处不相交的 L1 三连：横向 (0,0)(0,1)(0,2) 与纵向 (3,5)(4,5)(5,5)
  g[0][0] = 1; g[0][1] = 1; g[0][2] = 1
  g[3][5] = 1; g[4][5] = 1; g[5][5] = 1
  const steps = L.resolveAll(g, L.MAX_LEVEL)
  ok('全盘消解：两处三连都处理', steps.length === 2)
  ok('全盘消解：原三连格已清空', g[0][1] === 0 && g[4][5] === 0)
  ok('全盘消解：落点升为 L2', g[0][0] === 2 && g[3][5] === 2)
  ok('全盘消解：无残留可合成三连', L.resolveAll(g, L.MAX_LEVEL).length === 0)
  // 连锁：三粒 L1 横排 + 两粒 L2 夹住合成落点的上下方。
  // 落点固定在扫描起点 (1,1)，L1→L2 后与 (0,1)(2,1) 构成纵向 L2 三连→L3。
  const g2 = L.createGrid()
  g2[1][1] = 1; g2[1][2] = 1; g2[1][3] = 1; g2[0][1] = 2; g2[2][1] = 2
  const steps2 = L.resolveAll(g2, L.MAX_LEVEL)
  ok('全盘消解：连锁可跨级', steps2.length >= 2 && g2[1][1] === 3)
}

// 8) 提示：优先给能立即合成的落点，且不修改棋盘
{
  const g = L.createGrid()
  g[2][2] = 1; g[2][3] = 1
  const snap = JSON.stringify(g)
  const hint = L.findHint(g, 1, L.MAX_LEVEL)
  ok('提示：给出落点', !!hint)
  eq('提示：该落点可合成', hint.mergeCnt > 0, true)
  eq('提示：不修改棋盘', JSON.stringify(g), snap)
}

// 9) countEmpty / hasAnyMergeMove
{
  const g = L.createGrid()
  eq('countEmpty 初始 ' + (L.SIDE * L.SIDE), L.countEmpty(g), L.SIDE * L.SIDE)
  g[0][0] = 2; g[0][1] = 2
  ok('存在合成机会', L.hasAnyMergeMove(g, [1, 2], L.MAX_LEVEL))
}

// 10) 可变边长：第一关 3×3 + 上限 L3
{
  const g3 = L.createGrid(3)
  eq('3×3 边长', g3.length, 3)
  eq('3×3 初始空格数', L.countEmpty(g3), 9)
  g3[1][0] = 1; g3[1][1] = 1
  const r = L.place(g3, 1, 2, 1, 3)
  ok('3×3 三合一发生', r.steps.length === 1)
  eq('3×3 落点升 L2', g3[1][2], 2)
  eq('3×3 其余清空', g3[1][0], 0)
  const g3b = L.createGrid(3)
  g3b[0][0] = 3; g3b[0][1] = 3
  const rb = L.place(g3b, 0, 2, 3, 3)
  eq('3×3 maxLevel=3 无合成步骤', rb.steps.length, 0)
  eq('3×3 maxLevel=3 不突破', g3b[0][2], 3)
  eq('3×3 越界判定', L.inBounds(3, 0, g3b), false)
  const g3c = L.createGrid(3)
  g3c[0][0] = 1; g3c[0][1] = 1; g3c[1][0] = 1
  ok('3×3 全盘消解有步骤', L.resolveAll(g3c, 3).length >= 1)
  const g3d = L.createGrid(3)
  g3d[0][0] = 1; g3d[1][1] = 2; g3d[2][2] = 1
  const sh = L.shuffleGrid(g3d, 1, 3, 20)
  ok('3×3 洗牌返回 3×3 网格', !!sh && sh.length === 3 && sh[0].length === 3)
  eq('3×3 洗牌多重集守恒', [].concat.apply([], sh).sort().join(','),
    [].concat.apply([], g3d).sort().join(','))
}

// 11) 斜线三连：额外新增规则，原四方向连通规则完全不变
{
  // ↘ 方向连续 3 个
  const g = L.createGrid()
  g[1][1] = 1; g[2][2] = 1
  const r = L.place(g, 3, 3, 1)
  ok('斜线 ↘：三连能合成', r.steps.length === 1 && r.steps[0].cells.length === 3)
  eq('斜线 ↘：结果留落点 (3,3)=L2', g[3][3], 2)
  eq('斜线 ↘：其余清空 (1,1)', g[1][1], 0)
  eq('斜线 ↘：其余清空 (2,2)', g[2][2], 0)

  // ↙ 方向连续 3 个
  const g2 = L.createGrid()
  g2[1][5] = 2; g2[2][4] = 2
  const r2 = L.place(g2, 3, 3, 2)
  ok('斜线 ↙：三连能合成', r2.steps.length === 1 && r2.steps[0].cells.length === 3)
  eq('斜线 ↙：结果留落点 (3,3)=L3', g2[3][3], 3)

  // 斜线 4 连及以上也合成
  const g3 = L.createGrid()
  g3[0][0] = 1; g3[1][1] = 1; g3[2][2] = 1
  const r3 = L.place(g3, 3, 3, 1)
  ok('斜线：4 连及以上能合成', r3.steps.length === 1 && r3.steps[0].cells.length === 4)
  eq('斜线：4 连一次清空 4 格', g3[0][0] + g3[1][1] + g3[2][2], 0)

  // 斜线不足 3 个不合成；孤立斜角也不算
  const g4 = L.createGrid()
  g4[1][1] = 1
  const r4 = L.place(g4, 2, 2, 1)
  ok('斜线：只有 2 个不合成', r4.steps.length === 0)
  eq('斜线：不足 3 不消耗棋子', g4[1][1], 1)
  eq('diagLines：孤立斜角不返回', L.diagLines(g4, 1, 1, 1).length, 0)

  // 不借斜角把正交块粘成大片：落点正交邻居（不与斜线格正交相连）保留
  const g5 = L.createGrid()
  g5[0][0] = 1; g5[1][1] = 1; g5[3][2] = 1 // (3,2) 是落点 (2,2) 的正交邻居，与斜线格不正交相连
  L.place(g5, 2, 2, 1)
  eq('斜线：不把正交邻居粘进来', g5[3][2], 1)
  eq('斜线：仅清斜线 3 格中的另外 2 格', g5[0][0] + g5[1][1], 0)

  // 原四方向规则优先：四方向与斜线同时可合成时，只按原四方向组合成，不额外吞斜线格
  const g6 = L.createGrid()
  g6[3][1] = 1; g6[3][2] = 1; g6[4][4] = 1; g6[5][5] = 1
  const r6 = L.place(g6, 3, 3, 1)
  ok('四方向优先：原规则照常合成', r6.steps.length === 1 && r6.steps[0].cells.length === 3)
  eq('四方向优先：合成组只含原横排 3 格', g6[3][1] + g6[3][2], 0)
  eq('四方向优先：不额外吞斜线格', g6[4][4] + g6[5][5], 2)

  // 提示 / 满盘判定 / 打乱全盘消解均同步识别斜线
  const g7 = L.createGrid()
  g7[1][1] = 1; g7[2][2] = 1
  ok('提示：识别斜线落点', L.hasMergeMove(g7, 1, L.MAX_LEVEL))
  const h7 = L.findHint(g7, 1, L.MAX_LEVEL)
  ok('提示：斜线落点合并数为 1', !!h7 && h7.mergeCnt === 1)
  const g8 = L.createGrid()
  g8[0][0] = 1; g8[1][1] = 1; g8[2][2] = 1
  ok('全盘消解：消解斜线三连', L.resolveAll(g8, L.MAX_LEVEL).length === 1 && g8[0][0] === 2)
}

console.log('\n结果: PASS=' + pass + ' FAIL=' + fail)
process.exit(fail ? 1 : 0)
