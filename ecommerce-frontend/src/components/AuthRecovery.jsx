import { useContext, useState } from "react";
import { AuthContext } from "../context/AuthContext";
import { profileErrorMessage } from "../services/api/profile.js";
import AuthLayout from "./AuthLayout";

export default function AuthRecovery({ formError }) {
  const { sessionStatus, sessionCode, sessionMessage, retryProfile, resendVerification, logout } = useContext(AuthContext);
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const unverified = sessionStatus === "unverified";
  const needsName = sessionCode === "NAME_REQUIRED";

  async function run(action, message) {
    setPending(true);
    setFeedback(null);
    try {
      await action();
      if (message) setFeedback({ message });
    } catch (error) {
      setFeedback({ message: profileErrorMessage(error), error: true });
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthLayout
      title={unverified ? "Verifica tu correo" : "Confirma tu perfil"}
      subtitle={unverified
        ? "Abre el enlace de Firebase en tu correo y vuelve aquí para continuar."
        : sessionMessage}
    >
      <form className="auth-form" onSubmit={(event) => {
        event.preventDefault();
        void run(() => retryProfile({ checkEmail: unverified, name: needsName ? name.trim() : undefined }));
      }}>
        {needsName && (
          <label className="auth-field">
            <span>Nombre completo</span>
            <input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" maxLength={150} required />
          </label>
        )}
        {formError && !feedback && <p role="alert" className="auth-error">{formError}</p>}
        {feedback && <p role={feedback.error ? "alert" : "status"} className={feedback.error ? "auth-error" : "auth-success"}>{feedback.message}</p>}
        <button type="submit" className="auth-primary-button" disabled={pending}>
          {unverified ? "Ya verifiqué mi correo" : needsName ? "Guardar nombre" : "Volver a intentar"}
        </button>
        {unverified && (
          <button type="button" className="auth-google-button" disabled={pending}
            onClick={() => void run(resendVerification, "Enviamos otro enlace de verificación.")}>
            Reenviar verificación
          </button>
        )}
        <button type="button" className="auth-google-button" disabled={pending} onClick={() => void run(logout)}>
          Cerrar sesión
        </button>
      </form>
    </AuthLayout>
  );
}
