import { initializeApp } from 'firebase/app'
import { getFirestore } from 'firebase/firestore'

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
}

const requiredKeys = ['apiKey', 'authDomain', 'projectId', 'appId']
export const firebaseReady = requiredKeys.every((key) => Boolean(firebaseConfig[key]))
export const app = firebaseReady ? initializeApp(firebaseConfig) : null
export const db = app ? getFirestore(app) : null

let messagingSdkPromise

async function messagingSdk() {
  if (!app || typeof window === 'undefined' || !('serviceWorker' in navigator)) return null
  try {
    messagingSdkPromise ??= import('firebase/messaging')
    const sdk = await messagingSdkPromise
    return await sdk.isSupported() ? sdk : null
  } catch (error) {
    console.info('Firebase Messaging is not supported in this browser.', error)
    return null
  }
}

export async function requestNotificationPermissionAndToken() {
  if (!('Notification' in window)) throw new Error('This browser does not support notifications.')
  const sdk = await messagingSdk()
  if (!sdk) throw new Error('This browser does not support Firebase push notifications.')
  const permission = Notification.permission === 'default'
    ? await Notification.requestPermission()
    : Notification.permission
  if (permission !== 'granted') throw new Error('Notification permission was not granted.')
  const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY
  if (!vapidKey) throw new Error('VITE_FIREBASE_VAPID_KEY is missing from frontend/.env.')
  let registration
  try {
    registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js')
  } catch (error) {
    console.error('Firebase messaging service worker registration failed.', error)
    throw new Error('Could not start the notification worker. Refresh LifelineFinder and try again. If this continues, check that /firebase-messaging-sw.js is accessible and the site is served over HTTPS or localhost.')
  }

  try {
    let readyTimeout
    await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, reject) => {
        readyTimeout = window.setTimeout(() => reject(new Error('Service worker readiness timed out.')), 15000)
      }),
    ]).finally(() => window.clearTimeout(readyTimeout))
    if (!registration.active) {
      const worker = registration.installing || registration.waiting
      if (!worker) throw new Error('No installing, waiting, or active worker was found.')
      await new Promise((resolve, reject) => {
        const timeout = window.setTimeout(() => reject(new Error('Service worker activation timed out.')), 15000)
        const checkState = () => {
          if (worker.state === 'activated' || registration.active) {
            window.clearTimeout(timeout)
            resolve()
          } else if (worker.state === 'redundant') {
            window.clearTimeout(timeout)
            reject(new Error('Service worker became redundant before activation.'))
          }
        }
        worker.addEventListener('statechange', checkState)
        checkState()
      })
    }
    if (!registration.active) throw new Error('The service worker did not become active.')
  } catch (error) {
    console.error('Firebase messaging service worker did not activate.', error)
    throw new Error('The notification worker did not activate. Check /firebase-messaging-sw.js in your browser and reload the page before trying again.')
  }

  const messaging = sdk.getMessaging(app)
  const token = await sdk.getToken(messaging, { vapidKey, serviceWorkerRegistration: registration })
  if (!token) throw new Error('Firebase did not return a push token. Check the Firebase Web Push certificate.')
  return token
}

export async function subscribeToForegroundMessages(callback) {
  try {
    const sdk = await messagingSdk()
    if (!sdk) return () => {}
    return sdk.onMessage(sdk.getMessaging(app), callback)
  } catch (error) {
    console.info('Foreground push messages are unavailable in this browser.', error)
    return () => {}
  }
}
