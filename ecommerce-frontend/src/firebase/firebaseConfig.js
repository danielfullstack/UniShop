// Importa Firebase
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";

// Configuración provista
const firebaseConfig = {
  apiKey: "AIzaSyApGQRX6Rb37KpOLVxCZHtq0mhcUSZmIok",
  authDomain: "unishop-7be49.firebaseapp.com",
  projectId: "unishop-7be49",
  storageBucket: "unishop-7be49.firebasestorage.app",
  messagingSenderId: "152762142829",
  appId: "1:152762142829:web:62c740a2fbbca01045ef64",
  measurementId: "G-C3GWDEBEX2",
};


export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

if (import.meta.env.PROD && typeof window !== "undefined") {
  const analytics = async () => {
    try {
      const { getAnalytics, isSupported } = await import("firebase/analytics");
      if (await isSupported()) getAnalytics(app);
    } catch {
      // Analytics es opcional para el funcionamiento de la tienda.
    }
  };
  const schedule = () => window.requestIdleCallback
    ? window.requestIdleCallback(analytics, { timeout: 3000 })
    : window.setTimeout(analytics, 1500);
  if (document.readyState === "complete") schedule();
  else window.addEventListener("load", schedule, { once: true });
}
