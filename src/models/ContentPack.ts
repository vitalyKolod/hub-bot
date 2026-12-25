import mongoose from 'mongoose'

const pack = new mongoose.Schema({
  product: String,
  topic: String,
  thread: Number,
  draft: Boolean,
  sending: Boolean,
  manual: Boolean,
  title: { type: String, maxlength: 100 },
  categories: { type: [String], required: true },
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
pack.index({ 'links.url': 1 })
export const ContentPack = mongoose.model('ContentPack', pack)
