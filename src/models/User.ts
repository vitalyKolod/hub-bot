import mongoose from 'mongoose'

const userSchema = new mongoose.Schema(
  {
    telegramId: {
      type: Number,
      required: true,
      unique: true,
    },

    shortcuts: { type: [String], default: undefined },
    crmShortcuts: { type: [String], default: undefined },
    featureVotes: { library: Boolean, learning: Boolean },

    username: String,

    fio: String,

    city: String,

    church: String,

    reg: {
      type: String,
      enum: ['none', 'in_progress', 'done'],
      default: 'none',
    },

    regStep: {
      type: String,
      enum: ['fio', 'city', 'church', 'confirm_registration'],
      default: 'fio',
    },
    inputMode: {
      type: String,
      default: null,
    },
    inputData: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },

    editingField: {
      type: String,
      default: null,
    },
    pendingInviteCode: {
      type: String,
      default: null,
    },
    pendingProPresenterRenewalId: { type: String, default: null },
    firstStartLoggedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
  }
)

export const UserModel = mongoose.model('User', userSchema)
