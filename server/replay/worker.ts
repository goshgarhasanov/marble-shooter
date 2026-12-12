/** Replay worker thread: receives jobs, answers outcomes (see pool.ts). */
import { parentPort } from 'node:worker_threads'
import { runJob, type ReplayJob } from './job'

parentPort?.on('message', (msg: { id: number; job: ReplayJob }) => {
  parentPort?.postMessage({ id: msg.id, outcome: runJob(msg.job) })
})
