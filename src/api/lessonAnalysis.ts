import { execFile } from 'node:child_process'
import { WebError } from './client.js'

let analyzing = false

export async function analyzeLesson(bytes: Buffer) {
  if (analyzing) throw new WebError('Сейчас анализируется другой урок. Попробуй чуть позже', 429)
  analyzing = true
  try {
    const output = await new Promise<string>((resolve, reject) => {
      const job = execFile('python3', ['scripts/lesson-chapters.py'], { timeout: 240000 },
        (error, stdout) => error ? reject(error) : resolve(stdout))
      job.stdin?.on('error', () => { /* An early exit is reported by execFile. */ })
      job.stdin?.end(bytes)
    })
    return JSON.parse(output) as { seconds: number; title: string }[]
  } catch {
    throw new WebError('Не удалось разобрать видео. Проверь файл и настройки анализа на сервере', 503)
  } finally {
    analyzing = false
  }
}
