import { initializeApp, type FirebaseApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence,
  type User,
  type Auth,
} from "firebase/auth";
import {
  getFirestore,
  collection,
  addDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  deleteDoc,
  doc,
  serverTimestamp,
  type Firestore,
} from "firebase/firestore";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const isConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;

// A reCAPTCHA Enterprise site key. It is public by design, not a secret.
const recaptchaSiteKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY?.trim();

/** Set only when AI calls can be protected by App Check. */
let aiApp: FirebaseApp | null = null;

if (isConfigured) {
  app = initializeApp(firebaseConfig);
  // AI calls go through Firebase AI Logic, so no Gemini key is shipped to the
  // browser. App Check makes sure the calls come from this site.
  if (recaptchaSiteKey && typeof window !== "undefined") {
    initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(recaptchaSiteKey),
      isTokenAutoRefreshEnabled: true,
    });
    aiApp = app;
  }
  auth = getAuth(app);
  db = getFirestore(app);
  if (auth) {
    setPersistence(auth, browserLocalPersistence).catch((err) => {
      console.warn("Could not set auth persistence:", err);
    });
  }
}

const googleProvider = new GoogleAuthProvider();
// Always show the account chooser, so a wrong account can be swapped.
googleProvider.setCustomParameters({ prompt: "select_account" });

export const signInWithGoogle = () => {
  if (!auth) throw new Error("Firebase not configured");
  return signInWithPopup(auth, googleProvider);
};
export const loginWithEmail = (email: string, password: string) => {
  if (!auth) throw new Error("Firebase not configured");
  return signInWithEmailAndPassword(auth, email, password);
};
export const signUpWithEmail = (email: string, password: string) => {
  if (!auth) throw new Error("Firebase not configured");
  return createUserWithEmailAndPassword(auth, email, password);
};
export const logout = () => {
  if (!auth) throw new Error("Firebase not configured");
  return signOut(auth);
};

// ─── Firestore: Outfit History ──────────────────────────────────
export interface OutfitSuggestion {
  itemType: string;
  colorName: string;
  colorHex: string;
}

export interface OutfitRecord {
  id?: string;
  userId: string;
  clothType: string;
  detectedColor: string;
  detectedColorHex: string;
  gender: string;
  suggestions: OutfitSuggestion[];
  usedAi: boolean;
  createdAt: any;
  /** Downscaled JPEG data URL of the uploaded photo. Optional: older records
   *  predate this field, and thumbnailing can fail on tainted canvases. */
  thumbnail?: string;
  /** The suggestion the user actually clicked before saving, if any. */
  selectedItem?: OutfitSuggestion;
}

export const saveOutfit = async (data: Omit<OutfitRecord, "id" | "createdAt">) => {
  if (!db) throw new Error("Firebase not configured");
  // Firestore rejects undefined values, and thumbnail/selectedItem are optional.
  const payload = Object.fromEntries(
    Object.entries(data).filter(([, value]) => value !== undefined)
  );
  return addDoc(collection(db, "outfits"), {
    ...payload,
    createdAt: serverTimestamp(),
  });
};

export const subscribeToOutfits = (
  userId: string,
  callback: (outfits: OutfitRecord[]) => void
) => {
  if (!db) return () => {};
  const q = query(
    collection(db, "outfits"),
    where("userId", "==", userId),
    orderBy("createdAt", "desc")
  );
  return onSnapshot(q, (snapshot) => {
    const outfits = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as OutfitRecord));
    callback(outfits);
  }, (error) => {
    // failed-precondition means the composite index for
    // (userId ==, createdAt desc) is missing. Without calling it out, the
    // empty callback below renders as a normal "no saved outfits" state.
    if ((error as { code?: string }).code === "failed-precondition") {
      console.error(
        "Firestore needs a composite index for this query — saved outfits exist but cannot be listed.",
        "\nOpen the link in the error below to create it (takes a minute to build):\n",
        error
      );
    } else {
      console.error("Firestore subscription error:", error);
    }
    callback([]);
  });
};

export const deleteOutfit = async (outfitId: string) => {
  if (!db) throw new Error("Firebase not configured");
  return deleteDoc(doc(db, "outfits", outfitId));
};

export { auth, db, aiApp, isConfigured, onAuthStateChanged, type User };
