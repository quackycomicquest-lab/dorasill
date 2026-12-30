import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Evaluation } from '../engine/evaluator/types'
import type { EvaluateRequest } from '../workers/evaluator.worker'
import { createEvaluatorQueue } from './evaluatorClient'

const ok = (score: number) => ({ score }) as Evaluation
const REQ = {} as Omit<EvaluateRequest, 'id'>
const STALL = 1000

/** 頼まれたときの動きを決められる、にせの Worker */
class FakeWorker {
  onmessage: ((e: { data: unknown }) => void) | null = null
  onerror: (() => void) | null = null
  onmessageerror: (() => void) | null = null
  terminated = false
  sent: EvaluateRequest[] = []
  behave: (w: FakeWorker, req: EvaluateRequest) => void
  constructor(behave: (w: FakeWorker, req: EvaluateRequest) => void) {
    this.behave = behave
  }
  postMessage(req: EvaluateRequest) {
    this.sent.push(req)
    this.behave(this, req)
  }
  terminate() {
    this.terminated = true
  }
  reply(req: EvaluateRequest, body: object) {
    queueMicrotask(() => this.onmessage?.({ data: { id: req.id, ...body } }))
  }
}
type Behave = FakeWorker['behave']
const answers: Behave = (w, req) => w.reply(req, { evaluation: ok(90) })
const breaks: Behave = (w) => queueMicrotask(() => w.onerror?.())
const silent: Behave = () => {}

/** n 個目に作られる Worker の動きを並べて渡す（最後の動きを使い回す） */
function setup(...behaviors: Behave[]) {
  const made: FakeWorker[] = []
  const here = vi.fn(() => ok(10))
  const request = createEvaluatorQueue(
    () => {
      const w = new FakeWorker(behaviors[Math.min(made.length, behaviors.length - 1)])
      made.push(w)
      return w as unknown as Worker
    },
    here,
    STALL,
  )
  return { made, here, request }
}

describe('評価の受付', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('うまく動いていれば、1つの Worker を使い続ける', async () => {
    const { made, here, request } = setup(answers)
    expect((await request(REQ)).score).toBe(90)
    expect((await request(REQ)).score).toBe(90)
    await vi.advanceTimersByTimeAsync(STALL * 5)
    expect(made).toHaveLength(1)
    expect(made[0].terminated).toBe(false)
    expect(here).not.toHaveBeenCalled()
  })

  it('落ちたら作り直して、待っていた評価を全部頼み直す', async () => {
    let n = 0
    const second: Behave = (w, req) => {
      if (++n === 2) breaks(w, req)
    }
    const { made, here, request } = setup(second, answers)
    const all = await Promise.all([request(REQ), request(REQ)])
    expect(all.map((e) => e.score)).toEqual([90, 90])
    expect(made).toHaveLength(2)
    expect(made[0].terminated).toBe(true)
    expect(here).not.toHaveBeenCalled()
  })

  it('何度作っても読み込めなければ、このスレッドで計算する', async () => {
    const { made, here, request } = setup(breaks)
    expect((await request(REQ)).score).toBe(10)
    expect(made).toHaveLength(2)
    expect(here).toHaveBeenCalledTimes(1)
  })

  it('返事がなければ作り直して頼み直す', async () => {
    const { made, request } = setup(silent, answers)
    const p = request(REQ)
    await vi.advanceTimersByTimeAsync(STALL)
    expect((await p).score).toBe(90)
    expect(made[0].terminated).toBe(true)
  })

  it('頼み直しても返事がなければエラーにし、次の評価はまた動く', async () => {
    const { here, request } = setup(silent, silent, answers)
    const failed = expect(request(REQ)).rejects.toThrow('計算が終わりませんでした')
    await vi.advanceTimersByTimeAsync(STALL * 2)
    await failed
    expect(here).not.toHaveBeenCalled()
    expect((await request(REQ)).score).toBe(90)
  })

  it('返事が来ている間は、合計が長くなっても打ち切らない', async () => {
    const slow: Behave = (w, req) => {
      setTimeout(() => w.onmessage?.({ data: { id: req.id, evaluation: ok(80) } }), w.sent.length * STALL * 0.8)
    }
    const { made, request } = setup(slow)
    const all = Promise.all([request(REQ), request(REQ), request(REQ)])
    await vi.advanceTimersByTimeAsync(STALL * 3)
    expect((await all).map((e) => e.score)).toEqual([80, 80, 80])
    expect(made).toHaveLength(1)
  })

  it('計算そのもののエラーは、頼み直さずに知らせる', async () => {
    const { made, request } = setup((w, req) => w.reply(req, { error: '手牌の枚数が不正です' }))
    await expect(request(REQ)).rejects.toThrow('手牌の枚数が不正です')
    expect(made).toHaveLength(1)
  })

  it('Worker が使えない環境では、このスレッドで計算する', async () => {
    const request = createEvaluatorQueue(() => null, () => ok(10))
    expect((await request(REQ)).score).toBe(10)
  })
})
