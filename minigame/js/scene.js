'use strict'
// 场景管理器

const scenes = {}
let current = null
let currentName = ''
let env = null // 全局上下文 G（由入口注入）

function setEnv(g) {
  env = g
}

function register(name, scene) {
  scenes[name] = scene
}

function switchTo(name, params) {
  if (!scenes[name]) {
    console.error('场景不存在:', name)
    return
  }
  if (current && current.leave) {
    try { current.leave() } catch (e) { console.error(e) }
  }
  currentName = name
  current = scenes[name]
  if (current.enter) {
    try { current.enter(params || {}) } catch (e) { console.error(e) }
  }
}

function update(dt) {
  if (current && current.update) current.update(dt)
}

function render(ctx) {
  if (current && current.render) current.render(ctx)
}

function down(x, y) {
  if (current && current.down) current.down(x, y)
}

function move(x, y) {
  if (current && current.move) current.move(x, y)
}

function up(x, y) {
  if (current && current.up) current.up(x, y)
}

module.exports = {
  register,
  switch: switchTo,
  update, render,
  down, move, up,
  setEnv,
  get current() { return currentName },
  get G() { return env }
}
