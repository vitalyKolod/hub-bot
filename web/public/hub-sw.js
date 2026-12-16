self.addEventListener('push', event => {
  const { title, href } = event.data.json()
  event.waitUntil(self.registration.showNotification('ХАБ', {
    body: title, icon: '/icons/hub.png', data: href,
  }))
})
self.addEventListener('notificationclick', event => {
  event.notification.close()
  const url = new URL(event.notification.data, self.location.origin)
  if (url.origin !== self.location.origin) return
  event.waitUntil(self.clients.openWindow(url.href))
})
