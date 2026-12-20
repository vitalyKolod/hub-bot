import 'dotenv/config'
import { API_CONSTANTS, Bot } from 'grammy'
import { config } from './src/config.js'
import { registerHandlers } from './src/bot.js'
import { connectDB } from './db.js'
import { ProPresenterStreamModel } from './src/models/ProPresenterStream.js'
import { refreshProductPrices } from './src/services/productPrice.service.js'
import { runReminders } from './src/services/reminder.service.js'

export async function start() {
  try {
    console.log('Starting HUB bot...')

    // 1. Подключаем БД
    await connectDB()
    await refreshProductPrices()
    await ProPresenterStreamModel.updateMany({ renewalUsd: null }, { $set: { renewalUsd: 45 } }, { timestamps: false })
    // The web admin and bot run in separate processes. Prices live in MongoDB.
    if (process.env.DISABLE_BACKGROUND_JOBS !== 'true') {
      setInterval(() => {
        void refreshProductPrices().catch(() => console.warn('Не удалось обновить цены HUB'))
      }, 15_000).unref()
    }

    // 2. Создаём бота
    const bot = new Bot(config.BOT_TOKEN)

    // 3. Регистрируем хендлеры
    registerHandlers(bot)

    // 4. Ловим ошибки
    bot.catch((err) => {
      const message = err.error instanceof Error ? err.error.message : String(err.error)
      console.error('BOT ERROR:', {
        updateId: err.ctx.update.update_id,
        message: message
          .replace(/bot\d+:[A-Za-z0-9_-]+/g, 'bot[скрыто]')
          .replace(/mongodb(?:\+srv)?:\/\/\S+/g, '[адрес базы скрыт]'),
      })
    })

    console.log('✅ Бот запущен')
    // 5. Запускаем
    await bot.start({
      allowed_updates: [...API_CONSTANTS.DEFAULT_UPDATE_TYPES, 'chat_member'],
    })

    console.log('✅ Bot started')
  } catch (err) {
    console.error('❌ Start failed:', err)
    process.exit(1)
  }
}

start()
