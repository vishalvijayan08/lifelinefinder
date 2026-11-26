/* Firebase Web Messaging background worker. The web API key is public client config. */
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

importScripts('https://www.gstatic.com/firebasejs/10.13.2/firebase-app-compat.js')
importScripts('https://www.gstatic.com/firebasejs/10.13.2/firebase-messaging-compat.js')

firebase.initializeApp({
  apiKey: 'AIzaSyBx7dKOMMxeggEKgMUHHie6Apz1oN0RGj8',
  authDomain: 'lifelinefinder.firebaseapp.com',
  projectId: 'lifelinefinder',
  storageBucket: 'lifelinefinder.firebasestorage.app',
  messagingSenderId: '804831716181',
  appId: '1:804831716181:web:e39f2f0d29018e29d45dc',
  measurementId: 'G-2RE3DFLR2H',
})

const messaging = firebase.messaging()

messaging.onBackgroundMessage((payload) => {
  const data = payload.data || {}
  const title = data.title || 'Urgent blood request near you'
  self.registration.showNotification(title, {
    body: data.body || 'A compatible donor is needed. Open LifelineFinder to respond.',
    icon: '/sos-notification-icon.svg',
    badge: '/sos-notification-icon.svg',
    tag: data.requestId ? `lifeline-sos-${data.requestId}` : 'lifeline-sos',
    data: { url: data.url || '/' },
  })
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const targetUrl = new URL(event.notification.data?.url || '/?tab=sos', self.location.origin).href
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const existing = windows.find((client) => new URL(client.url).origin === new URL(targetUrl).origin)
    if (existing) {
      if ('navigate' in existing) await existing.navigate(targetUrl)
      return existing.focus()
    }
    return self.clients.openWindow(targetUrl)
  })())
})
