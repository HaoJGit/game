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
  for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) if (g[r][c]) before.push(g[r][c])
  const s = L.shuffleGrid(g, 1, L.MAX_LEVEL, 40)
  const after = []
  for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) if (s[r][c]) after.push(s[r][c])
  before.sort(); after.sort()
  eq('打乱：等级与数量守恒', after, before)
  ok('打乱：物品数不变', after.length === before.length)
  ok('打乱：<=1 件返回 null', L.shuffleGrid(L.createGrid(), 1, L.MAX_LEVEL, 40) === null)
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
  eq('countEmpty 初始 36', L.countEmpty(g), 36)
  g[0][0] = 2; g[0][1] = 2
  ok('存在合成机会', L.hasAnyMergeMove(g, [1, 2], L.MAX_LEVEL))
}

console.log('\n结果: PASS=' + pass + ' FAIL=' + fail)
process.exit(fail ? 1 : 0)
