import mongoose from 'mongoose'

const proPresenterWaitlistSchema = new mongoose.Schema(
  {
    teamId: {
      type: String,
      required: true,
      index: true,
    },

    requestedBy: {
      type: Number, // telegramId администратора, оставившего заявку
      required: true,
    },

    unitCents: { type: Number, min: 1 },
    deviceCount: { type: Number, required: true, min: 1, max: 20, default: 1 },

    status: {
      type: String,
      enum: ['pending', 'assigned', 'cancelled'],
      default: 'pending',
    },

    assignedFlowNumber: {
      type: Number,
      default: null,
      index: true,
    },

    batchReadyNotified: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
)

export const ProPresenterWaitlistModel = mongoose.model(
  'ProPresenterWaitlist',
  proPresenterWaitlistSchema
)
