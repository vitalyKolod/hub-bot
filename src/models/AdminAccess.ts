import { ADMIN_ROLE_META } from '../constants/admin-access.js'
import mongoose from 'mongoose'

export const ADMIN_ACCESS_ROLES = Object.keys(ADMIN_ROLE_META)

const adminAccessSchema = new mongoose.Schema(
  {
    telegramId: { type: Number, required: true, unique: true, index: true },
    role: { type: String, enum: ADMIN_ACCESS_ROLES, required: true },
    permissions: { type: [String], default: [] },
    removed: Boolean,
    developerOverride: Boolean,
    addedBy: { type: Number, default: null },
    active: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
)

export const AdminAccessModel = mongoose.model('AdminAccess', adminAccessSchema)
