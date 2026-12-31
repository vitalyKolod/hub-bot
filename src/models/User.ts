import mongoose from 'mongoose'

const sidebarRow = new mongoose.Schema({
  hidden: Boolean,
  path: { type: String, default: '' },
  label: { type: String, required: true },
}, { _id: false })

const userSchema = new mongoose.Schema(
  {
    telegramId: {
      type: Number,
      required: true,
      unique: true,
    },

    shortcuts: { type: [String], default: undefined },
    firstWebVisitAt: Date,
    lastWebVisitAt: Date,
    lastBotActivityAt: Date,
    crmShortcuts: { type: [String], default: undefined },
    sidebar: { type: [sidebarRow], default: undefined },
    crmSidebar: { type: [sidebarRow], default: undefined },
    completedLessons: { type: [String], default: undefined },
    recentPacks: { type: [String], default: undefined, select: false },
    favoritePacks: { type: [String], default: undefined },
    featureVotes: { library: Boolean, learning: Boolean, forum: Boolean },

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
      enum: ['fio', 'city', 'church', 'confirm_registration', 'done'],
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

userSchema.index({ favoritePacks: 1 }, { sparse: true })

userSchema.index({ reg: 1, _id: -1 })
export const UserModel = mongoose.model('User', userSchema)
