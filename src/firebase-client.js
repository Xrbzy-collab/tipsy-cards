import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  onAuthStateChanged
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  onSnapshot,
  serverTimestamp,
  runTransaction
} from 'firebase/firestore';
import QRCode from 'qrcode';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
const auth = getAuth(app);

const VALID_RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const VALID_TRACKING = new Set(['none', 'exclusive', 'consumable', 'cup']);
const VALID_THEMES = new Set(['default', 'lady', 'skill', 'shield', 'pass', 'chaos', 'king']);

const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write'
};

function handleFirestoreError(error, operationType, path) {
  const u = auth.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u ? u.uid : null,
      email: u ? u.email : null,
      emailVerified: u ? u.emailVerified : null,
      isAnonymous: u ? u.isAnonymous : null,
      tenantId: u ? u.tenantId : null,
      providerInfo:
        u && Array.isArray(u.providerData)
          ? u.providerData.map((p) => ({ providerId: p.providerId, email: p.email }))
          : []
    }
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function sanitizeRuleMap(rawRules) {
  const fallback =
    typeof window !== 'undefined' && window.TipsyRules ? window.TipsyRules.DEFAULT_RULES : {};
  const clean = {};
  for (const rank of VALID_RANKS) {
    const src = rawRules && typeof rawRules[rank] === 'object' ? rawRules[rank] : {};
    const fb = fallback[rank] || {
      rank,
      title: rank,
      icon: '🃏',
      tracking: 'none',
      theme: 'default',
      desc: '按规则执行'
    };
    const title = (typeof src.title === 'string' && src.title.trim() ? src.title.trim() : fb.title).slice(0, 12);
    const icon = (typeof src.icon === 'string' && src.icon.trim() ? src.icon.trim() : fb.icon).slice(0, 16);
    const tracking = VALID_TRACKING.has(src.tracking) ? src.tracking : fb.tracking;
    const theme = VALID_THEMES.has(src.theme) ? src.theme : fb.theme;
    const desc = (typeof src.desc === 'string' && src.desc.trim() ? src.desc.trim() : fb.desc).slice(0, 160);
    clean[rank] = { rank, title, icon, tracking, theme, desc };
  }
  return clean;
}

function parseRulesField(data) {
  if (data && typeof data.rulesJson === 'string') {
    try {
      const parsed = JSON.parse(data.rulesJson);
      if (parsed && typeof parsed === 'object') {
        return sanitizeRuleMap(parsed);
      }
    } catch (_) {
      // Fallback below
    }
  }
  if (data && data.rules && typeof data.rules === 'object') {
    return sanitizeRuleMap(data.rules);
  }
  return sanitizeRuleMap({});
}

function toMillis(ts) {
  if (!ts) return 0;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  if (typeof ts === 'number') return ts;
  return 0;
}

function normalizeDoc(snap) {
  const data = snap.data() || {};
  return {
    id: snap.id,
    ownerId: data.ownerId || '',
    ownerName: data.ownerName || '牌友',
    name: data.name || '未命名规则',
    summary: data.summary || '',
    rules: parseRulesField(data),
    isPublic: Boolean(data.isPublic),
    likesCount: typeof data.likesCount === 'number' ? data.likesCount : 0,
    likedBy: Array.isArray(data.likedBy) ? data.likedBy : [],
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt)
  };
}

function getDisplayName(user) {
  if (user && typeof user.displayName === 'string' && user.displayName.trim()) {
    return user.displayName.trim().slice(0, 40);
  }
  return '牌友';
}

function getStandaloneUrl() {
  try {
    const url = new URL(window.location.href);
    if (url.hostname === '127.0.0.1') {
      url.hostname = 'localhost';
    }
    return url.toString();
  } catch (_) {
    return window.location.href;
  }
}

async function signInWithGoogle() {
  const standaloneUrl = getStandaloneUrl();
  if (window.location.hostname === '127.0.0.1') {
    window.location.replace(standaloneUrl);
    return { ok: false, redirecting: true, standaloneUrl };
  }

  try {
    const result = await signInWithPopup(auth, new GoogleAuthProvider());
    return { ok: true, user: result.user };
  } catch (err) {
    const code = err && err.code ? err.code : 'auth/unknown';
    const inFrame = (() => {
      try {
        return window.self !== window.top;
      } catch (_) {
        return true;
      }
    })();
    const needsStandaloneTab =
      inFrame ||
      code === 'auth/popup-blocked' ||
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request' ||
      code === 'auth/unauthorized-domain';
    return {
      ok: false,
      errorCode: code,
      errorMessage: err && err.message ? err.message : String(err),
      needsStandaloneTab,
      standaloneUrl
    };
  }
}

async function signOut() {
  await firebaseSignOut(auth);
}

function onAuthChange(callback) {
  return onAuthStateChanged(auth, callback);
}

function subscribeMyRuleSets(uid, onData, onError) {
  if (!auth.currentUser || !uid) {
    return () => {};
  }
  const q = query(collection(db, 'ruleSets'), where('ownerId', '==', uid), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map(normalizeDoc).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onData(items);
    },
    (err) => {
      if (onError) onError(err);
      try {
        handleFirestoreError(err, OperationType.LIST, 'ruleSets');
      } catch (_) {
        // Logged via handleFirestoreError
      }
    }
  );
}

function subscribePlazaRuleSets(onData, onError) {
  if (!auth.currentUser) {
    return () => {};
  }
  const q = query(collection(db, 'ruleSets'), where('isPublic', '==', true), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map(normalizeDoc);
      onData(items);
    },
    (err) => {
      if (onError) onError(err);
      try {
        handleFirestoreError(err, OperationType.LIST, 'ruleSets');
      } catch (_) {
        // Logged via handleFirestoreError
      }
    }
  );
}

async function ensureSignedIn() {
  if (auth.currentUser) return { ok: true, user: auth.currentUser };
  return signInWithGoogle();
}

async function createRuleSet({ name, summary, rules, isPublic }) {
  const authRes = await ensureSignedIn();
  if (!authRes.ok) return authRes;
  const user = authRes.user;
  const cleanRules = sanitizeRuleMap(rules);
  const rulesJson = JSON.stringify(cleanRules);
  if (rulesJson.length < 20 || rulesJson.length > 6000) {
    throw new Error(JSON.stringify({ error: '规则内容过长，请精简后再保存（上限 6000 字符）' }));
  }
  const cleanName = (typeof name === 'string' && name.trim() ? name.trim() : '我的规则').slice(0, 24);
  const cleanSummary = (typeof summary === 'string' ? summary.trim() : '').slice(0, 120);
  const cleanOwnerName = getDisplayName(user);
  const payload = {
    ownerId: user.uid,
    ownerName: cleanOwnerName,
    name: cleanName,
    summary: cleanSummary,
    rulesJson,
    isPublic: Boolean(isPublic),
    likesCount: 0,
    likedBy: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };
  try {
    const ref = await addDoc(collection(db, 'ruleSets'), payload);
    const nowMs = Date.now();
    return {
      ok: true,
      id: ref.id,
      item: {
        id: ref.id,
        ownerId: user.uid,
        ownerName: cleanOwnerName,
        name: cleanName,
        summary: cleanSummary,
        rules: cleanRules,
        isPublic: Boolean(isPublic),
        likesCount: 0,
        likedBy: [],
        createdAtMs: nowMs,
        updatedAtMs: nowMs
      }
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'ruleSets');
  }
}

async function updateRuleSet(id, { name, summary, rules, isPublic }) {
  const authRes = await ensureSignedIn();
  if (!authRes.ok) return authRes;
  const user = authRes.user;
  const cleanRules = sanitizeRuleMap(rules);
  const rulesJson = JSON.stringify(cleanRules);
  if (rulesJson.length < 20 || rulesJson.length > 6000) {
    throw new Error(JSON.stringify({ error: '规则内容过长，请精简后再保存（上限 6000 字符）' }));
  }
  const patch = {
    ownerName: getDisplayName(user),
    name: (typeof name === 'string' && name.trim() ? name.trim() : '我的规则').slice(0, 24),
    summary: (typeof summary === 'string' ? summary.trim() : '').slice(0, 120),
    rulesJson,
    isPublic: Boolean(isPublic),
    updatedAt: serverTimestamp()
  };
  try {
    await updateDoc(doc(db, 'ruleSets', id), patch);
    return { ok: true, id, updatedAtMs: Date.now() };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'ruleSets/' + id);
  }
}

async function deleteRuleSet(id) {
  const authRes = await ensureSignedIn();
  if (!authRes.ok) return authRes;
  try {
    await deleteDoc(doc(db, 'ruleSets', id));
    return { ok: true, id };
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'ruleSets/' + id);
  }
}

async function toggleLikeRuleSet(ruleSet) {
  const authRes = await ensureSignedIn();
  if (!authRes.ok) return authRes;
  const user = authRes.user;
  const docRef = doc(db, 'ruleSets', ruleSet.id);
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(docRef);
      if (!snap.exists()) {
        return { ok: false, errorCode: 'not-found', errorMessage: '该规则已被删除' };
      }
      const data = snap.data() || {};
      if (data.isPublic !== true) {
        return { ok: false, errorCode: 'not-public', errorMessage: '该规则已设为私有' };
      }
      if (data.ownerId === user.uid) {
        return { ok: false, errorCode: 'self-like', errorMessage: '不能给自己的规则点赞哦' };
      }
      const currentList = Array.isArray(data.likedBy) ? data.likedBy : [];
      const uniqueSet = new Set(currentList);
      const alreadyLiked = uniqueSet.has(user.uid);
      if (alreadyLiked) {
        uniqueSet.delete(user.uid);
      } else {
        if (uniqueSet.size >= 500) {
          return { ok: false, errorCode: 'likes-full', errorMessage: '此规则点赞数已达上限' };
        }
        uniqueSet.add(user.uid);
      }
      const nextLikedBy = Array.from(uniqueSet);
      tx.update(docRef, {
        likedBy: nextLikedBy,
        likesCount: nextLikedBy.length
      });
      return { ok: true, liked: !alreadyLiked, likesCount: nextLikedBy.length };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'ruleSets/' + ruleSet.id);
  }
}

async function generateQrSvg(text) {
  return QRCode.toString(String(text), {
    type: 'svg',
    margin: 1,
    width: 196,
    color: {
      dark: '#171113',
      light: '#faf5ea'
    }
  });
}

async function getIdToken(forceRefresh) {
  if (!auth.currentUser) return null;
  return auth.currentUser.getIdToken(Boolean(forceRefresh));
}

window.TipsyFirebase = {
  OperationType,
  getCurrentUser: () => auth.currentUser,
  getIdToken,
  getStandaloneUrl,
  signInWithGoogle,
  signOut,
  onAuthChange,
  subscribeMyRuleSets,
  subscribePlazaRuleSets,
  createRuleSet,
  updateRuleSet,
  deleteRuleSet,
  toggleLikeRuleSet,
  generateQrSvg
};
