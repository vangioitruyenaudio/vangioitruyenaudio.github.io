/**
 * firebase-service.js - Kết nối Firebase Authentication & Firestore (CDN Modular SDK)
 * Không cần build tool. Tự động kiểm tra cấu hình trong config.js.
 */
const FirebaseService = (() => {
  const FB_VERSION = "10.14.1";
  const STORIES_COL = "stories";
  const USERS_COL = "users";

  let app = null;
  let auth = null;
  let db = null;
  let storage = null;
  let sdk = null;
  let initPromise = null;

  function isConfigured() {
    const cfg = window.APP_CONFIG?.FIREBASE_CONFIG;
    return Boolean(cfg && cfg.apiKey && cfg.projectId && !String(cfg.apiKey).includes("YOUR_"));
  }

  async function ensureInit() {
    if (!isConfigured()) {
      throw new Error("Chưa cấu hình FIREBASE_CONFIG trong file config.js.");
    }
    if (initPromise) return initPromise;

    initPromise = (async () => {
      const [appMod, authMod, fsMod, stMod] = await Promise.all([
        import(`https://www.gstatic.com/firebasejs/${FB_VERSION}/firebase-app.js`),
        import(`https://www.gstatic.com/firebasejs/${FB_VERSION}/firebase-auth.js`),
        import(`https://www.gstatic.com/firebasejs/${FB_VERSION}/firebase-firestore.js`),
        import(`https://www.gstatic.com/firebasejs/${FB_VERSION}/firebase-storage.js`),
      ]);

      sdk = { ...appMod, ...authMod, ...fsMod, ...stMod };
      app = appMod.getApps().length
        ? appMod.getApp()
        : appMod.initializeApp(window.APP_CONFIG.FIREBASE_CONFIG);
      auth = authMod.getAuth(app);
      db = fsMod.getFirestore(app);
      storage = stMod.getStorage(app);
      return { app, auth, db, storage, sdk };
    })();

    return initPromise;
  }

  function makeTransferCode(uid) {
    return "NAP" + String(uid || "").replace(/[^a-zA-Z0-9]/g, "").slice(0, 6).toUpperCase();
  }

  async function syncUserProfile(user) {
    if (!user) return null;
    await ensureInit();
    const ref = sdk.doc(db, USERS_COL, user.uid);
    const snap = await sdk.getDoc(ref);
    const isAdmin =
      (window.APP_CONFIG?.ADMIN_EMAIL || "").trim().toLowerCase() ===
      (user.email || "").trim().toLowerCase();
    const code = makeTransferCode(user.uid);

    if (!snap.exists()) {
      const profile = {
        uid: user.uid,
        email: (user.email || "").toLowerCase(),
        displayName: user.displayName || user.email?.split("@")[0] || "Thành viên",
        transferCode: code,
        isVip: false,
        balance: 0,
        vipUntil: null,
        createdAt: Date.now(),
      };
      await sdk.setDoc(ref, profile);
      return { ...profile, isVip: isAdmin ? true : false, isAdmin };
    }
    const data = snap.data();
    if (!data.transferCode) {
      await sdk.setDoc(ref, { transferCode: code }, { merge: true }).catch(() => {});
    }
    const notExpired = !data.vipUntil || data.vipUntil > Date.now();
    return {
      ...data,
      transferCode: data.transferCode || code,
      balance: Number(data.balance) || 0,
      isVip: isAdmin ? true : Boolean(data.isVip) && notExpired,
      isAdmin,
    };
  }

  async function getAllUsersAdmin() {
    await ensureInit();
    const snap = await sdk.getDocs(sdk.collection(db, USERS_COL));
    const list = [];
    snap.forEach((d) => list.push({ uid: d.id, ...d.data() }));
    return list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  async function setUserVipAdmin(uid, isVip) {
    await ensureInit();
    await sdk.setDoc(
      sdk.doc(db, USERS_COL, uid),
      { isVip: Boolean(isVip), vipUpdatedAt: Date.now() },
      { merge: true }
    );
  }

  async function addUserBalanceAdmin(uid, amount) {
    await ensureInit();
    await sdk.updateDoc(sdk.doc(db, USERS_COL, uid), {
      balance: sdk.increment(Number(amount) || 0),
    });
  }

  async function purchaseVipWithBalance(uid, price, days) {
    await ensureInit();
    const ref = sdk.doc(db, USERS_COL, uid);
    const snap = await sdk.getDoc(ref);
    if (!snap.exists()) throw new Error("Không tìm thấy tài khoản.");
    const curBal = Number(snap.data().balance) || 0;
    if (curBal < price) throw new Error("Số dư ví không đủ để mua gói này.");

    const now = Date.now();
    const baseTime = snap.data().vipUntil && snap.data().vipUntil > now ? snap.data().vipUntil : now;
    const vipUntil = baseTime + days * 24 * 60 * 60 * 1000;

    await sdk.updateDoc(ref, {
      balance: curBal - price,
      isVip: true,
      vipUntil,
      vipUpdatedAt: now,
    });
    return { ...snap.data(), balance: curBal - price, isVip: true, vipUntil };
  }

  async function loginUser(email, password) {
    await ensureInit();
    const cred = await sdk.signInWithEmailAndPassword(auth, email.trim(), password);
    return cred.user;
  }

  async function registerUser(email, password, displayName) {
    await ensureInit();
    const cred = await sdk.createUserWithEmailAndPassword(auth, email.trim(), password);
    if (displayName && typeof sdk.updateProfile === "function") {
      await sdk.updateProfile(cred.user, { displayName: displayName.trim() });
    }
    return cred.user;
  }

  async function loginWithGoogle() {
    await ensureInit();
    const provider = new sdk.GoogleAuthProvider();
    const cred = await sdk.signInWithPopup(auth, provider);
    return cred.user;
  }

  async function resetPassword(email) {
    await ensureInit();
    await sdk.sendPasswordResetEmail(auth, email.trim());
  }

  async function onUserAuthChanged(callback) {
    await ensureInit();
    return sdk.onAuthStateChanged(auth, callback);
  }

  async function loginAdmin(email, password) {
    await ensureInit();
    const cred = await sdk.signInWithEmailAndPassword(auth, email.trim(), password);
    const allowedEmail = (window.APP_CONFIG?.ADMIN_EMAIL || "").trim().toLowerCase();
    if (allowedEmail && cred.user.email?.toLowerCase() !== allowedEmail) {
      await sdk.signOut(auth);
      throw new Error("Tài khoản này không có quyền quản trị (Admin).");
    }
    return cred.user;
  }

  async function logoutAdmin() {
    await ensureInit();
    await sdk.signOut(auth);
  }

  async function onAuthChanged(callback) {
    await ensureInit();
    return sdk.onAuthStateChanged(auth, (user) => {
      const allowedEmail = (window.APP_CONFIG?.ADMIN_EMAIL || "").trim().toLowerCase();
      if (user && allowedEmail && user.email?.toLowerCase() !== allowedEmail) {
        sdk.signOut(auth);
        callback(null);
        return;
      }
      callback(user);
    });
  }

  async function getPublicStories() {
    await ensureInit();
    const q = sdk.query(
      sdk.collection(db, STORIES_COL),
      sdk.orderBy("updatedAt", "desc")
    );
    const snap = await sdk.getDocs(q);
    const list = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      if (data.hidden !== true) {
        list.push({ id: docSnap.id, ...data });
      }
    });
    return list;
  }

  async function getAllStoriesAdmin() {
    await ensureInit();
    const q = sdk.query(
      sdk.collection(db, STORIES_COL),
      sdk.orderBy("updatedAt", "desc")
    );
    const snap = await sdk.getDocs(q);
    const list = [];
    snap.forEach((docSnap) => {
      list.push({ id: docSnap.id, ...docSnap.data() });
    });
    return list;
  }

  async function saveStory(story) {
    await ensureInit();
    const id = story.id || `story-${Date.now()}`;
    const ref = sdk.doc(db, STORIES_COL, id);
    const payload = {
      title: story.title || "Chưa đặt tên",
      author: story.author || "Đang cập nhật",
      translator: story.translator || "",
      status: story.status || "Đang ra",
      sourceType: story.sourceType || (story.playlistId ? "youtube" : "mp3"),
      cover: story.cover || "",
      genres: Array.isArray(story.genres) ? story.genres : [],
      group: story.group || "Khác",
      description: story.description || "",
      playlistId: story.playlistId || "",
      hidden: Boolean(story.hidden),
      views: Number(story.views) || 0,
      publishedAt: story.publishedAt || new Date().toLocaleDateString("vi-VN"),
      episodes: Array.isArray(story.episodes) ? story.episodes : [],
      updatedAt: Date.now(),
    };
    await sdk.setDoc(ref, payload, { merge: true });
    return { id, ...payload };
  }

  async function deleteStory(storyId) {
    await ensureInit();
    await sdk.deleteDoc(sdk.doc(db, STORIES_COL, storyId));
  }

  async function incrementViews(storyId) {
    if (!isConfigured() || !storyId) return;
    try {
      await ensureInit();
      const ref = sdk.doc(db, STORIES_COL, storyId);
      await sdk.updateDoc(ref, { views: sdk.increment(1) });
    } catch {
      // Bỏ qua nếu Firestore rules không cho phép tăng views từ khách
    }
  }

  async function uploadMp3File(storyId, file, onProgress) {
    await ensureInit();
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `mp3/${storyId}/${Date.now()}_${safeName}`;
    const storageRef = sdk.ref(storage, path);
    const task = sdk.uploadBytesResumable(storageRef, file);

    return new Promise((resolve, reject) => {
      task.on(
        "state_changed",
        (snap) => {
          if (typeof onProgress === "function" && snap.totalBytes > 0) {
            onProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
          }
        },
        (err) => reject(err),
        async () => {
          const url = await sdk.getDownloadURL(task.snapshot.ref);
          resolve(url);
        }
      );
    });
  }

  async function uploadCoverFile(storyId, file) {
    await ensureInit();
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `covers/${storyId}/${Date.now()}_${safeName}`;
    const storageRef = sdk.ref(storage, path);
    await sdk.uploadBytesResumable(storageRef, file);
    return sdk.getDownloadURL(storageRef);
  }

  return {
    isConfigured,
    ensureInit,
    syncUserProfile,
    getAllUsersAdmin,
    setUserVipAdmin,
    addUserBalanceAdmin,
    purchaseVipWithBalance,
    loginUser,
    registerUser,
    loginWithGoogle,
    resetPassword,
    onUserAuthChanged,
    loginAdmin,
    logoutAdmin,
    onAuthChanged,
    getPublicStories,
    getAllStoriesAdmin,
    saveStory,
    deleteStory,
    incrementViews,
    uploadMp3File,
    uploadCoverFile,
  };
})();
