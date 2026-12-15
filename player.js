/**
 * AudioPlayer - Trình phát audio ẩn video dùng YouTube IFrame Player API
 * Hỗ trợ: ±10s, ±20s, tập trước/sau, tốc độ, âm lượng, hẹn giờ tắt,
 * tự chuyển tập, và tự lưu vị trí đang nghe theo từng tập vào localStorage.
 */
const AudioPlayer = (() => {
  const POS_PREFIX = "audio_pos_";
  const RECENT_KEY = "audio_recent_stories";
  const VOL_KEY = "audio_volume";
  const SPEED_KEY = "audio_speed";

  let ytPlayer = null;
  let htmlAudio = new Audio();
  let currentSourceType = "youtube"; // "youtube" | "mp3"
  let isApiReady = false;
  let isPlayerReady = false;
  let pendingLoad = null;

  let currentStory = null;
  let currentEpIndex = -1;
  let isPlaying = false;
  let progressTimer = null;
  let sleepTimeoutId = null;
  let sleepCountdownId = null;
  let sleepRemainingSec = 0;
  let sleepMode = "off"; // "off" | "minutes" | "end_of_ep"

  let callbacks = {
    onTrackChange: () => {},
    onPlayStateChange: () => {},
    onProgress: () => {},
    onSleepUpdate: () => {},
    onToast: () => {},
    canPlayEpisode: () => true,
    onVipBlocked: () => {},
  };

  function init(cbs) {
    callbacks = { ...callbacks, ...cbs };
    initHtmlAudio();
    loadYouTubeApi();
  }

  function initHtmlAudio() {
    htmlAudio.preload = "metadata";
    const savedVol = Number(localStorage.getItem(VOL_KEY));
    htmlAudio.volume =
      !Number.isNaN(savedVol) && localStorage.getItem(VOL_KEY) !== null ? savedVol / 100 : 0.85;

    htmlAudio.addEventListener("play", () => {
      if (currentSourceType !== "mp3") return;
      isPlaying = true;
      applySavedSpeed();
      startProgressLoop();
      callbacks.onPlayStateChange(true);
    });

    htmlAudio.addEventListener("pause", () => {
      if (currentSourceType !== "mp3") return;
      isPlaying = false;
      saveCurrentPosition();
      stopProgressLoop();
      callbacks.onPlayStateChange(false);
    });

    htmlAudio.addEventListener("ended", () => {
      if (currentSourceType !== "mp3") return;
      isPlaying = false;
      clearSavedPosition(getCurrentEpisode());
      stopProgressLoop();
      callbacks.onPlayStateChange(false);
      if (sleepMode === "end_of_ep") {
        cancelSleepTimer();
        callbacks.onToast("Đã hết tập — hẹn giờ tắt đã kích hoạt.");
        return;
      }
      playNext(true);
    });

    htmlAudio.addEventListener("error", () => {
      if (currentSourceType !== "mp3") return;
      isPlaying = false;
      stopProgressLoop();
      callbacks.onPlayStateChange(false);
      callbacks.onToast("Không thể phát file MP3 này.");
    });
  }

  function loadYouTubeApi() {
    if (window.YT && window.YT.Player) {
      isApiReady = true;
      createPlayer();
      return;
    }

    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevCallback === "function") prevCallback();
      isApiReady = true;
      createPlayer();
    };

    if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
      const tag = document.createElement("script");
      tag.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(tag);
    }
  }

  function createPlayer() {
    if (ytPlayer || !isApiReady) return;
    ytPlayer = new YT.Player("yt-player-mount", {
      height: "1",
      width: "1",
      playerVars: {
        autoplay: 0,
        controls: 0,
        disablekb: 1,
        fs: 0,
        modestbranding: 1,
        playsinline: 1,
        rel: 0,
      },
      events: {
        onReady: handlePlayerReady,
        onStateChange: handleStateChange,
        onError: handlePlayerError,
      },
    });
  }

  function handlePlayerReady() {
    isPlayerReady = true;
    const savedVol = Number(localStorage.getItem(VOL_KEY));
    if (!Number.isNaN(savedVol) && localStorage.getItem(VOL_KEY) !== null) {
      ytPlayer.setVolume(savedVol);
    } else {
      ytPlayer.setVolume(85);
    }

    if (pendingLoad) {
      const { story, epIndex, autoPlay } = pendingLoad;
      pendingLoad = null;
      loadEpisode(story, epIndex, autoPlay);
    }
  }

  function handleStateChange(event) {
    const YTState = window.YT ? window.YT.PlayerState : null;
    if (!YTState) return;

    if (event.data === YTState.PLAYING) {
      isPlaying = true;
      applySavedSpeed();
      startProgressLoop();
      callbacks.onPlayStateChange(true);
    } else if (event.data === YTState.PAUSED) {
      isPlaying = false;
      saveCurrentPosition();
      stopProgressLoop();
      callbacks.onPlayStateChange(false);
    } else if (event.data === YTState.ENDED) {
      isPlaying = false;
      clearSavedPosition(getCurrentEpisode());
      stopProgressLoop();
      callbacks.onPlayStateChange(false);

      if (sleepMode === "end_of_ep") {
        cancelSleepTimer();
        callbacks.onToast("Đã hết tập — hẹn giờ tắt đã kích hoạt.");
        return;
      }
      playNext(true);
    }
  }

  function handlePlayerError(event) {
    isPlaying = false;
    stopProgressLoop();
    callbacks.onPlayStateChange(false);
    const code = event?.data;
    if (code === 101 || code === 150) {
      callbacks.onToast("Video này không cho phép nhúng ngoài YouTube.");
    } else {
      callbacks.onToast("Không thể phát tập này (lỗi YouTube #" + code + ").");
    }
  }

  function getPosKey(ep) {
    if (!ep) return "";
    return `${POS_PREFIX}${ep.id}_${ep.videoId || "mp3"}`;
  }

  function getSavedPosition(ep) {
    if (!ep) return 0;
    const raw = localStorage.getItem(getPosKey(ep));
    const val = Number(raw);
    return Number.isFinite(val) && val > 0 ? val : 0;
  }

  function saveCurrentPosition() {
    const ep = getCurrentEpisode();
    if (!ep) return;
    let cur = 0;
    let dur = ep.durationSec || 0;

    if (currentSourceType === "mp3") {
      cur = htmlAudio.currentTime || 0;
      dur = htmlAudio.duration || dur;
    } else if (isPlayerReady && typeof ytPlayer.getCurrentTime === "function") {
      cur = ytPlayer.getCurrentTime() || 0;
      dur = ytPlayer.getDuration() || dur;
    } else {
      return;
    }

    if (cur > 2 && (dur === 0 || cur < dur - 5)) {
      localStorage.setItem(getPosKey(ep), String(Math.floor(cur)));
    }
  }

  function clearSavedPosition(ep) {
    if (!ep) return;
    localStorage.removeItem(getPosKey(ep));
  }

  function recordRecentStory(storyId) {
    try {
      const list = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
      const filtered = list.filter((id) => id !== storyId);
      filtered.unshift(storyId);
      localStorage.setItem(RECENT_KEY, JSON.stringify(filtered.slice(0, 20)));
    } catch {
      // Bỏ qua lỗi JSON
    }
  }

  function getRecentStoryIds() {
    try {
      return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    } catch {
      return [];
    }
  }

  function loadEpisode(story, epIndex, autoPlay = true) {
    if (!story || !story.episodes || !story.episodes[epIndex]) return;
    const ep = story.episodes[epIndex];
    if (autoPlay && typeof callbacks.canPlayEpisode === "function" && !callbacks.canPlayEpisode(ep)) {
      callbacks.onVipBlocked(story, ep);
      return;
    }

    // Lưu vị trí tập cũ trước khi chuyển
    saveCurrentPosition();

    currentStory = story;
    currentEpIndex = epIndex;
    recordRecentStory(story.id);
    callbacks.onTrackChange(story, ep, epIndex);

    const startSeconds = getSavedPosition(ep);

    // Chế độ phát MP3
    if (ep.audioUrl) {
      currentSourceType = "mp3";
      if (isPlayerReady && ytPlayer && typeof ytPlayer.pauseVideo === "function") {
        ytPlayer.pauseVideo();
      }
      htmlAudio.src = ep.audioUrl;
      const setStartAndPlay = () => {
        if (startSeconds > 0 && htmlAudio.duration && startSeconds < htmlAudio.duration - 2) {
          htmlAudio.currentTime = startSeconds;
          if (autoPlay && startSeconds > 3) {
            callbacks.onToast(`Tiếp tục nghe từ ${formatTime(startSeconds)}`);
          }
        }
        callbacks.onProgress(htmlAudio.currentTime || startSeconds, htmlAudio.duration || ep.durationSec || 0);
        if (autoPlay) {
          htmlAudio.play().catch(() => {
            callbacks.onToast("Bấm nút Phát để bắt đầu nghe.");
          });
        }
      };
      if (htmlAudio.readyState >= 1) {
        setStartAndPlay();
      } else {
        htmlAudio.addEventListener("loadedmetadata", setStartAndPlay, { once: true });
      }
      return;
    }

    // Chế độ phát YouTube
    currentSourceType = "youtube";
    htmlAudio.pause();

    if (!isPlayerReady || !ytPlayer) {
      pendingLoad = { story, epIndex, autoPlay };
      callbacks.onProgress(startSeconds, ep.durationSec || 0);
      return;
    }

    if (autoPlay) {
      ytPlayer.loadVideoById({ videoId: ep.videoId, startSeconds });
      if (startSeconds > 3) {
        callbacks.onToast(`Tiếp tục nghe từ ${formatTime(startSeconds)}`);
      }
    } else {
      ytPlayer.cueVideoById({ videoId: ep.videoId, startSeconds });
      callbacks.onProgress(startSeconds, ep.durationSec || 0);
    }
  }

  function togglePlay() {
    if (!currentStory) {
      callbacks.onToast("Hãy chọn một tập truyện để nghe.");
      return;
    }
    if (currentSourceType === "mp3") {
      if (htmlAudio.paused) {
        htmlAudio.play().catch(() => callbacks.onToast("Không thể phát file MP3."));
      } else {
        htmlAudio.pause();
      }
      return;
    }
    if (!isPlayerReady || !ytPlayer) {
      callbacks.onToast("Đang khởi tạo trình phát YouTube...");
      return;
    }
    const YTState = window.YT.PlayerState;
    const state = ytPlayer.getPlayerState();
    if (state === YTState.PLAYING) {
      ytPlayer.pauseVideo();
    } else {
      ytPlayer.playVideo();
    }
  }

  function seekBy(deltaSec) {
    if (!currentStory) return;
    if (currentSourceType === "mp3") {
      const cur = htmlAudio.currentTime || 0;
      const dur = htmlAudio.duration || getCurrentEpisode()?.durationSec || 0;
      const target = Math.max(0, Math.min(dur || cur + deltaSec, cur + deltaSec));
      htmlAudio.currentTime = target;
      callbacks.onProgress(target, dur);
      saveCurrentPosition();
      return;
    }
    if (!isPlayerReady || !ytPlayer) return;
    const cur = ytPlayer.getCurrentTime() || 0;
    const dur = ytPlayer.getDuration() || getCurrentEpisode()?.durationSec || 0;
    const target = Math.max(0, Math.min(dur || cur + deltaSec, cur + deltaSec));
    ytPlayer.seekTo(target, true);
    callbacks.onProgress(target, dur);
    saveCurrentPosition();
  }

  function seekTo(seconds) {
    if (!currentStory) return;
    if (currentSourceType === "mp3") {
      const dur = htmlAudio.duration || getCurrentEpisode()?.durationSec || 0;
      const target = Math.max(0, Math.min(dur || seconds, seconds));
      htmlAudio.currentTime = target;
      callbacks.onProgress(target, dur);
      saveCurrentPosition();
      return;
    }
    if (!isPlayerReady || !ytPlayer) return;
    const dur = ytPlayer.getDuration() || getCurrentEpisode()?.durationSec || 0;
    const target = Math.max(0, Math.min(dur || seconds, seconds));
    ytPlayer.seekTo(target, true);
    callbacks.onProgress(target, dur);
    saveCurrentPosition();
  }

  function playPrev() {
    if (!currentStory) return;
    if (currentEpIndex > 0) {
      loadEpisode(currentStory, currentEpIndex - 1, true);
    } else {
      callbacks.onToast("Đây là tập đầu tiên của truyện.");
    }
  }

  function playNext(isAuto = false) {
    if (!currentStory) return;
    if (currentEpIndex < currentStory.episodes.length - 1) {
      loadEpisode(currentStory, currentEpIndex + 1, true);
    } else if (!isAuto) {
      callbacks.onToast("Đây là tập cuối cùng của truyện.");
    }
  }

  function setSpeed(rate) {
    localStorage.setItem(SPEED_KEY, String(rate));
    htmlAudio.playbackRate = Number(rate);
    if (isPlayerReady && ytPlayer && typeof ytPlayer.setPlaybackRate === "function") {
      ytPlayer.setPlaybackRate(Number(rate));
    }
  }

  function applySavedSpeed() {
    const rate = Number(localStorage.getItem(SPEED_KEY) || "1");
    htmlAudio.playbackRate = rate;
    if (isPlayerReady && ytPlayer && typeof ytPlayer.setPlaybackRate === "function") {
      ytPlayer.setPlaybackRate(rate);
    }
  }

  function setVolume(vol) {
    const v = Math.max(0, Math.min(100, Number(vol)));
    localStorage.setItem(VOL_KEY, String(v));
    htmlAudio.volume = v / 100;
    if (isPlayerReady && ytPlayer && typeof ytPlayer.setVolume === "function") {
      ytPlayer.setVolume(v);
    }
  }

  function setSleepTimer(value) {
    cancelSleepTimer();
    if (value === "off") return;

    if (value === "end") {
      sleepMode = "end_of_ep";
      callbacks.onSleepUpdate("Hết tập");
      callbacks.onToast("Sẽ tự tắt khi hết tập hiện tại.");
      return;
    }

    const mins = Number(value);
    if (!Number.isFinite(mins) || mins <= 0) return;

    sleepMode = "minutes";
    sleepRemainingSec = mins * 60;
    callbacks.onSleepUpdate(formatTime(sleepRemainingSec));
    callbacks.onToast(`Hẹn giờ tắt sau ${mins} phút.`);

    sleepCountdownId = setInterval(() => {
      sleepRemainingSec -= 1;
      if (sleepRemainingSec <= 0) {
        cancelSleepTimer();
        if (currentSourceType === "mp3") {
          htmlAudio.pause();
        } else if (isPlayerReady && ytPlayer) {
          ytPlayer.pauseVideo();
        }
        callbacks.onToast("Đã hết giờ hẹn — tạm dừng phát.");
      } else {
        callbacks.onSleepUpdate(formatTime(sleepRemainingSec));
      }
    }, 1000);
  }

  function cancelSleepTimer() {
    sleepMode = "off";
    sleepRemainingSec = 0;
    if (sleepTimeoutId) clearTimeout(sleepTimeoutId);
    if (sleepCountdownId) clearInterval(sleepCountdownId);
    sleepTimeoutId = null;
    sleepCountdownId = null;
    callbacks.onSleepUpdate("");
  }

  function startProgressLoop() {
    stopProgressLoop();
    let tick = 0;
    progressTimer = setInterval(() => {
      let cur = 0;
      let dur = getCurrentEpisode()?.durationSec || 0;

      if (currentSourceType === "mp3") {
        cur = htmlAudio.currentTime || 0;
        dur = htmlAudio.duration || dur;
      } else if (isPlayerReady && ytPlayer) {
        cur = ytPlayer.getCurrentTime() || 0;
        dur = ytPlayer.getDuration() || dur;
      } else {
        return;
      }

      callbacks.onProgress(cur, dur);
      tick += 1;
      if (tick % 4 === 0) {
        saveCurrentPosition();
      }
    }, 1000);
  }

  function stopProgressLoop() {
    if (progressTimer) {
      clearInterval(progressTimer);
      progressTimer = null;
    }
  }

  function getCurrentEpisode() {
    if (!currentStory || currentEpIndex < 0) return null;
    return currentStory.episodes[currentEpIndex] || null;
  }

  function getState() {
    return {
      story: currentStory,
      epIndex: currentEpIndex,
      episode: getCurrentEpisode(),
      isPlaying,
    };
  }

  function formatTime(totalSeconds) {
    const sec = Math.max(0, Math.floor(totalSeconds || 0));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0) {
      return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    }
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  return {
    init,
    loadEpisode,
    togglePlay,
    seekBy,
    seekTo,
    playPrev,
    playNext,
    setSpeed,
    setVolume,
    setSleepTimer,
    getSavedPosition,
    getRecentStoryIds,
    getState,
    formatTime,
  };
})();
