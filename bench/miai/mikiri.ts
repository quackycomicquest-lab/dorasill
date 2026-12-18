/**
 * Miai（推論エンジン Mikiri の CLI）を子プロセスで動かし、MJAI のイベントを1行ずつ渡して判断を受け取る
 *
 * Mikiri は MIT、重みは Miai Model License 1.0（Miai Mahjong by nanomena, https://riichi.miai.moe/）。
 * 置き場所とビルドは docs/miai-compare.md。どちらも local-data/miai/ に置き、リポジトリには入れない。
 */

import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import type { MjaiEvent } from './mjai'

/** Miai が挙げた候補1つ */
export interface MiaiOption {
  prob: number
  logit: number
  label: string
  mjai: MjaiEvent | null
}

/** イベント1つを渡したときの返事（--analyze --outcome の出力） */
export interface MiaiStep {
  /** この席の判断の場面だった */
  acted: boolean
  top_k: MiaiOption[]
  /** 報酬の単位で、logit 1 あたりの価値（outcome デコーダの出力） */
  temperature?: number
}

export interface MiaiPaths {
  cli: string
  model: string
  /** 順位ボーナスの設定（bot ごとの重み）。CLI の隣に置く */
  catalog: string
}

export function miaiPaths(dir = process.env.MIAI_DIR ?? 'local-data/miai'): MiaiPaths {
  return {
    cli: join(dir, 'build/mikiri-cli'),
    model: join(dir, 'models/riichi-4p-2612.safetensors'),
    catalog: join(dir, 'build/mikiri.json'),
  }
}

export function missingMiai(p: MiaiPaths): string[] {
  return [p.cli, p.model, p.catalog].filter((f) => !existsSync(f))
}

/**
 * Miai の目標（bot の重み）と、報酬1単位の大きさ。
 * Mikiri の src/mikiri/riichi/session_c_api.cpp の mikiri_bot_scoring_v2 と同じ計算：
 * - 重み [w1, w2, w3, raw]。w1〜w3 は「1位と2位・2位と3位・3位と4位の境目を上にいる」ことの重み、raw は素点の重み
 * - 順位ボーナス（点）＝ Σ w_i ×（その境目より上なら 4−i、下なら −i）× 12500 / raw
 * - pt ＝（順位ボーナス ＋ 終局の点 − 配給原点）÷ 10000。報酬1単位 ＝ ptPerUnit pt
 * したがって報酬1単位は、終局の点に直して ptPerUnit × 10000 点ぶん（順位ボーナスを点に換算したものを含む）
 */
export function rewardScale(
  p: MiaiPaths,
  bot: string,
): { pointsPerUnit: number; ptPerUnit: number; weights: number[]; placeBonus: number[] } {
  const weights: number[] = JSON.parse(readFileSync(p.catalog, 'utf8'))['4'][bot]
  if (!weights) throw new Error(`mikiri.json に 4人用の bot ${bot} がありません`)
  const raw = weights[3]
  const unit = 12500 / raw
  const total = raw + weights[0] + weights[1] + weights[2]
  const ptPerUnit = (unit * total) / (1.5 * 10000)
  const placeBonus = [0, 1, 2, 3].map(
    (rank) => [1, 2, 3].reduce((b, i) => b + weights[i - 1] * (rank < i ? 4 - i : -i), 0) * unit,
  )
  return { pointsPerUnit: ptPerUnit * 10000, ptPerUnit, weights, placeBonus }
}

export class MikiriProcess {
  private readonly proc: ChildProcessWithoutNullStreams
  private readonly waiting: { resolve: (s: MiaiStep) => void; reject: (e: Error) => void }[] = []
  private stderr = ''

  constructor(p: MiaiPaths, seat: number, bot: string) {
    this.proc = spawn(p.cli, ['--model', p.model, '--seat', String(seat), '--bot', bot, '--analyze', '--outcome', '--top-k', '64'])
    this.proc.stderr.on('data', (d) => (this.stderr += String(d)))
    createInterface({ input: this.proc.stdout }).on('line', (line) => this.waiting.shift()?.resolve(JSON.parse(line)))
    this.proc.on('exit', (code) => {
      for (const w of this.waiting.splice(0)) w.reject(new Error(`mikiri-cli が終了しました（${code}）: ${this.stderr.trim()}`))
    })
  }

  /** イベントを1つ渡し、返事（1行）を待つ */
  feed(ev: MjaiEvent): Promise<MiaiStep> {
    return new Promise((resolve, reject) => {
      this.waiting.push({ resolve, reject })
      this.proc.stdin.write(JSON.stringify(ev) + '\n')
    })
  }

  close(): void {
    this.proc.stdin.end()
  }
}
