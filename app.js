"use strict";

const STORAGE_LIKES_KEY = "chaos_music_likes_v1";
const STORAGE_PLAYS_KEY = "chaos_music_plays_v1";
const STORAGE_USER_LIKED_KEY = "chaos_music_user_liked_v1";
const GITHUB_CACHE_KEY = "chaos_music_gh_cache_v1";
const GITHUB_CACHE_TTL_MS = 10 * 60 * 1000;

const state = {
  repo: "Calcmann/CHAOS",
  tracks: [],
  filtered: [],
  activeGenre: "all",
  search: "",
  sort: "recent",
  currentIndex: -1,
  playCountedForCurrent: false,
  likes: loadJson(STORAGE_LIKES_KEY, {}),
  plays: loadJson(STORAGE_PLAYS_KEY, {}),
  userLiked: loadJson(STORAGE_USER_LIKED_KEY, {}),
};

const els = {
  summary: document.getElementById("catalog-summary"),
  genreFilters: document.getElementById("genre-filters"),
  trackList: document.getElementById("track-list"),
  emptyState: document.getElementById("empty-state"),
  searchInput: document.getElementById("search-input"),
  sortSelect: document.getElementById("sort-select"),
  liveStatus: document.getElementById("live-status"),
  audio: document.getElementById("audio-element"),
  btnPrev: document.getElementById("btn-prev"),
  btnPlayPause: document.getElementById("btn-play-pause"),
  btnNext: document.getElementById("btn-next"),
  playerTitle: document.getElementById("player-title"),
  playerSub: document.getElementById("player-sub"),
  timeCur: document.getElementById("time-cur"),
  timeDur: document.getElementById("time-dur"),
  seekSlider: document.getElementById("seek-slider"),
  volumeSlider: document.getElementById("volume-slider"),
  btnPlayerLike: document.getElementById("btn-player-like"),
  playerLikeCount: document.getElementById("player-like-count"),
  playerPlayCount: document.getElementById("player-play-count"),
  repoLink: document.getElementById("header-repo-link"),
  repoDesc: document.getElementById("repo-description"),
  statStars: document.getElementById("stat-stars"),
  statForks: document.getElementById("stat-forks"),
  statLang: document.getElementById("stat-lang"),
  statUpdated: document.getElementById("stat-updated"),
  repoCommits: document.getElementById("repo-commits"),
  repoReleasesWrap: document.getElementById("repo-releases-wrap"),
  repoReleases: document.getElementById("repo-releases"),
};

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const mins = Math.floor(sec / 60);
  const secs = Math.floor(sec % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function getLikes(trackId) {
  return Number(state.likes[trackId] || 0);
}

function getPlays(trackId) {
  return Number(state.plays[trackId] || 0);
}

function isLiked(trackId) {
  return Boolean(state.userLiked[trackId]);
}

function toggleLike(trackId) {
  const next = !isLiked(trackId);
  state.userLiked[trackId] = next;
  state.likes[trackId] = Math.max(0, getLikes(trackId) + (next ? 1 : -1));
  saveJson(STORAGE_USER_LIKED_KEY, state.userLiked);
  saveJson(STORAGE_LIKES_KEY, state.likes);
  renderTracks();
  syncPlayerStats();
}

function incrementPlay(trackId) {
  state.plays[trackId] = getPlays(trackId) + 1;
  saveJson(STORAGE_PLAYS_KEY, state.plays);
  renderTracks();
  syncPlayerStats();
}

function applyFilters() {
  const q = state.search.trim().toLowerCase();
  const list = state.tracks.filter((t) => {
    if (state.activeGenre !== "all" && t.genre !== state.activeGenre) return false;
    if (!q) return true;
    return (
      t.title.toLowerCase().includes(q) ||
      t.genre.toLowerCase().includes(q) ||
      (t.key || "").toLowerCase().includes(q) ||
      String(t.bpm || "").includes(q)
    );
  });

  list.sort((a, b) => {
    if (state.sort === "plays") return getPlays(b.id) - getPlays(a.id);
    if (state.sort === "likes") return getLikes(b.id) - getLikes(a.id);
    if (state.sort === "bpm") return Number(b.bpm || 0) - Number(a.bpm || 0);
    return (b.produced_at || "").localeCompare(a.produced_at || "");
  });

  state.filtered = list;
  renderTracks();
}

function renderGenreFilters(genres) {
  els.genreFilters.replaceChildren();
  const all = ["all", ...genres];
  for (const g of all) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "filter-pill";
    btn.textContent = g === "all" ? "Todos" : g;
    btn.setAttribute("aria-pressed", String(state.activeGenre === g));
    btn.addEventListener("click", () => {
      state.activeGenre = g;
      renderGenreFilters(genres);
      applyFilters();
    });
    els.genreFilters.appendChild(btn);
  }
}

function renderTracks() {
  els.trackList.replaceChildren();
  const activeTrack = state.tracks[state.currentIndex];

  if (!state.filtered.length) {
    els.emptyState.hidden = false;
    return;
  }
  els.emptyState.hidden = true;

  for (const track of state.filtered) {
    const li = document.createElement("li");
    const playingThis = activeTrack && activeTrack.id === track.id && !els.audio.paused;
    const isCurrent = activeTrack && activeTrack.id === track.id;
    li.className = `track-card${isCurrent ? " is-playing" : ""}`;

    const playBtn = document.createElement("button");
    playBtn.type = "button";
    playBtn.className = "track-play-btn";
    playBtn.setAttribute("aria-pressed", String(playingThis));
    playBtn.setAttribute("aria-label", `${playingThis ? "Pausar" : "Tocar"} ${track.title}`);
    playBtn.textContent = playingThis ? "⏸" : "▶";
    playBtn.addEventListener("click", () => playOrToggleTrack(track));

    const info = document.createElement("div");
    info.className = "track-info";
    const title = document.createElement("div");
    title.className = "track-title";
    title.textContent = track.title;

    const meta = document.createElement("div");
    meta.className = "track-meta";
    const badges = [
      track.genre,
      track.bpm ? `${Math.round(track.bpm)} BPM` : null,
      track.key || null,
      track.duration_s ? `${Math.round(track.duration_s)}s` : null,
      track.license || null,
    ].filter(Boolean);

    for (const label of badges) {
      const span = document.createElement("span");
      span.className = "badge";
      span.textContent = label;
      meta.appendChild(span);
    }
    info.append(title, meta);

    const actions = document.createElement("div");
    actions.className = "track-actions";

    const playCount = document.createElement("span");
    playCount.className = "play-badge";
    playCount.textContent = `▶ ${getPlays(track.id)}`;
    playCount.setAttribute("aria-label", `${getPlays(track.id)} execuções`);

    const likeBtn = document.createElement("button");
    likeBtn.type = "button";
    likeBtn.className = "like-btn";
    likeBtn.setAttribute("aria-pressed", String(isLiked(track.id)));
    likeBtn.setAttribute("aria-label", `Curtir ${track.title}`);
    likeBtn.textContent = `♥ ${getLikes(track.id)}`;
    likeBtn.addEventListener("click", () => toggleLike(track.id));

    actions.append(playCount, likeBtn);
    li.append(playBtn, info, actions);
    els.trackList.appendChild(li);
  }
}

function playOrToggleTrack(track) {
  const idx = state.tracks.findIndex((t) => t.id === track.id);
  if (idx === -1) return;

  if (state.currentIndex === idx && els.audio.src) {
    if (els.audio.paused) {
      els.audio.play().catch(() => {});
    } else {
      els.audio.pause();
    }
    return;
  }

  loadAndPlay(idx);
}

function loadAndPlay(index) {
  const track = state.tracks[index];
  if (!track) return;

  state.currentIndex = index;
  state.playCountedForCurrent = false;
  els.audio.src = track.audio_url;
  els.audio.volume = Number(els.volumeSlider.value) / 100;
  els.audio.play().catch(() => {});

  els.playerTitle.textContent = track.title;
  els.playerSub.textContent = `${track.genre} · ${track.bpm ? `${Math.round(track.bpm)} BPM` : "BPM n/d"} · ${track.key || "Key n/d"}`;
  els.liveStatus.textContent = `Tocando agora: ${track.title}`;

  els.btnPrev.disabled = false;
  els.btnPlayPause.disabled = false;
  els.btnNext.disabled = false;
  els.seekSlider.disabled = false;
  els.btnPlayerLike.disabled = false;

  if ("mediaSession" in navigator) {
    navigator.mediaSession.metadata = new MediaSessionMetadata({
      title: track.title,
      artist: "CHAOS Music",
      album: track.genre,
    });
  }

  syncPlayerStats();
  renderTracks();
}

function syncPlayerStats() {
  const track = state.tracks[state.currentIndex];
  if (!track) return;
  els.btnPlayerLike.setAttribute("aria-pressed", String(isLiked(track.id)));
  els.playerLikeCount.textContent = String(getLikes(track.id));
  els.playerPlayCount.textContent = String(getPlays(track.id));
}

function syncPlayButton() {
  const playing = !els.audio.paused && Boolean(els.audio.src);
  els.btnPlayPause.setAttribute("aria-pressed", String(playing));
  els.btnPlayPause.textContent = playing ? "⏸ Pausar" : "▶ Tocar";
  renderTracks();
}

function updateRangeProgress(slider) {
  if (!CSS.supports("accent-color", "auto")) {
    const pct = slider.max > 0 ? (Number(slider.value) / Number(slider.max)) * 100 : 0;
    slider.style.setProperty("--progress", `${pct}%`);
  }
}

async function loadGitHubData(repoSlug) {
  const cached = loadSessionCache();
  if (cached) {
    renderGitHubData(cached);
    return;
  }

  try {
    const [repoRes, commitsRes, relRes] = await Promise.all([
      fetch(`https://api.github.com/repos/${repoSlug}`),
      fetch(`https://api.github.com/repos/${repoSlug}/commits?per_page=6`),
      fetch(`https://api.github.com/repos/${repoSlug}/releases?per_page=3`),
    ]);

    if (!repoRes.ok) throw new Error(`GitHub API ${repoRes.status}`);
    const payload = {
      repo: await repoRes.json(),
      commits: commitsRes.ok ? await commitsRes.json() : [],
      releases: relRes.ok ? await relRes.json() : [],
      fetchedAt: Date.now(),
    };
    try {
      sessionStorage.setItem(GITHUB_CACHE_KEY, JSON.stringify(payload));
    } catch {
      // ignore sessionStorage errors
    }
    renderGitHubData(payload);
  } catch {
    els.repoDesc.textContent = `Repositório ${repoSlug} (API do GitHub indisponível no momento).`;
  }
}

function loadSessionCache() {
  try {
    const raw = sessionStorage.getItem(GITHUB_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Date.now() - parsed.fetchedAt > GITHUB_CACHE_TTL_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

function renderGitHubData(data) {
  const r = data.repo || {};
  els.repoDesc.textContent = r.description || `Repositório oficial ${state.repo}`;
  els.statStars.textContent = String(r.stargazers_count ?? "0");
  els.statForks.textContent = String(r.forks_count ?? "0");
  els.statLang.textContent = r.language || "Python";
  els.statUpdated.textContent = r.pushed_at ? new Date(r.pushed_at).toLocaleDateString("pt-BR") : "—";

  els.repoCommits.replaceChildren();
  const commits = Array.isArray(data.commits) ? data.commits : [];
  if (!commits.length) {
    const li = document.createElement("li");
    li.className = "muted";
    li.textContent = "Sem commits recentes visíveis.";
    els.repoCommits.appendChild(li);
  } else {
    for (const c of commits) {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = c.html_url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = (c.commit?.message || "").split("\n")[0];
      const meta = document.createElement("span");
      meta.className = "commit-meta";
      const author = c.commit?.author?.name || "CHAOS";
      const sha = (c.sha || "").slice(0, 7);
      meta.textContent = `${sha} · ${author}`;
      li.append(a, meta);
      els.repoCommits.appendChild(li);
    }
  }

  const releases = Array.isArray(data.releases) ? data.releases : [];
  if (releases.length) {
    els.repoReleasesWrap.hidden = false;
    els.repoReleases.replaceChildren();
    for (const rel of releases) {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = rel.html_url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = rel.name || rel.tag_name;
      li.appendChild(a);
      els.repoReleases.appendChild(li);
    }
  }
}

async function init() {
  const res = await fetch("data/catalog.json");
  const catalog = await res.json();
  state.repo = catalog.repo || "Calcmann/CHAOS";
  state.tracks = Array.isArray(catalog.tracks) ? catalog.tracks : [];
  els.summary.textContent = `${state.tracks.length} faixas · ${(catalog.genres || []).length} gêneros`;
  els.repoLink.href = `https://github.com/${state.repo}`;
  els.repoLink.textContent = `GitHub: ${state.repo}`;

  renderGenreFilters(catalog.genres || []);
  applyFilters();
  loadGitHubData(state.repo);
}

els.searchInput.addEventListener("input", (e) => {
  state.search = e.target.value;
  applyFilters();
});

els.sortSelect.addEventListener("change", (e) => {
  state.sort = e.target.value;
  applyFilters();
});

els.btnPlayPause.addEventListener("click", () => {
  if (state.currentIndex < 0 && state.filtered.length) {
    playOrToggleTrack(state.filtered[0]);
    return;
  }
  if (els.audio.paused) {
    els.audio.play().catch(() => {});
  } else {
    els.audio.pause();
  }
});

els.btnPrev.addEventListener("click", () => {
  if (!state.tracks.length) return;
  const prev = (state.currentIndex - 1 + state.tracks.length) % state.tracks.length;
  loadAndPlay(prev);
});

els.btnNext.addEventListener("click", () => {
  if (!state.tracks.length) return;
  const next = (state.currentIndex + 1) % state.tracks.length;
  loadAndPlay(next);
});

els.btnPlayerLike.addEventListener("click", () => {
  const track = state.tracks[state.currentIndex];
  if (track) toggleLike(track.id);
});

els.seekSlider.addEventListener("input", (e) => {
  updateRangeProgress(e.target);
  if (Number.isFinite(els.audio.duration) && els.audio.duration > 0) {
    els.audio.currentTime = (Number(e.target.value) / 100) * els.audio.duration;
  }
});

els.volumeSlider.addEventListener("input", (e) => {
  updateRangeProgress(e.target);
  els.audio.volume = Number(e.target.value) / 100;
});

els.audio.addEventListener("play", syncPlayButton);
els.audio.addEventListener("pause", syncPlayButton);
els.audio.addEventListener("ended", () => {
  if (!state.tracks.length) return;
  const next = (state.currentIndex + 1) % state.tracks.length;
  loadAndPlay(next);
});

els.audio.addEventListener("timeupdate", () => {
  const cur = els.audio.currentTime || 0;
  const dur = els.audio.duration || 0;
  els.timeCur.textContent = formatTime(cur);
  els.timeDur.textContent = formatTime(dur);

  if (dur > 0) {
    els.seekSlider.value = String((cur / dur) * 100);
    updateRangeProgress(els.seekSlider);
  }

  const track = state.tracks[state.currentIndex];
  if (track && !state.playCountedForCurrent && cur >= Math.min(5, dur * 0.4 || 5)) {
    state.playCountedForCurrent = true;
    incrementPlay(track.id);
  }
});

updateRangeProgress(els.volumeSlider);
init();
