import { deleteApp, getApps, initializeApp } from 'firebase/app';
import { doc, getDoc, getFirestore, setDoc } from 'firebase/firestore';
import { FirebaseConfigData, StoreState } from '../types';

const SYNC_APP_NAME = 'bin-saeed-cloud-sync';

async function getFirestoreInstance(config: FirebaseConfigData) {
  if (!config.apiKey || !config.projectId) {
    throw new Error('يرجى إدخال مفاتيح Firebase (API Key و Project ID) على الأقل.');
  }

  const existing = getApps().find((a) => a.name === SYNC_APP_NAME);
  if (existing) {
    const existingOpts = existing.options as { apiKey?: string; projectId?: string };
    if (existingOpts.apiKey !== config.apiKey || existingOpts.projectId !== config.projectId) {
      await deleteApp(existing);
    } else {
      return getFirestore(existing);
    }
  }

  const app = initializeApp(
    {
      apiKey: config.apiKey.trim(),
      authDomain: config.authDomain.trim() || `${config.projectId.trim()}.firebaseapp.com`,
      projectId: config.projectId.trim(),
      storageBucket: config.storageBucket.trim(),
      messagingSenderId: config.messagingSenderId.trim(),
      appId: config.appId.trim(),
    },
    SYNC_APP_NAME,
  );

  return getFirestore(app);
}

export async function pushStateToFirebase(config: FirebaseConfigData, state: StoreState): Promise<string> {
  const db = await getFirestoreInstance(config);
  const collectionName = config.collectionPrefix.trim() || 'bin_saeed_erp';
  const docRef = doc(db, collectionName, 'master_snapshot');

  const syncedAt = new Date().toISOString();
  const payload = {
    ...state,
    settings: {
      ...state.settings,
      firebase: {
        ...state.settings.firebase,
        lastSyncedAt: syncedAt,
      },
    },
  };

  await setDoc(docRef, payload);
  return syncedAt;
}

export async function pullStateFromFirebase(config: FirebaseConfigData): Promise<StoreState | null> {
  const db = await getFirestoreInstance(config);
  const collectionName = config.collectionPrefix.trim() || 'bin_saeed_erp';
  const docRef = doc(db, collectionName, 'master_snapshot');
  const snap = await getDoc(docRef);
  if (!snap.exists()) {
    return null;
  }
  return snap.data() as StoreState;
}

export async function testFirebaseConnection(config: FirebaseConfigData): Promise<boolean> {
  const db = await getFirestoreInstance(config);
  const collectionName = config.collectionPrefix.trim() || 'bin_saeed_erp';
  const docRef = doc(db, collectionName, 'health_check');
  await setDoc(docRef, { checkedAt: new Date().toISOString() }, { merge: true });
  return true;
}
