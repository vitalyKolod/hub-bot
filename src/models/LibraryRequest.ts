import mongoose from 'mongoose'

export const requestStatuses = ['new', 'working', 'done', 'declined'] as const
const schema = new mongoose.Schema({
  packId: { type: String, index: true },
  owner: { type: Number, required: true },
  teamId: { type: String, index: true },
  product: { type: String, required: true },
  topic: { type: String, required: true },
  links: { type: [String], required: true },
  formats: { type: [String], default: [] },
  note: { type: String, default: '' },
  status: { type: String, enum: requestStatuses, default: 'new' },
  reply: { type: String, default: '' },
}, { timestamps: true })
schema.index({ owner: 1, createdAt: -1 })
schema.index({ status: 1, createdAt: -1 })
schema.index({ status: 1, owner: 1 })
schema.index({ product: 1, createdAt: -1, _id: -1 })
schema.index({ createdAt: -1, _id: -1 })
schema.index({ owner: 1, links: 1 })
schema.index({ links: 1, status: 1 })
export const LibraryRequest = mongoose.model('LibraryRequest', schema)
