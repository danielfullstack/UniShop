import React, { createContext, useCallback, useEffect, useRef, useState } from "react";
import { auth } from "../firebase/firebaseConfig";
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from "firebase/auth";
import { loadProfile, patchProfile, profileErrorMessage } from "../services/api/profile.js";

// eslint-disable-next-line react-refresh/only-export-components -- The context and its provider belong together.
export const AuthContext = createContext();

const initialSession = { status: "loading" };
const profileKey = (uid) => `unishop-profile-${uid}`;

function deliveryFields(value = {}) {
  return Object.fromEntries(
    ["nombre", "direccion", "ciudad", "telefono"]
      .filter((key) => typeof value?.[key] === "string")
      .map((key) => [key, value[key]]),
  );
}

function readLocalProfile(uid) {
  try {
    const saved = JSON.parse(localStorage.getItem(profileKey(uid)) || "{}");
    return {
      defaultAddress: deliveryFields(saved?.defaultAddress),
      lastOrderAt: typeof saved?.lastOrderAt === "string" ? saved.lastOrderAt : undefined,
    };
  } catch {
    return {};
  }
}

function saveLocalProfile(uid, local) {
  try {
    localStorage.setItem(profileKey(uid), JSON.stringify(local));
  } catch {
    // Los datos de envío siguen disponibles en memoria.
  }
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(initialSession);
  const pending = useRef(null);

  const confirmProfile = useCallback((firebaseUser, { checkEmail = false, name } = {}) => {
    if (pending.current?.user === firebaseUser) return pending.current.promise;
    pending.current?.controller.abort();
    const controller = new AbortController();
    const { signal } = controller;
    const isCurrent = () => !signal.aborted && auth.currentUser === firebaseUser;
    setSession({ status: "loading", firebaseUser });

    const promise = Promise.resolve().then(async () => {
      try {
        if (checkEmail) await reload(firebaseUser);
        if (!isCurrent()) return;
        if (!firebaseUser.emailVerified) {
          setSession({ status: "unverified", firebaseUser });
          return;
        }
        const profile = await loadProfile(firebaseUser, { signal, forceRefresh: checkEmail, name });
        if (!isCurrent()) return;
        const local = readLocalProfile(firebaseUser.uid);
        saveLocalProfile(firebaseUser.uid, local);
        setSession({ status: "ready", firebaseUser, profile, local });
      } catch (error) {
        if (!isCurrent()) return;
        const status = error.code === "VERIFIED_EMAIL_REQUIRED" ? "unverified" : "error";
        setSession({ status, firebaseUser, code: error.code, message: profileErrorMessage(error) });
      } finally {
        if (pending.current?.controller === controller) pending.current = null;
      }
    });
    pending.current = { user: firebaseUser, controller, promise };
    return promise;
  }, []);

  useEffect(() => {
    try { localStorage.removeItem("usuario"); } catch { /* El navegador puede bloquear el acceso. */ }
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (firebaseUser) {
        void confirmProfile(firebaseUser);
      } else {
        pending.current?.controller.abort();
        pending.current = null;
        setSession({ status: "anonymous" });
      }
    });
    return () => {
      unsubscribe();
      pending.current?.controller.abort();
      pending.current = null;
    };
  }, [confirmProfile]);

  const register = useCallback(async (email, password, displayName) => {
    const { user } = await createUserWithEmailAndPassword(auth, email, password);
    try {
      if (displayName) await updateProfile(user, { displayName });
    } finally {
      await sendEmailVerification(user);
    }
  }, []);

  const login = useCallback((email, password) => signInWithEmailAndPassword(auth, email, password), []);
  const loginWithGoogle = useCallback(() => signInWithPopup(auth, new GoogleAuthProvider()), []);
  const logout = useCallback(() => signOut(auth), []);
  const resendVerification = useCallback(async () => {
    if (auth.currentUser) await sendEmailVerification(auth.currentUser);
  }, []);
  const retryProfile = useCallback((options) => {
    if (auth.currentUser) return confirmProfile(auth.currentUser, options);
  }, [confirmProfile]);

  const updateUserProfile = useCallback(async (updates) => {
    const { firebaseUser, local, profile } = session;
    if (session.status !== "ready" || firebaseUser !== auth.currentUser) {
      throw new Error("Confirma tu sesión para actualizar el perfil.");
    }
    const body = {};
    if (typeof updates.displayName === "string") body.nombre_completo = updates.displayName.trim();
    if (Object.hasOwn(updates, "telefono")) body.telefono = updates.telefono?.trim() || null;

    let updated = profile;
    if (Object.keys(body).length) {
      try {
        updated = await patchProfile(firebaseUser, body);
      } catch (error) {
        const message = profileErrorMessage(error);
        if ([401, 403].includes(error.status) && firebaseUser === auth.currentUser) {
          setSession({ status: "error", firebaseUser, code: error.code, message });
        }
        throw new Error(message);
      }
    }
    if (firebaseUser !== auth.currentUser) return;
    const nextLocal = {
      ...local,
      ...(updates.defaultAddress && { defaultAddress: deliveryFields(updates.defaultAddress) }),
      ...(typeof updates.lastOrderAt === "string" && { lastOrderAt: updates.lastOrderAt }),
    };
    saveLocalProfile(firebaseUser.uid, nextLocal);
    setSession((current) => current.status === "ready" && current.firebaseUser === firebaseUser
      ? { ...current, profile: { ...current.profile, ...updated }, local: nextLocal } : current);
  }, [session]);

  const resetPassword = useCallback(async (email) => {
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (error) {
      if (error.code === "auth/invalid-email") throw new Error("El correo electrónico no es válido.");
      throw new Error(profileErrorMessage(error));
    }
  }, []);

  const { firebaseUser, profile } = session;
  const user = session.status === "ready" && firebaseUser === auth.currentUser ? {
    ...session.local,
    uid: firebaseUser.uid,
    email: profile.email,
    displayName: profile.nombre_completo,
    telefono: profile.telefono,
    role: profile.rol,
    photoURL: firebaseUser.photoURL || null,
    provider: firebaseUser.providerData?.[0]?.providerId || "password",
    lastLogin: firebaseUser.metadata.lastSignInTime,
  } : null;

  const value = {
    user,
    apiUser: user ? firebaseUser : null,
    isAuthenticated: Boolean(user),
    isAdmin: user?.role === "ADMINISTRADOR",
    loading: session.status === "loading",
    sessionStatus: session.status,
    sessionMessage: session.message,
    sessionCode: session.code,
    register,
    login,
    loginWithGoogle,
    logout,
    retryProfile,
    resendVerification,
    updateUserProfile,
    resetPassword,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
