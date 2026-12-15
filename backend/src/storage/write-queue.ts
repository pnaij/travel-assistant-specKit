/**
 * 单进程串行写队列：把仓库的「读 → 改 → 写」整体串成一条链，
 * 避免并发调用基于同一份快照互相覆盖。
 *
 * 约束：只是进程内串行化，不是跨进程/跨副本事务（见 plan.md Global Constraints）；
 * operation 抛出的错误原样传给调用者，同时队列继续接受后续任务。
 */
export class WriteQueue {
  private tail: Promise<void> = Promise.resolve();

  run<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.tail.then(operation);
    this.tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
}
