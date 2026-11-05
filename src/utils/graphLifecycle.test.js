import assert from 'node:assert/strict'
import test from 'node:test'
import { destroyGraphInstance, renderGraphInstance } from './graphLifecycle.js'

function fakeGraph(renderImpl) {
  const instance = {
    destroyed: false,
    destroyCalls: 0,
    render: renderImpl,
    destroy() {
      instance.destroyCalls += 1
      instance.destroyed = true
    }
  }
  return instance
}

test('returns normally when render resolves', async () => {
  const instance = fakeGraph(() => Promise.resolve('drawn'))
  assert.equal(await renderGraphInstance(instance), 'drawn')
})

test('propagates a real render failure', async () => {
  const instance = fakeGraph(() => Promise.reject(new Error('绘制失败')))
  await assert.rejects(renderGraphInstance(instance), /绘制失败/)
})

test('settles instead of hanging when the graph is destroyed mid-render', async () => {
  // G6 被打断的 render 可能永远不结束；靠销毁信号结束等待
  const instance = fakeGraph(() => new Promise(() => {}))
  const rendering = renderGraphInstance(instance)
  setTimeout(() => destroyGraphInstance(instance), 0)
  let timer
  const hung = new Promise((resolve) => {
    timer = setTimeout(() => resolve('hung'), 1000)
  })
  const outcome = await Promise.race([rendering.then(() => 'settled'), hung])
  clearTimeout(timer)
  assert.equal(outcome, 'settled')
  assert.equal(instance.destroyCalls, 1)
})

test('destroying twice is a no-op instead of a G6 TypeError', () => {
  const instance = fakeGraph(() => Promise.resolve())
  destroyGraphInstance(instance)
  assert.doesNotThrow(() => destroyGraphInstance(instance))
  assert.equal(instance.destroyCalls, 1)
})
