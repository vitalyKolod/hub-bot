import mongoose from 'mongoose'

const pack = new mongoose.Schema({
  publicationKeys: { type: [String], default: undefined },
  formats: { type: [String], default: undefined },
  unavailable: { type: [String], default: [] },
  product: String,
  topic: String,
  thread: Number,
  draft: Boolean,
  sending: Boolean,
  manual: Boolean,
  title: { type: String, maxlength: 100 },
  themes: { type: [String], default: undefined },
  categories: { type: [String], required: true },
  hiddenDownloadUrl: String,
  links: [{ _id: false, label: String, url: String }],
  telegramKey: { type: String, unique: true, sparse: true },
  telegramRevision: Number,
  telegramUpdate: Number,
  telegramFile: String,
  diskPreview: String,
  preview: mongoose.Schema.Types.ObjectId,
  mime: String,
  published: { type: Boolean, default: true },
}, { timestamps: true })
pack.index({ product: 1, published: 1, createdAt: -1 })
pack.index({ published: 1, createdAt: -1, _id: -1 })
pack.index({ title: 1 })
pack.index({ publicationKeys: 1 }, { unique: true, partialFilterExpression: { 'publicationKeys.0': { $exists: true }, published: true } })
pack.index({ 'links.url': 1 })
export const ContentPack = mongoose.model('ContentPack', pack)
