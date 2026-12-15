/**
 * admin.js - Logic Trang quản trị Admin (Giai đoạn 3 + Nhập MP3)
 */
(() => {
  const PRESET_GENRES = [
    "Tiên Hiệp",
    "Huyền Huyễn",
    "Kiếm Hiệp",
    "Ngôn Tình",
    "Kinh Dị",
    "Đô Thị",
    "Trinh Thám",
  ];

  const DEFAULT_COVER =
    "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=600&q=80";

  let stories = [];
  let users = [];
  let editingStory = null;
  let pendingCoverFile = null;
  let toastTimer = null;

  // DOM
  const firebaseWarning = document.getElementById("firebaseWarning");
  const loginSection = document.getElementById("loginSection");
  const dashboardSection = document.getElementById("dashboardSection");
  const editorSection = document.getElementById("editorSection");
  const logoutBtn = document.getElementById("logoutBtn");
  const toastEl = document.getElementById("toast");

  const loginForm = document.getElementById("loginForm");
  const loginSubmitBtn = document.getElementById("loginSubmitBtn");
  const adminImportForm = document.getElementById("adminImportForm");
  const adminPlaylistUrl = document.getElementById("adminPlaylistUrl");
  const adminImportBtn = document.getElementById("adminImportBtn");
  const openNewMp3Btn = document.getElementById("openNewMp3Btn");
  const adminStoryList = document.getElementById("adminStoryList");
  const adminUsersList = document.getElementById("adminUsersList");
  const vipUserSearch = document.getElementById("vipUserSearch");
  const statTotalStories = document.getElementById("statTotalStories");
  const statTotalViews = document.getElementById("statTotalViews");

  // Editor DOM
  const editTitle = document.getElementById("editTitle");
  const editTranslator = document.getElementById("editTranslator");
  const editAuthor = document.getElementById("editAuthor");
  const editStatus = document.getElementById("editStatus");
  const editCover = document.getElementById("editCover");
  const editCoverFile = document.getElementById("editCoverFile");
  const editCoverPreview = document.getElementById("editCoverPreview");
  const editGroup = document.getElementById("editGroup");
  const groupDropdown = document.getElementById("groupDropdown");
  const editGenreChips = document.getElementById("editGenreChips");
  const editCustomGenres = document.getElementById("editCustomGenres");
  const editDesc = document.getElementById("editDesc");
  const editEpCount = document.getElementById("editEpCount");
  const editEpisodesList = document.getElementById("editEpisodesList");
  const mp3FilesInput = document.getElementById("mp3FilesInput");
  const mp3DirectUrlInput = document.getElementById("mp3DirectUrlInput");
  const addMp3UrlBtn = document.getElementById("addMp3UrlBtn");
  const saveStoryBtn = document.getElementById("saveStoryBtn");

  async function init() {
    bindEvents();

    if (!FirebaseService.isConfigured()) {
      firebaseWarning.style.display = "block";
      return;
    }

    try {
      await FirebaseService.onAuthChanged((user) => {
        if (user) {
          loginSection.style.display = "none";
          dashboardSection.style.display = "block";
          logoutBtn.style.display = "inline-block";
          loadStories();
          loadUsers();
        } else {
          loginSection.style.display = "block";
          dashboardSection.style.display = "none";
          editorSection.style.display = "none";
          logoutBtn.style.display = "none";
        }
      });
    } catch (err) {
      showToast(err.message || "Lỗi kết nối Firebase.");
    }
  }

  function bindEvents() {
    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!FirebaseService.isConfigured()) {
        showToast("Hãy cấu hình FIREBASE_CONFIG trong config.js trước.");
        return;
      }
      const email = document.getElementById("adminEmail").value;
      const pass = document.getElementById("adminPassword").value;
      loginSubmitBtn.disabled = true;
      loginSubmitBtn.textContent = "Đang đăng nhập...";
      try {
        await FirebaseService.loginAdmin(email, pass);
        showToast("Đăng nhập Admin thành công!");
      } catch (err) {
        showToast(err.message || "Sai email hoặc mật khẩu.");
      } finally {
        loginSubmitBtn.disabled = false;
        loginSubmitBtn.textContent = "Đăng nhập";
      }
    });

    logoutBtn.addEventListener("click", async () => {
      await FirebaseService.logoutAdmin();
      showToast("Đã đăng xuất.");
    });

    document.getElementById("refreshListBtn").addEventListener("click", loadStories);
    document.getElementById("refreshUsersBtn")?.addEventListener("click", loadUsers);
    vipUserSearch?.addEventListener("input", renderUsersList);

    document.getElementById("setAllFreeBtn")?.addEventListener("click", () => {
      if (!editingStory) return;
      editingStory.episodes.forEach((ep) => (ep.isVip = false));
      renderEditorEpisodes();
    });
    document.getElementById("setAllVipBtn")?.addEventListener("click", () => {
      if (!editingStory) return;
      editingStory.episodes.forEach((ep) => (ep.isVip = true));
      renderEditorEpisodes();
    });

    adminImportForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const url = adminPlaylistUrl.value.trim();
      if (!url) return;
      adminImportBtn.disabled = true;
      adminImportBtn.textContent = "Đang tải...";
      try {
        const imported = await YouTubeImporter.fetchPlaylist(url, { forceRefresh: true });
        adminPlaylistUrl.value = "";
        openEditor(imported, true);
        showToast(`Đã lấy ${imported.episodes.length} tập. Kiểm tra thông tin rồi bấm Lưu!`);
      } catch (err) {
        showToast(err.message || "Không thể lấy playlist YouTube.");
      } finally {
        adminImportBtn.disabled = false;
        adminImportBtn.textContent = "+ Lấy Playlist";
      }
    });

    openNewMp3Btn.addEventListener("click", () => {
      const newMp3Story = {
        id: `mp3-${Date.now()}`,
        title: "",
        author: "",
        translator: "",
        status: "Đang ra",
        sourceType: "mp3",
        cover: DEFAULT_COVER,
        genres: [],
        group: "",
        description: "",
        playlistId: "",
        hidden: false,
        views: 0,
        publishedAt: new Date().toLocaleDateString("vi-VN"),
        episodes: [],
      };
      openEditor(newMp3Story, true);
    });

    document.getElementById("closeEditorBtn").addEventListener("click", () => {
      editorSection.style.display = "none";
      dashboardSection.style.display = "block";
      editingStory = null;
      pendingCoverFile = null;
    });

    editCover.addEventListener("input", () => {
      pendingCoverFile = null;
      editCoverPreview.src = editCover.value.trim() || DEFAULT_COVER;
    });

    editCoverFile.addEventListener("change", () => {
      const file = editCoverFile.files?.[0];
      if (!file) return;
      pendingCoverFile = file;
      editCoverPreview.src = URL.createObjectURL(file);
    });

    editGenreChips.addEventListener("click", (e) => {
      const chip = e.target.closest(".chip-pick");
      if (chip) chip.classList.toggle("selected");
    });

    editGroup.addEventListener("focus", renderGroupDropdown);
    editGroup.addEventListener("click", renderGroupDropdown);
    editGroup.addEventListener("input", renderGroupDropdown);
    document.addEventListener("click", (e) => {
      if (e.target !== editGroup && !groupDropdown.contains(e.target)) {
        groupDropdown.style.display = "none";
      }
    });

    mp3FilesInput.addEventListener("change", handleMp3FilesPicked);
    addMp3UrlBtn.addEventListener("click", handleAddMp3Url);

    document.getElementById("storyEditorForm").addEventListener("submit", handleSaveStory);
  }

  function readAudioDuration(fileOrUrl) {
    return new Promise((resolve) => {
      const audio = new Audio();
      const isFile = fileOrUrl instanceof File;
      const src = isFile ? URL.createObjectURL(fileOrUrl) : fileOrUrl;
      audio.preload = "metadata";
      audio.src = src;

      const done = (sec) => {
        if (isFile) URL.revokeObjectURL(src);
        const total = Math.max(0, Math.floor(sec || 0));
        const h = Math.floor(total / 3600);
        const m = Math.floor((total % 3600) / 60);
        const s = total % 60;
        const duration =
          h > 0
            ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
            : `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
        resolve({ durationSec: total, duration });
      };

      audio.addEventListener("loadedmetadata", () => done(audio.duration), { once: true });
      audio.addEventListener("error", () => done(0), { once: true });
    });
  }

  async function handleMp3FilesPicked() {
    if (!editingStory) return;
    const files = Array.from(mp3FilesInput.files || []);
    if (!files.length) return;

    showToast(`Đang đọc ${files.length} file MP3...`);
    for (const file of files) {
      const { durationSec, duration } = await readAudioDuration(file);
      const cleanName = file.name.replace(/\.[^/.]+$/, "");
      editingStory.episodes.push({
        id: `ep-mp3-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: cleanName,
        duration,
        durationSec,
        isVip: false,
        audioUrl: "",
        _pendingFile: file,
        order: editingStory.episodes.length,
      });
    }
    mp3FilesInput.value = "";
    renderEditorEpisodes();
    showToast(`Đã thêm ${files.length} tập MP3 vào danh sách (sẽ tải lên khi bấm Lưu).`);
  }

  async function handleAddMp3Url() {
    if (!editingStory) return;
    const url = mp3DirectUrlInput.value.trim();
    if (!url) {
      showToast("Hãy dán link file MP3.");
      return;
    }
    const { durationSec, duration } = await readAudioDuration(url);
    const epNumber = editingStory.episodes.length + 1;
    editingStory.episodes.push({
      id: `ep-mp3-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: `Tập ${epNumber}`,
      duration,
      durationSec,
      isVip: false,
      audioUrl: url,
      order: editingStory.episodes.length,
    });
    mp3DirectUrlInput.value = "";
    renderEditorEpisodes();
    showToast("Đã thêm tập MP3 từ link!");
  }

  async function loadUsers() {
    if (!adminUsersList) return;
    adminUsersList.innerHTML = `<div class="empty-state">Đang tải danh sách thành viên...</div>`;
    try {
      users = await FirebaseService.getAllUsersAdmin();
      renderUsersList();
    } catch (err) {
      adminUsersList.innerHTML = `<div class="empty-state">Lỗi tải thành viên: ${escapeHtml(err.message)}</div>`;
    }
  }

  function renderUsersList() {
    if (!adminUsersList) return;
    const q = (vipUserSearch?.value || "").trim().toLowerCase();
    const list = q
      ? users.filter(
          (u) =>
            (u.email || "").toLowerCase().includes(q) ||
            (u.transferCode || "").toLowerCase().includes(q)
        )
      : users;

    if (!list.length) {
      adminUsersList.innerHTML = `<div class="empty-state">Chưa có thành viên nào đăng ký.</div>`;
      return;
    }

    adminUsersList.innerHTML = list
      .map(
        (u) => `
        <div class="admin-ep-row" style="margin-bottom: 8px;">
          <div class="admin-ep-controls">
            <div style="min-width: 0; flex: 1;">
              <div style="font-size: 13.5px; font-weight: 700;">${escapeHtml(u.displayName || "Thành viên")}</div>
              <div style="font-size: 12px; color: var(--text-muted); word-break: break-all;">${escapeHtml(u.email)}</div>
              <div style="font-size: 12px; color: var(--accent); font-weight: 700; margin-top: 2px;">
                Mã nạp: ${escapeHtml(u.transferCode || "NAP" + String(u.uid || "").slice(0, 6).toUpperCase())} · Số dư: ${(Number(u.balance) || 0).toLocaleString("vi-VN")} đ
              </div>
            </div>
            <div style="display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end;">
              <button type="button" class="mini-btn" data-add-bal="${u.uid}" data-amt="30000">+30K</button>
              <button type="button" class="mini-btn" data-add-bal="${u.uid}" data-amt="70000">+70K</button>
              <button type="button" class="vip-toggle-btn ${u.isVip ? "vip" : "free"}" data-toggle-user-vip="${u.uid}" data-cur="${u.isVip ? "1" : "0"}">
                ${u.isVip ? "👑 Đang VIP" : "Cấp VIP"}
              </button>
            </div>
          </div>
        </div>`
      )
      .join("");

    adminUsersList.querySelectorAll("[data-add-bal]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const uid = btn.dataset.addBal;
        const amt = Number(btn.dataset.amt);
        try {
          await FirebaseService.addUserBalanceAdmin(uid, amt);
          showToast(`Đã cộng ${amt.toLocaleString("vi-VN")} đ vào ví thành viên!`);
          loadUsers();
        } catch (err) {
          showToast(err.message || "Không thể cộng số dư.");
        }
      });
    });

    adminUsersList.querySelectorAll("[data-toggle-user-vip]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const uid = btn.dataset.toggleUserVip;
        const nextVip = btn.dataset.cur !== "1";
        try {
          await FirebaseService.setUserVipAdmin(uid, nextVip);
          showToast(nextVip ? "Đã cấp quyền Hội viên VIP!" : "Đã hủy quyền VIP.");
          loadUsers();
        } catch (err) {
          showToast(err.message || "Không thể cập nhật quyền VIP.");
        }
      });
    });
  }

  async function loadStories() {
    adminStoryList.innerHTML = `<div class="empty-state">Đang tải danh sách từ Firestore...</div>`;
    try {
      stories = await FirebaseService.getAllStoriesAdmin();
      renderDashboard();
    } catch (err) {
      adminStoryList.innerHTML = `<div class="empty-state">Lỗi tải dữ liệu: ${escapeHtml(err.message)}</div>`;
    }
  }

  function renderDashboard() {
    statTotalStories.textContent = stories.length;
    const totalViews = stories.reduce((sum, s) => sum + (Number(s.views) || 0), 0);
    statTotalViews.textContent = totalViews.toLocaleString("vi-VN");

    if (!stories.length) {
      adminStoryList.innerHTML = `<div class="empty-state">Chưa có bộ truyện nào trên Firebase. Hãy thêm bằng Playlist YouTube hoặc file MP3 ở trên!</div>`;
      return;
    }

    adminStoryList.innerHTML = stories
      .map(
        (s) => `
        <div class="admin-story-item ${s.hidden ? "is-hidden" : ""}">
          <div class="admin-story-top">
            <img src="${escapeHtml(s.cover || DEFAULT_COVER)}" alt="" class="admin-story-cover" />
            <div class="admin-story-info">
              <div class="admin-story-title">${escapeHtml(s.title)}</div>
              <div class="admin-story-meta">
                ${s.translator ? `<span>🎙️ Dịch: ${escapeHtml(s.translator)}</span>` : ""}
                <span>✍️ ${escapeHtml(s.author || "Chưa rõ")}</span>
                <span>🎧 ${(s.episodes || []).length} tập</span>
                <span>👁️ ${(Number(s.views) || 0).toLocaleString("vi-VN")} lượt nghe</span>
                <span class="status-badge ${s.status === "Full" ? "visible" : "hidden"}">
                  ${escapeHtml(s.status || "Đang ra")}
                </span>
                <span class="status-badge ${s.hidden ? "hidden" : "visible"}">
                  ${s.hidden ? "Đang ẩn" : "Đang hiện"}
                </span>
              </div>
            </div>
          </div>
          <div class="admin-story-actions">
            <button type="button" class="mini-btn" data-action="edit" data-id="${s.id}">✏️ Sửa &amp; Cập nhật tập</button>
            <button type="button" class="mini-btn" data-action="toggle-hide" data-id="${s.id}">
              ${s.hidden ? "👁️ Hiện lại" : "🙈 Ẩn truyện"}
            </button>
            ${
              s.playlistId
                ? `<button type="button" class="mini-btn" data-action="sync-yt" data-id="${s.id}">🔄 Cập nhật YT</button>`
                : ""
            }
            <button type="button" class="btn-danger" data-action="delete" data-id="${s.id}">🗑️ Xóa</button>
          </div>
        </div>`
      )
      .join("");

    adminStoryList.querySelectorAll("[data-action]").forEach((btn) => {
      btn.addEventListener("click", () => handleStoryAction(btn.dataset.action, btn.dataset.id));
    });
  }

  async function handleStoryAction(action, id) {
    const story = stories.find((s) => s.id === id);
    if (!story) return;

    if (action === "edit") {
      openEditor(JSON.parse(JSON.stringify(story)), false);
      return;
    }

    if (action === "toggle-hide") {
      try {
        await FirebaseService.saveStory({ ...story, hidden: !story.hidden });
        showToast(story.hidden ? "Đã hiện truyện trở lại." : "Đã ẩn truyện khỏi trang người nghe.");
        loadStories();
      } catch (err) {
        showToast(err.message);
      }
      return;
    }

    if (action === "sync-yt") {
      try {
        showToast("Đang đồng bộ tập mới từ YouTube...");
        const updated = await YouTubeImporter.fetchPlaylist(story.playlistId, { forceRefresh: true });
        const mergedEpisodes = updated.episodes.map((newEp, idx) => {
          const oldEp = (story.episodes || []).find((e) => e.videoId === newEp.videoId);
          return oldEp ? { ...newEp, title: oldEp.title, isVip: oldEp.isVip, order: idx } : newEp;
        });
        await FirebaseService.saveStory({ ...story, episodes: mergedEpisodes });
        showToast(`Đã cập nhật ${mergedEpisodes.length} tập!`);
        loadStories();
      } catch (err) {
        showToast(err.message || "Lỗi cập nhật từ YouTube.");
      }
      return;
    }

    if (action === "delete") {
      if (!confirm(`Bạn chắc chắn muốn xóa truyện "${story.title}"?`)) return;
      try {
        await FirebaseService.deleteStory(id);
        showToast("Đã xóa truyện.");
        loadStories();
      } catch (err) {
        showToast(err.message);
      }
    }
  }

  function openEditor(story, isNew) {
    pendingCoverFile = null;
    editCoverFile.value = "";
    editingStory = {
      ...story,
      episodes: Array.isArray(story.episodes) ? [...story.episodes] : [],
    };
    document.getElementById("editorTitle").textContent = isNew
      ? "Thêm bộ truyện mới"
      : "Chỉnh sửa & Cập nhật tập";

    editTitle.value = editingStory.title || "";
    editTranslator.value = editingStory.translator || "";
    editAuthor.value = editingStory.author || "";
    editStatus.value = editingStory.status || "Đang ra";
    editCover.value = editingStory.cover || "";
    editCoverPreview.src = editingStory.cover || DEFAULT_COVER;
    editGroup.value = editingStory.group || "";
    editDesc.value = editingStory.description || "";

    const genres = editingStory.genres || [];
    editGenreChips.querySelectorAll(".chip-pick").forEach((chip) => {
      chip.classList.toggle("selected", genres.includes(chip.dataset.genre));
    });
    const customGenres = genres.filter((g) => !PRESET_GENRES.includes(g));
    editCustomGenres.value = customGenres.join(", ");

    renderEditorEpisodes();
    dashboardSection.style.display = "none";
    editorSection.style.display = "block";
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function renderGroupDropdown() {
    const selectedChips = Array.from(editGenreChips.querySelectorAll(".chip-pick.selected")).map(
      (el) => el.dataset.genre
    );
    const customList = editCustomGenres.value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const existingGroups = stories.map((s) => s.group).filter(Boolean);

    const allOptions = Array.from(
      new Set([...selectedChips, ...customList, ...PRESET_GENRES, ...existingGroups, "Cổ Đại", "Xuyên Không", "Hệ Thống"])
    );

    const currentTags = editGroup.value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    groupDropdown.innerHTML = allOptions
      .map((opt) => {
        const isPicked = currentTags.includes(opt);
        return `<button type="button" class="group-dropdown-item" data-group-opt="${escapeHtml(opt)}">${isPicked ? "✓ " : ""}${escapeHtml(opt)}</button>`;
      })
      .join("");
    groupDropdown.style.display = "block";

    groupDropdown.querySelectorAll("[data-group-opt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const chosen = btn.dataset.groupOpt;
        const list = editGroup.value
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        const idx = list.indexOf(chosen);
        if (idx >= 0) {
          list.splice(idx, 1);
        } else {
          list.push(chosen);
        }
        editGroup.value = list.join(", ");
        syncGenresFromGroup();
        renderGroupDropdown();
      });
    });
  }

  function syncGenresFromGroup() {
    const groupTags = editGroup.value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    editGenreChips.querySelectorAll(".chip-pick").forEach((chip) => {
      if (groupTags.includes(chip.dataset.genre)) {
        chip.classList.add("selected");
      }
    });

    const extraTags = groupTags.filter((g) => !PRESET_GENRES.includes(g));
    const currentCustom = editCustomGenres.value
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s && s !== "Audio YouTube");
    const mergedCustom = Array.from(new Set([...currentCustom, ...extraTags]));
    editCustomGenres.value = mergedCustom.join(", ");
  }

  function renderEditorEpisodes() {
    const eps = editingStory.episodes || [];
    editEpCount.textContent = eps.length;
    editEpisodesList.innerHTML = eps
      .map(
        (ep, idx) => `
        <div class="admin-ep-row" data-ep-idx="${idx}">
          <input
            type="text"
            class="form-control ep-title-input"
            value="${escapeHtml(ep.title)}"
            data-idx="${idx}"
          />
          <div class="admin-ep-controls">
            <span style="font-size: 12px; color: var(--text-muted);">
              ⏱ ${escapeHtml(ep.duration || "00:00")}
              ${ep._pendingFile ? " · 📤 Chờ tải lên" : ep.audioUrl ? " · 🎵 MP3" : " · ▶️ YT"}
            </span>
            <div class="ep-order-btns">
              <button type="button" class="mini-btn" data-ep-move="up" data-idx="${idx}" ${idx === 0 ? "disabled" : ""}>▲</button>
              <button type="button" class="mini-btn" data-ep-move="down" data-idx="${idx}" ${idx === eps.length - 1 ? "disabled" : ""}>▼</button>
              <button type="button" class="vip-toggle-btn ${ep.isVip ? "vip" : "free"}" data-ep-vip="${idx}">
                ${ep.isVip ? "Hội viên" : "Miễn phí"}
              </button>
              <button type="button" class="btn-danger" data-ep-del="${idx}">✕</button>
            </div>
          </div>
        </div>`
      )
      .join("");

    editEpisodesList.querySelectorAll(".ep-title-input").forEach((input) => {
      input.addEventListener("input", () => {
        const idx = Number(input.dataset.idx);
        editingStory.episodes[idx].title = input.value;
      });
    });

    editEpisodesList.querySelectorAll("[data-ep-move]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.idx);
        const dir = btn.dataset.epMove;
        const target = dir === "up" ? idx - 1 : idx + 1;
        const epsArr = editingStory.episodes;
        if (target < 0 || target >= epsArr.length) return;
        [epsArr[idx], epsArr[target]] = [epsArr[target], epsArr[idx]];
        renderEditorEpisodes();
      });
    });

    editEpisodesList.querySelectorAll("[data-ep-vip]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.epVip);
        editingStory.episodes[idx].isVip = !editingStory.episodes[idx].isVip;
        renderEditorEpisodes();
      });
    });

    editEpisodesList.querySelectorAll("[data-ep-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.epDel);
        editingStory.episodes.splice(idx, 1);
        renderEditorEpisodes();
      });
    });
  }

  async function handleSaveStory(e) {
    e.preventDefault();
    if (!editingStory) return;

    const picked = Array.from(editGenreChips.querySelectorAll(".chip-pick.selected")).map(
      (el) => el.dataset.genre
    );
    const custom = editCustomGenres.value
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s && s !== "Audio YouTube");
    const groupTags = editGroup.value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const genres = Array.from(new Set([...groupTags, ...picked, ...custom]));

    editingStory.title = editTitle.value.trim();
    editingStory.translator = editTranslator.value.trim();
    editingStory.author = editAuthor.value.trim() || "Đang cập nhật";
    editingStory.status = editStatus.value || "Đang ra";
    editingStory.cover = editCover.value.trim() || DEFAULT_COVER;
    editingStory.genres = genres.length ? genres : ["Audio"];
    editingStory.group = groupTags.length ? groupTags.join(", ") : editingStory.genres.join(", ");
    editingStory.description = editDesc.value.trim();

    saveStoryBtn.disabled = true;
    try {
      if (pendingCoverFile) {
        saveStoryBtn.textContent = "Đang tải ảnh bìa...";
        editingStory.cover = await FirebaseService.uploadCoverFile(editingStory.id, pendingCoverFile);
        pendingCoverFile = null;
      }

      const finalEpisodes = [];
      for (let i = 0; i < editingStory.episodes.length; i++) {
        const ep = editingStory.episodes[i];
        if (ep._pendingFile) {
          saveStoryBtn.textContent = `Đang tải MP3 (${i + 1}/${editingStory.episodes.length})...`;
          const url = await FirebaseService.uploadMp3File(editingStory.id, ep._pendingFile, (pct) => {
            saveStoryBtn.textContent = `Đang tải tập ${i + 1}: ${pct}%`;
          });
          const { _pendingFile, ...cleanEp } = ep;
          finalEpisodes.push({ ...cleanEp, audioUrl: url, order: i });
        } else {
          const { _pendingFile, ...cleanEp } = ep;
          finalEpisodes.push({ ...cleanEp, order: i });
        }
      }
      editingStory.episodes = finalEpisodes;

      saveStoryBtn.textContent = "Đang lưu dữ liệu...";
      await FirebaseService.saveStory(editingStory);
      showToast("Đã lưu truyện lên Firebase!");
      editorSection.style.display = "none";
      dashboardSection.style.display = "block";
      editingStory = null;
      loadStories();
    } catch (err) {
      showToast(err.message || "Không thể lưu truyện (kiểm tra Firebase Storage/Rules).");
    } finally {
      saveStoryBtn.disabled = false;
      saveStoryBtn.textContent = "💾 Lưu lên Firebase";
    }
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 3000);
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
