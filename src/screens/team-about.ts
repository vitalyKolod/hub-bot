import { InlineKeyboard } from 'grammy'
import { packCb } from '../core/callback.js'
import type { ScreenView } from '../core/render.js'

export function teamAboutScreen(): ScreenView {
  const keyboard = new InlineKeyboard().text('Создать команду', packCb({ a: 'create_team' })).row().text('← Назад', packCb({ a: 'back' }))
  return {
    photo: './public/create-team.png',
    caption: '*👥 ЧТО ТАКОЕ КОМАНДА?*\n\nКоманда — это пространство вашей церкви внутри ХАБ.\n\nВ одной команде объединяются:\n\n• администратор команды;\n• участники команды;\n• подписки ХАБ;\n• доступы к продуктам.\n\nАдминистратор команды управляет подписками и участниками.\n\nОдин пользователь может быть администратором одной команды\nи участником других команд.\n\nНапример:\nчеловек может управлять подписками своей церкви\nи одновременно быть участником в другой команде.',
    keyboard,
  }
}
