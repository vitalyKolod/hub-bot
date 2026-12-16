import mongoose from 'mongoose'

export const requestStatuses = ['new', 'working', 'done', 'declined'] as const
const schema = new mongoose.Schema({
  owner: { type: Number, required: true },
  product: { type: String, required: true },
  topic: { type: String, required: true },
  links: { type: [String], required: true },
  note: { type: String, default: '' },
  status: { type: String, enum: requestStatuses, default: 'new' },
  reply: { type: String, default: '' },
}, { timestamps: true })
schema.index({ owner: 1, createdAt: -1 })
schema.index({ status: 1, createdAt: -1 })
export const LibraryRequest = mongoose.model('LibraryRequest', schema)
