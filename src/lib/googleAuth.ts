import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import { isEmbeddedApkHost } from './apiBase';
import { auth } from './firebase';

export const GOOGLE_DOCS_SCOPES = [
  'https://www.googleapis.com/auth/documents',
  'https://www.googleapis.com/auth/drive.file',
];

const provider = new GoogleAuthProvider();
for (const scope of GOOGLE_DOCS_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({
  prompt: 'select_account',
});

let isSigningIn = false;
// Store Google Docs OAuth access token strictly in memory
let cachedAccessToken: string | null = null;

export function formatGoogleAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const msg = err instanceof Error ? err.message : String(err || '');

  if (code === 'auth/popup-blocked') {
    return 'Das Google-Anmeldefenster wurde vom Browser blockiert. Bitte erlaube Popups für diese Seite und versuche es erneut.';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Anmeldung abgebrochen: Das Google-Fenster wurde geschlossen, bevor die Anmeldung abgeschlossen war.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'Diese Domain ist für die Google-Anmeldung noch nicht autorisiert. Öffne die App direkt über die Web-URL.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Die Google-Anmeldung ist im Firebase-Projekt nicht aktiviert.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Netzwerkfehler bei der Google-Anmeldung. Bitte prüfe deine Internetverbindung.';
  }
  if (code === 'auth/web-storage-unsupported') {
    return 'Cookies oder Web-Speicher sind im Browser blockiert. Bitte Drittanbieter-Cookies bzw. Speicher für die Anmeldung erlauben.';
  }
  if (code === 'auth/internal-error' || code === 'auth/invalid-action-code') {
    return 'Die Google-Anmeldung konnte in diesem Browser-Tab nicht abgeschlossen werden. Bitte öffne die Web-App direkt in Chrome und erlaube Popups sowie Cookies.';
  }
  if (msg) return msg;
  return 'Google-Anmeldung fehlgeschlagen. Bitte erneut versuchen.';
}

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (user: User | null) => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.(user);
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.(null);
    }
  });
};

export const googleSignIn = async (): Promise<{
  user: User;
  accessToken: string;
} | null> => {
  if (isEmbeddedApkHost()) {
    throw new Error(
      'Google erlaubt keine direkte Anmeldung innerhalb einer lokalen APK-WebView. Bitte öffne den Scanner im Chrome-Browser, um dich mit Google Docs zu verbinden.'
    );
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('Keine Internetverbindung für die Google-Anmeldung.');
  }

  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        'Kein Google Access-Token erhalten. Bitte erlaube bei der Anmeldung den Zugriff auf Google Docs.'
      );
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = (): string | null => cachedAccessToken;

export const clearAccessToken = (): void => {
  cachedAccessToken = null;
};

export const logout = async () => {
  await auth.signOut();
  cachedAccessToken = null;
};
