
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { getMessaging, getToken, onMessage } from "firebase/messaging";

const firebaseConfig = {
  apiKey: "AIzaSyBg4orJChJ8Kz4SKPFcY9aizvCub_ZgZJo",
  authDomain: "splitbillgalonschedule.firebaseapp.com",
  projectId: "splitbillgalonschedule",
  storageBucket: "splitbillgalonschedule.firebasestorage.app",
  messagingSenderId: "790325290130",
  appId: "1:790325290130:web:d79d0f39bdff31bec8b24b",
  measurementId: "G-NG78NZE1YZ"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export const messaging = typeof window !== 'undefined' ? getMessaging(app) : null;

export const requestForToken = async () => {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    throw new Error('Browser ini tidak mendukung notifikasi push.');
  }

  if (!messaging) throw new Error('Messaging tidak terinisialisasi.');

  // Cek status izin saat ini
  if (Notification.permission === 'denied') {
    throw new Error('Izin notifikasi telah diblokir. Harap aktifkan izin di pengaturan browser Anda (klik ikon gembok di alamat bar).');
  }

  try {
    const permission = await Notification.requestPermission();
    
    if (permission === 'granted') {
      if ('serviceWorker' in navigator) {
        // Registrasi Service Worker
        const registration = await navigator.serviceWorker.register('./firebase-messaging-sw.js', {
          scope: './'
        });
        
        await navigator.serviceWorker.ready;

        const currentToken = await getToken(messaging, {
          serviceWorkerRegistration: registration,
          // Menggunakan VAPID key yang diberikan user
          vapidKey: 'Vip3yiteQ0t0znTvZkTmOvQNniTs-IG6Ie42X43V014' 
        });

        if (currentToken) {
          return currentToken;
        } else {
          throw new Error('Gagal mendapatkan token FCM. Pastikan konfigurasi Firebase sudah benar.');
        }
      } else {
        throw new Error('Service Worker tidak didukung di browser ini.');
      }
    } else {
      throw new Error('Izin notifikasi tidak diberikan. Harap izinkan saat diminta oleh browser.');
    }
  } catch (err: any) {
    console.error('FCM Error:', err);
    throw err;
  }
};

export const onMessageListener = () =>
  new Promise((resolve) => {
    if (!messaging) return;
    onMessage(messaging, (payload) => {
      resolve(payload);
    });
  });
