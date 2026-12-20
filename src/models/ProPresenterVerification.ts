import mongoose from 'mongoose'

const schema = new mongoose.Schema({
  adminMessageId: { type: Number, required: true, unique: true },
  teamId: { type: String, required: true },
  flowNumber: { type: Number, required: true },
  status: { type: String, enum: ['pending', 'accepted', 'rejected'], default: 'pending' },
  requestedBy: Number,
  previousSubscription: { type: mongoose.Schema.Types.Mixed, default: null },
  decidedBy: { type: Number, default: null },
}, { timestamps: true })

export const ProPresenterVerificationModel = mongoose.model('ProPresenterVerification', schema)
