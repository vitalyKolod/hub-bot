import mongoose from 'mongoose'
import { WebError } from './client.js'
import { parsePublication } from './publication.js'

const Guide = mongoose.model('HubGuide', new mongoose.Schema({
  _id: String, title: String, description: String, body: String, version: Number,
  sections: [mongoose.Schema.Types.Mixed],
}, { timestamps: true, versionKey: false }))

function text(value: unknown, max: number) {
  if (typeof value !== 'string' || !value.trim() || value.length > max)
    throw new WebError('Заполни названия разделов, заголовок и описание')
  return value.trim()
}

export async function readGuides(slug?: string) {
  if (!slug) {
    const rows = await Guide.find().select('-sections').sort({ createdAt: 1 }).lean()
    return rows.map(({ _id, title, description, body, version }) => ({ slug: _id, title, description, body, version }))
  }
  const row = await Guide.findById(slug).lean()
  return row ? { slug, title: row.title, description: row.description, sections: row.sections, version: row.version } : null
}

export async function saveGuide(slug: string, input: unknown) {
  if (!input || typeof input !== 'object') throw new WebError('Проверь статью')
  const { title, description, sections, version } = input as Record<string, unknown>
  if (!Array.isArray(sections) || !sections.length || sections.length > 30)
    throw new WebError('В статье должно быть от 1 до 30 разделов')
  if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0)
    throw new WebError('Открой статью заново')
  const search: string[] = []
  const clean = sections.map(section => {
    const heading = text(section?.title, 140)
    const parsed = parsePublication({
      order: ['title', 'cover', 'message', 'buttons'], message: section.message, buttons: [],
    }, true)
    search.push(heading, parsed.text)
    return { title: heading, message: parsed.content.message }
  })
  const data = { title: text(title, 100), description: text(description, 180), sections: clean,
    body: search.join(' '), version: version + 1 }
  const conflict = new WebError('Статья уже изменилась. Открой её заново, чтобы увидеть последнюю версию.', 409)
  if (version === 0) {
    try {
      await Guide.create({ _id: slug, ...data })
    } catch (error) {
      if ((error as { code?: number }).code === 11000) throw conflict
      throw error
    }
  } else {
    const result = await Guide.updateOne({ _id: slug, version }, { $set: data })
    if (!result.matchedCount) throw conflict
  }
  return { slug, version: data.version }
}
