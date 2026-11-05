// G6 5.x 的 Graph.render() 在渲染途中被 destroy() 打断时，返回的 Promise
// 可能既不 resolve 也不 reject（内部等待的绘制/动画回调不会再触发）。
// 这会让 await render() 的调用方永远挂起：正在进行的 toggleVoltage 一直不返回，
// loadGraph 的 loading 也会停在「正在读取」。
// 这里给每个实例挂一个「已销毁」信号：销毁方先 resolve 信号再 destroy，
// 等待方与 render() 赛跑，被销毁时立即结束等待，交给调用方按旧代次处理。
const disposeSignals = new WeakMap()

export function destroyGraphInstance(instance) {
  if (!instance || instance.destroyed) {
    return
  }
  const release = disposeSignals.get(instance)
  disposeSignals.delete(instance)
  release?.()
  instance.destroy()
}

export function renderGraphInstance(instance) {
  let release
  const disposed = new Promise((resolve) => {
    release = resolve
  })
  disposeSignals.set(instance, release)
  // race 已给 render() 的 Promise 挂上处理函数：
  // 先被销毁、之后 render() 才 reject 时，也不会变成未处理的 Promise 拒绝
  return Promise.race([instance.render(), disposed]).finally(() => {
    disposeSignals.delete(instance)
  })
}
