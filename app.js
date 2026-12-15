/**
 * app.js - Điều hướng, render giao diện Trang người nghe (Giai đoạn 1)
 */
(() => {
  const THEME_KEY = "audio_theme";
  const baseStories = typeof SAMPLE_STORIES !== "undefined" ? SAMPLE_STORIES : [];
  let stories = [...baseStories];
  const viewedInSession = new Set();

  const state = {
    view: "list", // "list" | "detail"
    navTab: "home", // "home" | "library" | "genres" | "ranking"
    activeGroup: "Tất cả",
    activeGenre: null,
    selectedStoryId: stories[0]?.id || null,
    isSeeking: false,
    searchQuery: "",
    searchGroup: "",
    searchGenre: "",
    searchStatus: "",
    searchSort: "newest",
  };

  // DOM Elements
  const mainContent = document.getElementById("mainContent");
  const groupTabsEl = document.getElementById("groupTabs");
  const drawerBackdrop = document.getElementById("drawerBackdrop");
  const drawerPanel = document.getElementById("drawerPanel");
  const menuOpenBtn = document.getElementById("menuOpenBtn");
  const menuCloseBtn = document.getElementById("menuCloseBtn");
  const brandHomeBtn = document.getElementById("brandHomeBtn");
  const drawerNav = document.getElementById("drawerNav");
  const themeToggle = document.getElementById("themeToggle");
  // Header Wallet & Account DOM
  const headerWalletBtn = document.getElementById("headerWalletBtn");
  const headerBalanceText = document.getElementById("headerBalanceText");
  const headerTopupBtn = document.getElementById("headerTopupBtn");
  const headerAccountBtn = document.getElementById("headerAccountBtn");
  const btnJumpToTime = document.getElementById("btnJumpToTime");

  const toastEl = document.getElementById("toast");
  // Auth DOM
  const drawerAuthBox = document.getElementById("drawerAuthBox");
  const authModalBackdrop = document.getElementById("authModalBackdrop");
  const closeAuthModalBtn = document.getElementById("closeAuthModalBtn");
  const authModalTitle = document.getElementById("authModalTitle");
  const authModalSub = document.getElementById("authModalSub");
  const authForm = document.getElementById("authForm");
  const authNameGroup = document.getElementById("authNameGroup");
  const authNameInput = document.getElementById("authNameInput");
  const authEmailInput = document.getElementById("authEmailInput");
  const authPassInput = document.getElementById("authPassInput");
  const authTogglePassBtn = document.getElementById("authTogglePassBtn");
  const authForgotBtn = document.getElementById("authForgotBtn");
  const authSubmitBtn = document.getElementById("authSubmitBtn");
  const authGoogleBtn = document.getElementById("authGoogleBtn");
  const authSwitchText = document.getElementById("authSwitchText");
  const authSwitchBtn = document.getElementById("authSwitchBtn");

  let authMode = "login"; // "login" | "register"
  let currentUser = null;
  let currentUserProfile = null;

  // VIP & Topup Modal DOM
  const openVipMenuBtn = document.getElementById("openVipMenuBtn");
  const vipModalBackdrop = document.getElementById("vipModalBackdrop");
  const closeVipModalBtn = document.getElementById("closeVipModalBtn");
  const vipPlansGrid = document.getElementById("vipPlansGrid");
  const vipExactDays = document.getElementById("vipExactDays");
  const vipBalanceVal = document.getElementById("vipBalanceVal");
  const vipSelectedPriceLabel = document.getElementById("vipSelectedPriceLabel");
  const vipBalanceWarn = document.getElementById("vipBalanceWarn");
  const openTopupBtn = document.getElementById("openTopupBtn");
  const vipActionBtn = document.getElementById("vipActionBtn");

  const topupModalBackdrop = document.getElementById("topupModalBackdrop");
  const closeTopupModalBtn = document.getElementById("closeTopupModalBtn");
  const topupMemoCode = document.getElementById("topupMemoCode");
  const copyTopupMemoBtn = document.getElementById("copyTopupMemoBtn");

  let selectedVipPlan = { days: 30, price: 30000, label: "1 tháng" };

  // Player DOM
  const appShell = document.querySelector(".app-shell");
  const stickyPlayer = document.getElementById("stickyPlayer");
  const playerThumb = document.getElementById("playerThumb");
  const playerStoryTitle = document.getElementById("playerStoryTitle");
  const playerEpTitle = document.getElementById("playerEpTitle");
  const sleepBadge = document.getElementById("sleepBadge");
  const curTimeLabel = document.getElementById("curTimeLabel");
  const durTimeLabel = document.getElementById("durTimeLabel");
  const seekSlider = document.getElementById("seekSlider");
  const playIcon = document.getElementById("playIcon");
  const pauseIcon = document.getElementById("pauseIcon");
  const speedSelect = document.getElementById("speedSelect");
  const sleepSelect = document.getElementById("sleepSelect");
  const volumeSlider = document.getElementById("volumeSlider");

  let toastTimer = null;

  async function init() {
    initTheme();
    initPlayer();
    bindEvents();
    renderGroupTabs();
    render();

    // Đọc truyện từ Firebase Firestore nếu đã cấu hình
    if (typeof FirebaseService !== "undefined" && FirebaseService.isConfigured()) {
      FirebaseService.onUserAuthChanged(async (user) => {
        currentUser = user;
        currentUserProfile = user ? await FirebaseService.syncUserProfile(user).catch(() => null) : null;
        renderDrawerAuth(user, currentUserProfile);
      }).catch(() => {});

      try {
        const fbStories = await FirebaseService.getPublicStories();
        if (fbStories.length > 0) {
          stories = fbStories;
          state.selectedStoryId = stories[0].id;
          renderGroupTabs();
          render();
        }
      } catch (err) {
        console.warn("Không thể tải Firestore, dùng dữ liệu mẫu:", err);
      }
    }
  }

  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY) || "dark";
    const isDark = saved === "dark";
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
    themeToggle.checked = isDark;
  }

  function initPlayer() {
    const savedSpeed = localStorage.getItem("audio_speed") || "1";
    speedSelect.value = savedSpeed;

    const savedVol = localStorage.getItem("audio_volume");
    if (savedVol !== null) {
      volumeSlider.value = savedVol;
    }

    AudioPlayer.init({
      onTrackChange: (story, ep) => {
        stickyPlayer.style.display = "block";
        appShell.classList.add("has-player");
        playerThumb.src = story.cover;
        playerStoryTitle.textContent = story.title;
        playerEpTitle.textContent = ep.title;
        durTimeLabel.textContent = ep.duration || AudioPlayer.formatTime(ep.durationSec);
        if (state.view === "detail") {
          renderStoryDetail();
        }
      },
      onPlayStateChange: (playing) => {
        playIcon.style.display = playing ? "none" : "block";
        pauseIcon.style.display = playing ? "block" : "none";
      },
      onProgress: (cur, dur) => {
        if (state.isSeeking) return;
        const safeDur = dur > 0 ? dur : 1;
        curTimeLabel.textContent = AudioPlayer.formatTime(cur);
        durTimeLabel.textContent = AudioPlayer.formatTime(dur);
        seekSlider.max = Math.floor(safeDur);
        seekSlider.value = Math.floor(cur);
      },
      onSleepUpdate: (label) => {
        if (label) {
          sleepBadge.textContent = `⏱ ${label}`;
          sleepBadge.style.display = "inline-block";
        } else {
          sleepBadge.style.display = "none";
          sleepSelect.value = "off";
        }
      },
      onToast: showToast,
      canPlayEpisode: (ep) => {
        if (!ep?.isVip) return true;
        return Boolean(currentUserProfile?.isVip);
      },
      onVipBlocked: () => {
        openVipModal("Tập này dành riêng cho Hội viên VIP.");
      },
    });
  }

  function bindEvents() {
    menuOpenBtn.addEventListener("click", () => toggleDrawer(true));
    menuCloseBtn.addEventListener("click", () => toggleDrawer(false));
    drawerBackdrop.addEventListener("click", () => toggleDrawer(false));

    brandHomeBtn.addEventListener("click", () => {
      state.navTab = "home";
      state.view = "list";
      state.activeGroup = "Tất cả";
      updateNavHighlight();
      renderGroupTabs();
      render();
    });

    drawerNav.addEventListener("click", (e) => {
      const btn = e.target.closest(".drawer-link");
      if (!btn) return;
      state.navTab = btn.dataset.nav;
      state.view = "list";
      if (state.navTab !== "genres") state.activeGenre = null;
      updateNavHighlight();
      toggleDrawer(false);
      renderGroupTabs();
      render();
    });

    themeToggle.addEventListener("change", () => {
      const isDark = themeToggle.checked;
      document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
      localStorage.setItem(THEME_KEY, isDark ? "dark" : "light");
    });

    // Player controls
    document.getElementById("btnPlayPause").addEventListener("click", () => AudioPlayer.togglePlay());
    document.getElementById("btnBack20").addEventListener("click", () => AudioPlayer.seekBy(-20));
    document.getElementById("btnBack10").addEventListener("click", () => AudioPlayer.seekBy(-10));
    document.getElementById("btnFwd10").addEventListener("click", () => AudioPlayer.seekBy(10));
    document.getElementById("btnFwd20").addEventListener("click", () => AudioPlayer.seekBy(20));
    document.getElementById("btnPrevEp").addEventListener("click", () => AudioPlayer.playPrev());
    document.getElementById("btnNextEp").addEventListener("click", () => AudioPlayer.playNext(false));

    seekSlider.addEventListener("input", () => {
      state.isSeeking = true;
      curTimeLabel.textContent = AudioPlayer.formatTime(seekSlider.value);
    });
    seekSlider.addEventListener("change", () => {
      state.isSeeking = false;
      AudioPlayer.seekTo(Number(seekSlider.value));
    });

    speedSelect.addEventListener("change", () => {
      AudioPlayer.setSpeed(speedSelect.value);
      showToast(`Tốc độ phát: ${speedSelect.value}x`);
    });

    sleepSelect.addEventListener("change", () => {
      AudioPlayer.setSleepTimer(sleepSelect.value);
    });

    volumeSlider.addEventListener("input", () => {
      AudioPlayer.setVolume(volumeSlider.value);
    });

    btnJumpToTime?.addEventListener("click", () => {
      const curState = AudioPlayer.getState();
      if (!curState.story) {
        showToast("Hãy chọn một tập truyện để nghe trước.");
        return;
      }
      const input = prompt("Nhập mốc thời gian muốn tua đến (VD: 15:30 hoặc 01:10:00 hoặc số phút):");
      if (!input) return;
      const parts = input.trim().split(":").map(Number);
      let sec = 0;
      if (parts.some((n) => Number.isNaN(n) || n < 0)) {
        showToast("Định dạng thời gian chưa đúng.");
        return;
      }
      if (parts.length === 1) sec = parts[0] * 60;
      else if (parts.length === 2) sec = parts[0] * 60 + parts[1];
      else if (parts.length === 3) sec = parts[0] * 3600 + parts[1] * 60 + parts[2];
      AudioPlayer.seekTo(sec);
      showToast(`Đã tua đến ${AudioPlayer.formatTime(sec)}`);
    });

    headerWalletBtn?.addEventListener("click", () => openVipModal());
    headerTopupBtn?.addEventListener("click", () => {
      if (!currentUser) {
        setAuthMode("login");
        authModalBackdrop.classList.add("open");
        showToast("Hãy đăng nhập để lấy mã chuyển khoản nạp tiền.");
        return;
      }
      topupMemoCode.textContent =
        currentUserProfile?.transferCode || `NAP${currentUser.uid.slice(0, 6).toUpperCase()}`;
      topupModalBackdrop.classList.add("open");
    });
    headerAccountBtn?.addEventListener("click", () => {
      if (!currentUser) {
        setAuthMode("login");
        authModalBackdrop.classList.add("open");
      } else {
        openVipModal();
      }
    });

    // Auth modal events
    renderDrawerAuth(null, null);
    openVipMenuBtn?.addEventListener("click", () => {
      toggleDrawer(false);
      openVipModal();
    });
    closeVipModalBtn?.addEventListener("click", () => vipModalBackdrop.classList.remove("open"));
    vipModalBackdrop?.addEventListener("click", (e) => {
      if (e.target === vipModalBackdrop) vipModalBackdrop.classList.remove("open");
    });
    vipPlansGrid?.addEventListener("click", (e) => {
      const card = e.target.closest(".vip-plan-card");
      if (!card) return;
      vipPlansGrid.querySelectorAll(".vip-plan-card").forEach((c) => c.classList.remove("active"));
      card.classList.add("active");
      selectedVipPlan = {
        days: Number(card.dataset.days),
        price: Number(card.dataset.price),
        label: card.dataset.label,
      };
      refreshVipModalState();
    });

    openTopupBtn?.addEventListener("click", () => {
      if (!currentUser) {
        vipModalBackdrop.classList.remove("open");
        setAuthMode("login");
        authModalBackdrop.classList.add("open");
        showToast("Hãy đăng nhập trước để lấy mã nội dung nạp tiền.");
        return;
      }
      vipModalBackdrop.classList.remove("open");
      topupMemoCode.textContent =
        currentUserProfile?.transferCode || `NAP${currentUser.uid.slice(0, 6).toUpperCase()}`;
      topupModalBackdrop.classList.add("open");
    });

    closeTopupModalBtn?.addEventListener("click", () => topupModalBackdrop.classList.remove("open"));
    topupModalBackdrop?.addEventListener("click", (e) => {
      if (e.target === topupModalBackdrop) topupModalBackdrop.classList.remove("open");
    });

    copyTopupMemoBtn?.addEventListener("click", async () => {
      const text = topupMemoCode.textContent || "";
      try {
        await navigator.clipboard.writeText(text);
        showToast("Đã sao chép nội dung chuyển khoản!");
      } catch {
        showToast("Nội dung: " + text);
      }
    });

    vipActionBtn?.addEventListener("click", async () => {
      if (!currentUser) {
        vipModalBackdrop.classList.remove("open");
        setAuthMode("login");
        authModalBackdrop.classList.add("open");
        return;
      }
      const bal = Number(currentUserProfile?.balance) || 0;
      if (bal < selectedVipPlan.price) {
        vipModalBackdrop.classList.remove("open");
        topupMemoCode.textContent =
          currentUserProfile?.transferCode || `NAP${currentUser.uid.slice(0, 6).toUpperCase()}`;
        topupModalBackdrop.classList.add("open");
        return;
      }
      vipActionBtn.disabled = true;
      vipActionBtn.textContent = "Đang xử lý...";
      try {
        currentUserProfile = await FirebaseService.purchaseVipWithBalance(
          currentUser.uid,
          selectedVipPlan.price,
          selectedVipPlan.days
        );
        renderDrawerAuth(currentUser, currentUserProfile);
        vipModalBackdrop.classList.remove("open");
        showToast(`Đã mở khóa Hội viên VIP (${selectedVipPlan.label}) thành công!`);
      } catch (err) {
        showToast(err.message || "Không thể đăng ký gói VIP.");
      } finally {
        vipActionBtn.disabled = false;
        refreshVipModalState();
      }
    });
    closeAuthModalBtn?.addEventListener("click", () => authModalBackdrop.classList.remove("open"));
    authModalBackdrop?.addEventListener("click", (e) => {
      if (e.target === authModalBackdrop) authModalBackdrop.classList.remove("open");
    });

    authTogglePassBtn?.addEventListener("click", () => {
      const isPass = authPassInput.type === "password";
      authPassInput.type = isPass ? "text" : "password";
    });

    authSwitchBtn?.addEventListener("click", () => {
      setAuthMode(authMode === "login" ? "register" : "login");
    });

    authForgotBtn?.addEventListener("click", async () => {
      const email = authEmailInput.value.trim();
      if (!email) {
        showToast("Hãy nhập Email của bạn trước rồi bấm Quên mật khẩu.");
        authEmailInput.focus();
        return;
      }
      try {
        await FirebaseService.resetPassword(email);
        showToast("Đã gửi email đặt lại mật khẩu. Hãy kiểm tra hộp thư!");
      } catch (err) {
        showToast(err.message || "Không thể gửi email đặt lại mật khẩu.");
      }
    });

    authGoogleBtn?.addEventListener("click", async () => {
      try {
        await FirebaseService.loginWithGoogle();
        authModalBackdrop.classList.remove("open");
        showToast("Đăng nhập Google thành công!");
      } catch (err) {
        showToast(err.message || "Không thể đăng nhập Google (hãy bật Google Auth trong Firebase).");
      }
    });

    authForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = authEmailInput.value.trim();
      const pass = authPassInput.value;
      const name = authNameInput.value.trim();

      authSubmitBtn.disabled = true;
      authSubmitBtn.textContent = authMode === "login" ? "Đang đăng nhập..." : "Đang đăng ký...";
      try {
        if (authMode === "login") {
          await FirebaseService.loginUser(email, pass);
          showToast("Đăng nhập thành công!");
        } else {
          await FirebaseService.registerUser(email, pass, name);
          showToast("Đăng ký tài khoản thành công!");
        }
        authModalBackdrop.classList.remove("open");
        authForm.reset();
      } catch (err) {
        showToast(err.message || "Lỗi xác thực tài khoản.");
      } finally {
        setAuthMode(authMode);
        authSubmitBtn.disabled = false;
      }
    });
  }

  function setAuthMode(mode) {
    authMode = mode;
    const isReg = mode === "register";
    authModalTitle.textContent = isReg ? "Đăng ký" : "Đăng nhập";
    authModalSub.textContent = isReg
      ? "Tạo tài khoản mới để lưu trải nghiệm nghe truyện!"
      : "Chào mừng bạn quay trở lại!";
    authNameGroup.style.display = isReg ? "block" : "none";
    authForgotBtn.style.display = isReg ? "none" : "inline-block";
    authSubmitBtn.textContent = isReg ? "Đăng ký tài khoản" : "→] Đăng nhập";
    authSwitchText.textContent = isReg ? "Đã có tài khoản?" : "Chưa có tài khoản?";
    authSwitchBtn.textContent = isReg ? "Đăng nhập ngay" : "Đăng ký ngay";
  }

  function openVipModal(customMsg) {
    if (customMsg) showToast(customMsg);
    refreshVipModalState();
    vipModalBackdrop.classList.add("open");
  }

  function refreshVipModalState() {
    const bal = Number(currentUserProfile?.balance) || 0;
    vipExactDays.textContent = `Thời hạn chính xác: ${selectedVipPlan.days} ngày`;
    vipSelectedPriceLabel.textContent = `${selectedVipPlan.price.toLocaleString("vi-VN")} đ`;
    vipBalanceVal.textContent = `${bal.toLocaleString("vi-VN")} đ`;

    if (!currentUser) {
      vipBalanceWarn.style.display = "block";
      vipBalanceWarn.textContent = "Bạn chưa đăng nhập. Hãy đăng nhập để kiểm tra số dư và kích hoạt VIP.";
      vipActionBtn.textContent = "Đăng nhập ngay";
    } else if (bal < selectedVipPlan.price) {
      vipBalanceWarn.style.display = "block";
      vipBalanceWarn.textContent = "Số dư ví không đủ để mua gói này.";
      vipActionBtn.textContent = "Nạp tiền ngay";
    } else {
      vipBalanceWarn.style.display = "none";
      vipActionBtn.textContent = "Xác nhận đăng ký";
    }
  }

  function renderDrawerAuth(user, profile) {
    if (headerBalanceText) {
      const bal = Number(profile?.balance) || 0;
      headerBalanceText.textContent = `${bal.toLocaleString("vi-VN")}đ`;
    }
    if (!drawerAuthBox) return;
    if (!user) {
      drawerAuthBox.innerHTML = `
        <button class="drawer-auth-btn" id="openAuthModalBtn" type="button">
          <span>👤</span> Đăng nhập / Đăng ký
        </button>`;
      document.getElementById("openAuthModalBtn")?.addEventListener("click", () => {
        toggleDrawer(false);
        setAuthMode("login");
        authModalBackdrop.classList.add("open");
      });
      return;
    }

    const displayName = user.displayName || user.email?.split("@")[0] || "Thành viên";
    const initial = displayName.charAt(0).toUpperCase();
    const vipTag = profile?.isVip ? `<span class="vip-crown-badge">👑 VIP</span>` : "";
    drawerAuthBox.innerHTML = `
      <div class="drawer-user-card">
        <div class="drawer-user-avatar">${escapeHtml(initial)}</div>
        <div class="drawer-user-info">
          <div class="drawer-user-name">${escapeHtml(displayName)} ${vipTag}</div>
          <div class="drawer-user-email">${escapeHtml(user.email || "")}</div>
        </div>
        <button class="drawer-logout-btn" id="drawerLogoutBtn" type="button">Thoát</button>
      </div>`;
    document.getElementById("drawerLogoutBtn")?.addEventListener("click", async () => {
      await FirebaseService.logoutAdmin();
      showToast("Đã đăng xuất.");
    });
  }

  function toggleDrawer(open) {
    drawerPanel.classList.toggle("open", open);
    drawerBackdrop.classList.toggle("open", open);
  }

  function updateNavHighlight() {
    drawerNav.querySelectorAll(".drawer-link").forEach((el) => {
      el.classList.toggle("active", el.dataset.nav === state.navTab);
    });
  }

  function parseStoryGroups(story) {
    if (!story?.group) return [];
    if (Array.isArray(story.group)) return story.group.map((g) => String(g).trim()).filter(Boolean);
    return String(story.group)
      .split(",")
      .map((g) => g.trim())
      .filter(Boolean);
  }

  function getGroups() {
    const groups = new Set(["Tất cả"]);
    stories.forEach((s) => {
      parseStoryGroups(s).forEach((g) => groups.add(g));
    });
    return Array.from(groups);
  }

  function renderGroupTabs() {
    const groups = getGroups();
    groupTabsEl.innerHTML = groups
      .map(
        (g) => `
        <button class="group-tab ${state.activeGroup === g ? "active" : ""}" data-group="${escapeHtml(g)}">
          ${escapeHtml(g)}
        </button>`
      )
      .join("");

    groupTabsEl.querySelectorAll(".group-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeGroup = btn.dataset.group;
        state.navTab = "home";
        state.view = "list";
        updateNavHighlight();
        renderGroupTabs();
        render();
      });
    });
  }

  function render() {
    if (state.view === "detail") {
      renderStoryDetail();
    } else {
      renderStoryList();
    }
  }

  function getDisplayGenres(story) {
    const rawGenres = (story?.genres || []).filter((g) => g && g !== "Audio YouTube");
    const groupTags = parseStoryGroups(story);
    const merged = Array.from(new Set([...rawGenres, ...groupTags]));
    return merged.length ? merged : story?.genres || [];
  }

  function getFilteredStories() {
    if (state.navTab === "library") {
      const recentIds = AudioPlayer.getRecentStoryIds();
      return recentIds
        .map((id) => stories.find((s) => s.id === id))
        .filter(Boolean);
    }

    if (state.navTab === "ranking") {
      return [...stories].sort((a, b) => (b.views || 0) - (a.views || 0));
    }

    if (state.navTab === "genres" && state.activeGenre) {
      return stories.filter((s) => getDisplayGenres(s).includes(state.activeGenre));
    }

    let result = [...stories];

    if (state.activeGroup && state.activeGroup !== "Tất cả") {
      result = result.filter((s) => parseStoryGroups(s).includes(state.activeGroup));
    }

    if (state.navTab === "home") {
      if (state.searchGroup) {
        result = result.filter((s) => parseStoryGroups(s).includes(state.searchGroup));
      }
      if (state.searchGenre) {
        result = result.filter((s) => getDisplayGenres(s).includes(state.searchGenre));
      }
      if (state.searchStatus) {
        result = result.filter((s) => (s.status || "Đang ra") === state.searchStatus);
      }
      if (state.searchQuery.trim()) {
        const q = state.searchQuery.trim().toLowerCase();
        result = result.filter(
          (s) =>
            (s.title || "").toLowerCase().includes(q) ||
            (s.author || "").toLowerCase().includes(q) ||
            (s.translator || "").toLowerCase().includes(q)
        );
      }
      if (state.searchSort === "views") {
        result.sort((a, b) => (b.views || 0) - (a.views || 0));
      }
    }

    return result;
  }

  function renderStoryList() {
    const list = getFilteredStories();
    const titles = {
      home: state.activeGroup === "Tất cả" ? "Truyện Audio Mới Nhất" : `Nhóm: ${state.activeGroup}`,
      library: "Thư viện đã nghe",
      genres: state.activeGenre ? `Thể loại: ${state.activeGenre}` : "Tất cả thể loại",
      ranking: "Bảng Xếp Hạng Lượt Nghe",
    };

    let homeExtraHtml = "";
    if (state.navTab === "home") {
      const topWeek = [...stories].sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 10);
      const allGroups = getGroups().filter((g) => g !== "Tất cả");
      const allGenres = Array.from(new Set(stories.flatMap((s) => getDisplayGenres(s))));

      homeExtraHtml = `
        <section class="top-week-section">
          <div class="top-week-head">
            <div class="top-week-title"><span style="color: var(--accent);">👑</span> Top View Tuần</div>
            <div class="top-week-arrows">
              <button type="button" class="circle-arrow-btn" id="topWeekPrevBtn" aria-label="Trước">‹</button>
              <button type="button" class="circle-arrow-btn" id="topWeekNextBtn" aria-label="Sau">›</button>
            </div>
          </div>
          <div class="top-week-scroll" id="topWeekScroll">
            ${topWeek
              .map(
                (s) => `
              <button type="button" class="top-week-card" data-story-id="${s.id}">
                <img src="${escapeHtml(s.cover)}" alt="${escapeHtml(s.title)}" class="top-week-cover" loading="lazy" />
                <div class="top-week-name">${escapeHtml(s.title)}</div>
                <div class="top-week-sub">${escapeHtml(s.author || s.translator || "")}</div>
              </button>`
              )
              .join("")}
          </div>
        </section>

        <section class="search-box-card">
          <div class="search-box-title"><span style="color: var(--accent);">🔍</span> Tìm kiếm truyện</div>
          <form class="search-filter-stack" id="homeSearchForm">
            <select class="search-select" id="searchGroupSelect">
              <option value="">Playlist / Tất cả nhóm</option>
              ${allGroups
                .map(
                  (g) =>
                    `<option value="${escapeHtml(g)}" ${state.searchGroup === g ? "selected" : ""}>${escapeHtml(g)}</option>`
                )
                .join("")}
            </select>
            <select class="search-select" id="searchGenreSelect">
              <option value="">Thể loại (Tất cả)</option>
              ${allGenres
                .map(
                  (g) =>
                    `<option value="${escapeHtml(g)}" ${state.searchGenre === g ? "selected" : ""}>${escapeHtml(g)}</option>`
                )
                .join("")}
            </select>
            <select class="search-select" id="searchStatusSelect">
              <option value="" ${!state.searchStatus ? "selected" : ""}>Tất cả trạng thái</option>
              <option value="Đang ra" ${state.searchStatus === "Đang ra" ? "selected" : ""}>Đang ra</option>
              <option value="Full" ${state.searchStatus === "Full" ? "selected" : ""}>Full</option>
            </select>
            <select class="search-select" id="searchSortSelect">
              <option value="views" ${state.searchSort === "views" ? "selected" : ""}>Theo lượt xem</option>
              <option value="newest" ${state.searchSort === "newest" ? "selected" : ""}>Mới cập nhật</option>
            </select>
            <div class="search-input-row">
              <input
                type="text"
                class="search-text-input"
                id="searchTextInput"
                value="${escapeHtml(state.searchQuery)}"
                placeholder="Nhập tên truyện, tác giả..."
              />
              <button type="submit" class="search-submit-btn">🔍 Tìm kiếm</button>
            </div>
          </form>
        </section>
      `;
    }

    let genreFilterHtml = "";
    if (state.navTab === "genres") {
      const allGenres = Array.from(new Set(stories.flatMap((s) => getDisplayGenres(s))));
      genreFilterHtml = `
        <div class="group-tabs" style="margin-bottom: 14px;">
          <button class="group-tab ${!state.activeGenre ? "active" : ""}" data-genre="">Tất cả</button>
          ${allGenres
            .map(
              (g) => `
            <button class="group-tab ${state.activeGenre === g ? "active" : ""}" data-genre="${escapeHtml(g)}">
              ${escapeHtml(g)}
            </button>`
            )
            .join("")}
        </div>
      `;
    }

    const playingState = AudioPlayer.getState();

    const cardsHtml = list.length
      ? list
          .map((story, idx) => {
            const isPlayingThis = playingState.story?.id === story.id;
            const rankPrefix = state.navTab === "ranking" ? `#${idx + 1} · ` : "";
            return `
            <button class="story-card ${isPlayingThis ? "is-playing" : ""}" data-story-id="${story.id}">
              <img src="${escapeHtml(story.cover)}" alt="${escapeHtml(story.title)}" class="story-card-cover" loading="lazy" />
              <div class="story-card-body">
                <div>
                  <div class="story-card-title">${rankPrefix}${escapeHtml(story.title)}</div>
                  <div class="story-card-author">✍️ ${escapeHtml(story.author)}</div>
                  <div class="story-card-tags">
                    ${getDisplayGenres(story)
                      .map((g) => `<span class="genre-pill">${escapeHtml(g)}</span>`)
                      .join("")}
                  </div>
                </div>
                <div class="story-card-meta">
                  <span>🎧 ${story.episodes.length} tập</span>
                  <span>👁️ ${formatViews(story.views)}</span>
                  ${story.status ? `<span class="genre-pill">${escapeHtml(story.status)}</span>` : ""}
                </div>
              </div>
            </button>`;
          })
          .join("")
      : `<div class="empty-state">Chưa có truyện nào phù hợp.</div>`;

    mainContent.innerHTML = `
      ${homeExtraHtml}
      <div class="section-heading">
        <h2>${escapeHtml(titles[state.navTab] || "Danh sách truyện")}</h2>
        <span class="section-count">${list.length} truyện</span>
      </div>
      ${genreFilterHtml}
      <div class="story-grid">${cardsHtml}</div>
    `;

    const topWeekScroll = document.getElementById("topWeekScroll");
    document.getElementById("topWeekPrevBtn")?.addEventListener("click", () => {
      topWeekScroll?.scrollBy({ left: -240, behavior: "smooth" });
    });
    document.getElementById("topWeekNextBtn")?.addEventListener("click", () => {
      topWeekScroll?.scrollBy({ left: 240, behavior: "smooth" });
    });

    document.getElementById("homeSearchForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      state.searchGroup = document.getElementById("searchGroupSelect")?.value || "";
      state.searchGenre = document.getElementById("searchGenreSelect")?.value || "";
      state.searchStatus = document.getElementById("searchStatusSelect")?.value || "";
      state.searchSort = document.getElementById("searchSortSelect")?.value || "newest";
      state.searchQuery = document.getElementById("searchTextInput")?.value || "";
      renderStoryList();
    });

    mainContent.querySelectorAll("[data-genre]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeGenre = btn.dataset.genre || null;
        renderStoryList();
      });
    });

    mainContent.querySelectorAll("[data-story-id]").forEach((card) => {
      card.addEventListener("click", () => {
        state.selectedStoryId = card.dataset.storyId;
        state.view = "detail";
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });
  }

  function renderStoryDetail() {
    const story = stories.find((s) => s.id === state.selectedStoryId) || stories[0];
    if (!story) {
      mainContent.innerHTML = `<div class="empty-state">Không tìm thấy truyện.</div>`;
      return;
    }

    const playingState = AudioPlayer.getState();
    const activeEpId = playingState.episode?.id;

    const episodesHtml = story.episodes
      .map((ep, idx) => {
        const isCurrent = ep.id === activeEpId;
        const savedSec = AudioPlayer.getSavedPosition(ep);
        const resumeHtml =
          savedSec > 3
            ? `<span class="ep-resume-tag">• Nghe tiếp ${AudioPlayer.formatTime(savedSec)}</span>`
            : "";

        return `
        <button class="episode-item ${isCurrent ? "active" : ""}" data-ep-index="${idx}">
          <span class="ep-play-btn" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
              <path d="M8 5v14l11-7z" />
            </svg>
          </span>
          <div class="ep-info">
            <div class="ep-title">${escapeHtml(ep.title)}</div>
            <div class="ep-meta-row">
              <span>⏱ ${escapeHtml(ep.duration)}</span>
              <span class="ep-badge ${ep.isVip ? "vip" : "free"}">
                ${ep.isVip ? "Hội viên" : "Miễn phí"}
              </span>
              ${resumeHtml}
            </div>
          </div>
        </button>`;
      })
      .join("");

    const commentsHtml = SAMPLE_COMMENTS.map(
      (c) => `
      <div class="comment-item">
        <div class="comment-avatar">${escapeHtml(c.avatar)}</div>
        <div class="comment-body">
          <div class="comment-head">
            <span class="comment-author">${escapeHtml(c.user)}</span>
            <span class="comment-time">${escapeHtml(c.time)}</span>
          </div>
          <p class="comment-text">${escapeHtml(c.text)}</p>
        </div>
      </div>`
    ).join("");

    const isRealYtPlaylist =
      story.playlistId && !story.playlistId.startsWith("PL_SAMPLE_") && typeof YouTubeImporter !== "undefined";

    mainContent.innerHTML = `
      <div class="detail-topbar">
        <button class="back-btn" id="backToListBtn">← Tất cả truyện</button>
        <div style="display:flex;align-items:center;gap:8px;">
          ${
            isRealYtPlaylist
              ? `<button class="refresh-btn" id="refreshPlaylistBtn" type="button">🔄 Cập nhật</button>`
              : ""
          }
          <span class="section-count">${escapeHtml(story.group)}</span>
        </div>
      </div>

      <section class="detail-hero">
        <div class="detail-cover-wrap">
          <img src="${escapeHtml(story.cover)}" alt="${escapeHtml(story.title)}" class="detail-cover" />
        </div>
        <div class="detail-genres">
          ${getDisplayGenres(story).map((g) => `<span class="genre-pill">${escapeHtml(g)}</span>`).join("")}
        </div>
        <h1 class="detail-title">${escapeHtml(story.title)}</h1>

        <div class="detail-stats">
          <div class="stat-item">
            <span class="stat-label">Tác giả</span>
            <span class="stat-value">${escapeHtml(story.author || "Đang cập nhật")}</span>
          </div>
          ${
            story.translator
              ? `<div class="stat-item">
            <span class="stat-label">Dịch giả</span>
            <span class="stat-value">${escapeHtml(story.translator)}</span>
          </div>`
              : `<div class="stat-item">
            <span class="stat-label">Trạng thái</span>
            <span class="stat-value">${escapeHtml(story.status || "Đang ra")}</span>
          </div>`
          }
          <div class="stat-item">
            <span class="stat-label">Số tập</span>
            <span class="stat-value">${story.episodes.length} tập ${story.translator ? `(${escapeHtml(story.status || "Đang ra")})` : ""}</span>
          </div>
          <div class="stat-item">
            <span class="stat-label">Lượt xem</span>
            <span class="stat-value">${formatViews(story.views)}</span>
          </div>
          <div class="stat-item">
            <span class="stat-label">Ngày đăng</span>
            <span class="stat-value">${escapeHtml(story.publishedAt)}</span>
          </div>
          <div class="stat-item full">
            <span class="stat-label">Thể loại</span>
            <div class="stat-genres">
              ${getDisplayGenres(story)
                .map(
                  (g) =>
                    `<button type="button" class="genre-pill clickable" data-detail-genre="${escapeHtml(g)}">${escapeHtml(g)}</button>`
                )
                .join("")}
            </div>
          </div>
        </div>

        <p class="detail-desc">${escapeHtml(story.description)}</p>
      </section>

      <section class="episodes-section">
        <div class="section-heading">
          <h2>Danh sách tập</h2>
          <span class="section-count">${story.episodes.length} tập</span>
        </div>
        <div class="episode-list">${episodesHtml}</div>
      </section>

      <section class="comments-section">
        <div class="section-heading">
          <h2>Bình luận</h2>
          <span class="section-count">${SAMPLE_COMMENTS.length}</span>
        </div>
        <p class="comment-notice">Giao diện bình luận mẫu (tính năng gửi bình luận thật sẽ mở ở phiên bản sau).</p>
        <form class="comment-form" id="mockCommentForm">
          <input type="text" class="comment-input" placeholder="Viết cảm nhận của bạn..." />
          <button type="submit" class="comment-submit">Gửi</button>
        </form>
        <div class="comment-list">${commentsHtml}</div>
      </section>
    `;

    document.getElementById("backToListBtn").addEventListener("click", () => {
      state.view = "list";
      render();
    });

    const refreshBtn = document.getElementById("refreshPlaylistBtn");
    if (refreshBtn) {
      refreshBtn.addEventListener("click", async () => {
        refreshBtn.disabled = true;
        refreshBtn.textContent = "Đang cập nhật...";
        try {
          const updated = await YouTubeImporter.fetchPlaylist(story.playlistId, { forceRefresh: true });
          // Giữ lại thông tin tác giả/thể loại/nhóm/VIP nếu đã chỉnh trước đó
          const merged = {
            ...story,
            title: updated.title,
            cover: updated.cover || story.cover,
            episodes: updated.episodes.map((newEp) => {
              const oldEp = story.episodes.find((e) => e.videoId === newEp.videoId);
              return oldEp ? { ...newEp, title: oldEp.title, isVip: oldEp.isVip } : newEp;
            }),
            updatedAt: Date.now(),
          };
          saveImportedStory(merged);
          renderStoryDetail();
          showToast(`Đã cập nhật ${merged.episodes.length} tập mới nhất!`);
        } catch (err) {
          showToast(err.message || "Không thể cập nhật playlist.");
          refreshBtn.disabled = false;
          refreshBtn.textContent = "🔄 Cập nhật";
        }
      });
    }

    mainContent.querySelectorAll("[data-detail-genre]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.navTab = "genres";
        state.activeGenre = btn.dataset.detailGenre;
        state.view = "list";
        updateNavHighlight();
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

    mainContent.querySelectorAll(".episode-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        const epIdx = Number(btn.dataset.epIndex);
        AudioPlayer.loadEpisode(story, epIdx, true);
        if (!viewedInSession.has(story.id)) {
          viewedInSession.add(story.id);
          if (typeof FirebaseService !== "undefined") {
            FirebaseService.incrementViews(story.id);
          }
        }
        renderStoryDetail();
      });
    });

    document.getElementById("mockCommentForm").addEventListener("submit", (e) => {
      e.preventDefault();
      showToast("Tính năng bình luận sẽ hoạt động ở phiên bản sau!");
    });
  }

  function formatViews(num) {
    if (!num) return "0";
    if (num >= 1000000) return (num / 1000000).toFixed(1).replace(/\.0$/, "") + "M";
    if (num >= 1000) return (num / 1000).toFixed(1).replace(/\.0$/, "") + "K";
    return String(num);
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove("show");
    }, 2600);
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  document.addEventListener("DOMContentLoaded", init);
})();
