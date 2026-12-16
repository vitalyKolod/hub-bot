import type { Api } from 'grammy'
import { TutorialLessonModel, TutorialTopicModel } from '../models/Tutorial.js'
import { deleteLesson, deleteTopic, createTopic, moveLesson, moveTopic, createLesson, getLesson, getTopic, listLessons, listTopics } from '../services/tutorial.service.js'
import { WebError } from './client.js'
import type { supportUploads } from './supportUploads.js'

export async function tutorialCatalog(admin: boolean, completed: readonly string[] = []) {
  const topics = await listTopics()
  const catalog = await Promise.all(topics.map(async topic => {
    const id = String(topic._id)
    const lessons = await listLessons(id, !admin)
    return {
      id, title: topic.title, description: topic.description,
      lessons: lessons.filter(lesson => admin || lesson.mediaFileId).map(lesson => ({
        id: String(lesson._id), title: lesson.title, description: lesson.description,
        completed: completed.includes(String(lesson._id)), duration: lesson.duration,
        chapters: lesson.chapters, mediaType: lesson.mediaType, mediaSize: lesson.mediaSize, published: lesson.published, updatedAt: lesson.updatedAt,
      })),
    }
  }))
  return catalog.filter(topic => admin || topic.lessons.length)
}

export async function uploadTutorial(api: Api, uid: number, uploads: ReturnType<typeof supportUploads>,
  body: { lessonId?: string; timecodes?: string; title: string; topicId: string; description: string; published: boolean; file: { upload: string; name: string; size: number } }) {
  if (typeof body?.title !== 'string' || !body.title.trim() || body.title.length > 80 ||
    typeof body.description !== 'string' || body.description.length > 850 || typeof body.published !== 'boolean' ||
    typeof body.topicId !== 'string' || !body.file || !await getTopic(body.topicId))
    throw new WebError('Проверь тему, название и описание урока')
  const chapters = parseTimecodes(body.timecodes)
  if (body.lessonId !== undefined && (typeof body.lessonId !== 'string' || !/^[a-f0-9]{24}$/.test(body.lessonId) ||
      !await TutorialLessonModel.exists({ _id: body.lessonId, topicId: body.topicId })))
    throw new WebError('Урок не найден', 404)
  const file = uploads.take(uid, body.file)
  const message = await api.sendVideo(uid, file, { supports_streaming: true }).catch(() => {
    throw new WebError('Не удалось передать видео в Telegram. Проверь файл и повтори загрузку.', 502)
  })
  if (!message.video?.file_id) throw new WebError('Выбери видео в формате MP4')
  const fields = {
    ...(message.video.duration && { duration: message.video.duration }),
    chapters, description: body.description.trim(), published: body.published, mediaFileId: message.video.file_id, mediaSize: body.file.size,
  }
  if (body.lessonId) {
    const result = await TutorialLessonModel.updateOne({ _id: body.lessonId, topicId: body.topicId },
      { $set: { ...fields, title: body.title.trim(), mediaType: 'video' } })
    if (!result.matchedCount) throw new WebError('Урок не найден', 404)
    return { id: body.lessonId }
  }
  const lesson = await createLesson(body.topicId, body.title.trim(), fields)
  return { id: String(lesson._id) }
}

export async function tutorialMedia(id: string, admin: boolean) {
  const lesson = await getLesson(id, !admin)
  if (!lesson?.mediaFileId) throw new WebError('Урок недоступен', 404)
  return lesson.mediaFileId
}

export async function changeTutorial(body: Record<string, unknown>) {
  const { kind, id, action, direction, published, title, description } = body ?? {}
  if (kind !== 'topic' && kind !== 'lesson') throw new WebError('Проверь данные')
  const topic = kind === 'topic'
  if (action === 'reorder') {
    const { ids, topicId, previous } = body
    if (!Array.isArray(ids) || !Array.isArray(previous) || !ids.length ||
        (!topic && (typeof topicId !== 'string' || !/^[a-f0-9]{24}$/.test(topicId))))
      throw new WebError('Проверь порядок материалов')
    const rows = topic ? await listTopics() : await listLessons(String(topicId))
    const current = rows.map(row => String(row._id))
    const valid = new Set(current)
    if (previous.length !== current.length || previous.some((id, i) => id !== current[i]) ||
        ids.length !== current.length || new Set(ids).size !== ids.length || !ids.every(id => valid.has(id)))
      throw new WebError('Список изменился. Обнови страницу и повтори перемещение', 409)
    const updates = ids.map((id, order) => ({
      updateOne: { filter: { _id: id, ...(!topic && { topicId: String(topicId) }) }, update: { $set: { order } } },
    }))
    const result = topic ? await TutorialTopicModel.bulkWrite(updates) : await TutorialLessonModel.bulkWrite(updates)
    if (result.matchedCount !== ids.length) throw new WebError('Список изменился. Проверь порядок ещё раз', 409)
    return { ok: true }
  }
  if (action !== 'create') {
    if (typeof id !== 'string' || !/^[a-f0-9]{24}$/.test(id)) throw new WebError('Проверь данные')
    if (action === 'delete') {
      await (topic ? deleteTopic : deleteLesson)(id)
      return { ok: true }
    }
    if (action === 'move' && (direction === 1 || direction === -1)) {
      await (topic ? moveTopic : moveLesson)(id, direction)
      return { ok: true }
    }
    if (action === 'publish' && !topic && typeof published === 'boolean') {
      const result = await TutorialLessonModel.updateOne(
        { _id: id, ...(published && { mediaFileId: { $ne: null } }) }, { published })
      if (!result.matchedCount) throw new WebError('Сначала добавь видео или фото')
      return { ok: true }
    }
  }
  if (typeof title !== 'string' || !title.trim() || title.length > 80 ||
    typeof description !== 'string' || description.length > 850) throw new WebError('Проверь название и описание')
  const fields = { title: title.trim(), description: description.trim() }
  if (topic && action === 'create') {
    const created = await createTopic(fields.title, fields.description).catch(error => {
      if (error.message === 'Тема с таким названием уже есть') throw new WebError(error.message)
      throw error
    })
    return { id: String(created._id) }
  }
  if (action !== 'edit' || typeof id !== 'string') throw new WebError('Проверь данные')
  const result = topic ? await TutorialTopicModel.updateOne({ _id: id }, fields)
    : await TutorialLessonModel.updateOne({ _id: id }, { ...fields, ...(body.timecodes !== undefined && { chapters: parseTimecodes(body.timecodes) }) })
  if (!result.matchedCount) throw new WebError('Материал не найден', 404)
  return { ok: true }
}

export function parseTimecodes(input: unknown = '') {
  if (typeof input !== 'string' || input.length > 7000) throw new WebError('Слишком много таймкодов')
  let previous = -1
  return input.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map((line, index) => {
    const match = line.match(/^(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)\s+(.+)$/)
    if (!match || (match[1] && +match[2] >= 60))
      throw new WebError('Проверь таймкод №' + (index + 1) + '. Пример — 1:25 Настройка')
    const seconds = Number(match[1] || 0) * 3600 + Number(match[2]) * 60 + Number(match[3])
    if (seconds <= previous) throw new WebError('Расставь таймкоды по возрастанию без повторов')
    previous = seconds
    return { seconds, title: match[4] }
  })
}
