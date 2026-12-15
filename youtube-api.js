/**
 * youtube-api.js - Tích hợp YouTube Data API v3 (Giai đoạn 2)
 * - playlists.list: lấy tên truyện, ảnh bìa, mô tả
 * - playlistItems.list: phân trang nextPageToken lấy > 50 video, lọc video xóa/riêng tư
 * - videos.list: lấy thời lượng chuẩn (batch 50 video/lần)
 * - Cache localStorage để không gọi API mỗi lần mở web
 */
const YouTubeImporter = (() => {
  const API_BASE = "https://www.googleapis.com/youtube/v3";
  const CACHE_PREFIX = "yt_playlist_cache_";

  function getApiKey() {
    const key = window.APP_CONFIG?.YOUTUBE_API_KEY || "";
    if (!key || key === "YOUR_YOUTUBE_API_KEY") {
      throw new Error(
        "Chưa cấu hình YOUTUBE_API_KEY trong file config.js. Hãy xem hướng dẫn tạo key Google Cloud."
      );
    }
    return key.trim();
  }

  function getCacheTtlMs() {
    const hours = Number(window.APP_CONFIG?.PLAYLIST_CACHE_HOURS) || 24;
    return hours * 60 * 60 * 1000;
  }

  /**
   * Tách playlistId từ link YouTube bất kỳ hoặc ID thuần
   */
  function extractPlaylistId(input) {
    const raw = (input || "").trim();
    if (!raw) return null;

    try {
      const url = new URL(raw);
      const listParam = url.searchParams.get("list");
      if (listParam) return listParam.trim();
    } catch {
      // Không phải URL hợp lệ, kiểm tra dạng ID trực tiếp
    }

    const match = raw.match(/[?&]list=([a-zA-Z0-9_-]+)/);
    if (match) return match[1];

    if (/^[a-zA-Z0-9_-]{12,}$/.test(raw)) return raw;
    return null;
  }

  /**
   * Chuyển thời lượng ISO 8601 (PT1H23M45S) sang giây & chuỗi hiển thị
   */
  function parseIsoDuration(iso) {
    if (!iso) return { durationSec: 0, duration: "00:00" };
    const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
    if (!match) return { durationSec: 0, duration: "00:00" };

    const h = Number(match[1] || 0);
    const m = Number(match[2] || 0);
    const s = Number(match[3] || 0);
    const total = h * 3600 + m * 60 + s;

    const str =
      h > 0
        ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
        : `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;

    return { durationSec: total, duration: str };
  }

  function pickBestThumbnail(thumbnails) {
    if (!thumbnails) return "";
    return (
      thumbnails.maxres?.url ||
      thumbnails.standard?.url ||
      thumbnails.high?.url ||
      thumbnails.medium?.url ||
      thumbnails.default?.url ||
      ""
    );
  }

  function getCachedPlaylist(playlistId) {
    try {
      const raw = localStorage.getItem(CACHE_PREFIX + playlistId);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.data || !parsed.cachedAt) return null;
      if (Date.now() - parsed.cachedAt > getCacheTtlMs()) {
        return null;
      }
      return parsed.data;
    } catch {
      return null;
    }
  }

  function setCachedPlaylist(playlistId, data) {
    try {
      localStorage.setItem(
        CACHE_PREFIX + playlistId,
        JSON.stringify({
          cachedAt: Date.now(),
          data,
        })
      );
    } catch {
      // Bỏ qua nếu localStorage đầy
    }
  }

  async function apiGet(endpoint, params) {
    const qs = new URLSearchParams(params);
    const res = await fetch(`${API_BASE}/${endpoint}?${qs.toString()}`);
    const json = await res.json();
    if (!res.ok) {
      const msg = json?.error?.message || `Lỗi YouTube API (${res.status})`;
      throw new Error(msg);
    }
    return json;
  }

  /**
   * Lấy toàn bộ thông tin truyện & danh sách tập từ Playlist YouTube
   */
  async function fetchPlaylist(inputUrlOrId, options = {}) {
    const { forceRefresh = false } = options;
    const playlistId = extractPlaylistId(inputUrlOrId);
    if (!playlistId) {
      throw new Error("Link hoặc ID playlist YouTube không hợp lệ.");
    }

    if (!forceRefresh) {
      const cached = getCachedPlaylist(playlistId);
      if (cached) {
        return { ...cached, fromCache: true };
      }
    }

    const apiKey = getApiKey();

    // 1. Lấy thông tin playlist (tên, ảnh bìa, mô tả)
    const plRes = await apiGet("playlists", {
      part: "snippet",
      id: playlistId,
      key: apiKey,
    });

    const plItem = plRes.items?.[0];
    if (!plItem) {
      throw new Error("Không tìm thấy playlist (có thể playlist đang ở chế độ riêng tư hoặc không tồn tại).");
    }

    const plSnippet = plItem.snippet;
    const cover = pickBestThumbnail(plSnippet.thumbnails);

    // 2. Phân trang lấy toàn bộ playlistItems (> 50 video)
    const rawItems = [];
    let nextPageToken = "";

    do {
      const params = {
        part: "snippet,contentDetails",
        playlistId,
        maxResults: "50",
        key: apiKey,
      };
      if (nextPageToken) params.pageToken = nextPageToken;

      const pageRes = await apiGet("playlistItems", params);
      if (Array.isArray(pageRes.items)) {
        rawItems.push(...pageRes.items);
      }
      nextPageToken = pageRes.nextPageToken || "";
    } while (nextPageToken);

    // Lọc bỏ video bị xóa hoặc riêng tư ở cấp playlistItems
    const validItems = rawItems.filter((item) => {
      const title = item.snippet?.title || "";
      const videoId = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId;
      if (!videoId) return false;
      if (title === "Deleted video" || title === "Private video") return false;
      return true;
    });

    // 3. Gom batch 50 videoId gọi videos.list để lấy thời lượng & trạng thái
    const videoMetaMap = new Map();
    for (let i = 0; i < validItems.length; i += 50) {
      const batch = validItems.slice(i, i + 50);
      const ids = batch
        .map((it) => it.contentDetails?.videoId || it.snippet?.resourceId?.videoId)
        .join(",");

      const vidRes = await apiGet("videos", {
        part: "contentDetails,status",
        id: ids,
        key: apiKey,
      });

      (vidRes.items || []).forEach((v) => {
        videoMetaMap.set(v.id, v);
      });
    }

    // 4. Tạo danh sách tập theo đúng thứ tự playlist, bỏ qua video riêng tư
    const episodes = [];
    validItems.forEach((item, idx) => {
      const videoId = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId;
      const meta = videoMetaMap.get(videoId);
      if (!meta) return; // Video không tồn tại hoặc bị xóa
      if (meta.status?.privacyStatus === "private") return;

      const { durationSec, duration } = parseIsoDuration(meta.contentDetails?.duration);
      episodes.push({
        id: `yt-${playlistId}-${videoId}`,
        videoId,
        title: item.snippet?.title || `Tập ${idx + 1}`,
        duration,
        durationSec,
        isVip: false,
        order: episodes.length,
      });
    });

    const publishedDate = plSnippet.publishedAt
      ? new Date(plSnippet.publishedAt).toLocaleDateString("vi-VN")
      : new Date().toLocaleDateString("vi-VN");

    const storyData = {
      id: `yt-${playlistId}`,
      playlistId,
      title: plSnippet.title || "Truyện Audio YouTube",
      author: plSnippet.channelTitle || "Đang cập nhật",
      cover,
      genres: [],
      group: "",
      views: 0,
      publishedAt: publishedDate,
      description: plSnippet.description || "Truyện audio nhập từ playlist YouTube.",
      episodes,
      updatedAt: Date.now(),
    };

    setCachedPlaylist(playlistId, storyData);
    return { ...storyData, fromCache: false };
  }

  return {
    extractPlaylistId,
    parseIsoDuration,
    fetchPlaylist,
    getCachedPlaylist,
  };
})();
