# HUB Mini App

## Local development

1. Start MongoDB and the API from the repository root: `npm run dev:api`.
2. Copy `.env.example` to `.env.local`.
3. For browser-only development set `ALLOW_DEV_AUTH=true` in the root API environment, then set `NEXT_PUBLIC_ALLOW_DEV_AUTH=true` and a registered Telegram ID in `web/.env.local`.
4. Run `npm run dev` inside `web/`.

Development auth is rejected by the backend whenever `NODE_ENV=production`. Normal Telegram launches always use signed `Telegram.WebApp.initData`.

## Telegram deployment

Deploy `web/` over HTTPS and proxy `/api/*` to the HUB API. Set `MINI_APP_URL` in the bot environment to the deployed HTTPS URL. `BOT_TOKEN` must only exist in the bot/API environment and must never use a `NEXT_PUBLIC_` prefix.

## Проверка кабинета

У API и бота одна база MongoDB и одинаковые переменные окружения бота. Для интерактивных сценариев помимо идентификаторов групп требуются BOT_TOKEN, ADMIN_ID, PAYMENT_CARD, PAYMENT_SBP и PAYMENT_RECEIVER_NAME. Настраивай их только на сервере. Разрешения определяются ADMIN_IDS и коллекцией AdminAccess. Для отдельной локальной базы используй тестового бота и тестовые группы.

Списки обновляются после записи и при возврате на вкладку. На активной вкладке интервал для команды и профиля 15 секунд, диалога 5 секунд и каталога 60 секунд. Уже отправленные сообщения Telegram остаются снимками до открытия соответствующего экрана. Черновики пошаговых операций хранятся в памяти процесса API до 15 минут, один активный сценарий на пользователя. Для нескольких реплик нужна привязка сессии к процессу или общее хранилище.

При загрузке чека Telegram присваивает ему идентификатор через личный чат пользователя с ботом. Лимит загрузки через веб 8 МБ, прокси должен принимать JSON до 12 МБ. Проверяй выдачу доступа и реальные уведомления на тестовом контуре перед публикацией.
