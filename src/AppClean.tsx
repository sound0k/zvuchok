import { Session } from "@supabase/supabase-js";
import { ChangeEvent, FormEvent, SyntheticEvent, useEffect, useMemo, useRef, useState } from "react";
import { siteContent } from "./content/siteContent";
import { mockData } from "./data/mockData";
import { getSession, signIn, signOut, signUp } from "./lib/auth";
import {
  deleteViewerPlaylist,
  ensureProfile,
  loadAppData,
  readLocalViewerState,
  loadViewerState,
  saveViewerPlaylist,
  toggleArtistFollow,
  toggleTrackLike
} from "./lib/repositories";
import { supabase } from "./lib/supabase";
import { AppData, NavKey, Playlist, Track, ViewerState } from "./types/music";

const formatPlays = (plays: number) =>
  new Intl.NumberFormat("ru-RU", { notation: "compact", maximumFractionDigits: 1 }).format(plays);

const formatClock = (value: number) => {
  if (!Number.isFinite(value) || value <= 0) {
    return "0:00";
  }

  const minutes = Math.floor(value / 60);
  const seconds = Math.floor(value % 60);
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
};

const FALLBACK_COVER = `data:image/svg+xml;utf8,${encodeURIComponent(`
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#ff7a59"/>
        <stop offset="100%" stop-color="#2ad1c9"/>
      </linearGradient>
    </defs>
    <rect width="640" height="640" rx="72" fill="#161312"/>
    <rect x="36" y="36" width="568" height="568" rx="56" fill="url(#g)" opacity="0.92"/>
    <circle cx="320" cy="320" r="134" fill="none" stroke="#161312" stroke-width="28" opacity="0.78"/>
    <circle cx="320" cy="320" r="34" fill="#161312"/>
    <path d="M236 418c22-20 54-33 84-33 39 0 69 12 96 34" fill="none" stroke="#161312" stroke-linecap="round" stroke-width="24" opacity="0.72"/>
  </svg>
`)}`;

export default function AppClean() {
  const initialViewerState = readLocalViewerState();
  const [data, setData] = useState<AppData | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [activeNav, setActiveNav] = useState<NavKey>("pulse");
  const [query, setQuery] = useState("");
  const [activeTrack, setActiveTrack] = useState<Track | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedMood, setSelectedMood] = useState(siteContent.moods[0] ?? "Фокус");
  const [likedTrackIds, setLikedTrackIds] = useState<string[]>(initialViewerState.likedTrackIds);
  const [followedArtistIds, setFollowedArtistIds] = useState<string[]>(initialViewerState.followedArtistIds);
  const [viewerPlaylists, setViewerPlaylists] = useState<Playlist[]>(initialViewerState.playlists);
  const [isViewerStateHydrated, setIsViewerStateHydrated] = useState(false);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [authForm, setAuthForm] = useState({ email: "", password: "", username: "" });
  const [authMessage, setAuthMessage] = useState(siteContent.auth.description);
  const [isAuthLoading, setIsAuthLoading] = useState(false);
  const [isMobilePlayerOpen, setIsMobilePlayerOpen] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isShuffleEnabled, setIsShuffleEnabled] = useState(false);
  const [isRepeatEnabled, setIsRepeatEnabled] = useState(false);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const applyViewerState = (viewerState: ViewerState) => {
    const latestLocalState = readLocalViewerState();

    setLikedTrackIds(Array.from(new Set([...latestLocalState.likedTrackIds, ...viewerState.likedTrackIds])));
    setFollowedArtistIds(Array.from(new Set([...latestLocalState.followedArtistIds, ...viewerState.followedArtistIds])));
    setViewerPlaylists([
      ...latestLocalState.playlists.filter(
        (playlist) => !viewerState.playlists.some((remotePlaylist) => remotePlaylist.id === playlist.id)
      ),
      ...viewerState.playlists
    ]);
  };

  useEffect(() => {
    let isActive = true;

    const fallbackTimer = window.setTimeout(() => {
      if (!isActive) {
        return;
      }

      setData(mockData);
      setActiveTrack(mockData.featuredTracks[0] ?? mockData.freshTracks[0] ?? null);
      setQueue([...mockData.featuredTracks, ...mockData.freshTracks]);
    }, 2500);

    loadAppData()
      .then((appData) => {
        if (!isActive) {
          return;
        }

        window.clearTimeout(fallbackTimer);
        setData(appData);
        setActiveTrack(appData.featuredTracks[0] ?? appData.freshTracks[0] ?? null);
        setQueue([...appData.featuredTracks, ...appData.freshTracks]);
      })
      .catch(() => {
        if (!isActive) {
          return;
        }

        window.clearTimeout(fallbackTimer);
        setData(mockData);
        setActiveTrack(mockData.featuredTracks[0] ?? mockData.freshTracks[0] ?? null);
        setQueue([...mockData.featuredTracks, ...mockData.freshTracks]);
      });

    return () => {
      isActive = false;
      window.clearTimeout(fallbackTimer);
    };
  }, []);

  useEffect(() => {
    getSession()
      .then(async (currentSession) => {
        setSession(currentSession);
        await ensureProfile(currentSession);
        const viewerState = await loadViewerState(currentSession);
        applyViewerState(viewerState);
        setIsViewerStateHydrated(true);
      })
      .catch(async () => {
        const viewerState = await loadViewerState(null);
        applyViewerState(viewerState);
        setIsViewerStateHydrated(true);
      });

    if (!supabase) {
      return;
    }

    const { data: subscription } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      try {
        setSession(nextSession);
        await ensureProfile(nextSession);
        const viewerState = await loadViewerState(nextSession);
        applyViewerState(viewerState);
      } catch {
        const viewerState = await loadViewerState(null);
        applyViewerState(viewerState);
      } finally {
        setIsViewerStateHydrated(true);
      }
    });

    return () => subscription.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !isViewerStateHydrated) {
      return;
    }

    window.localStorage.setItem("zvuchok-liked-track-ids", JSON.stringify(likedTrackIds));
  }, [isViewerStateHydrated, likedTrackIds]);

  useEffect(() => {
    if (typeof window === "undefined" || !isViewerStateHydrated) {
      return;
    }

    window.localStorage.setItem("zvuchok-playlists", JSON.stringify(viewerPlaylists));
  }, [isViewerStateHydrated, viewerPlaylists]);

  useEffect(() => {
    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.preload = "metadata";
    }
  }, []);

  useEffect(() => {
    const audio = audioRef.current;

    if (!audio) {
      return;
    }

    const handleTimeUpdate = () => setCurrentTime(audio.currentTime || 0);
    const handleLoadedMetadata = () => setDuration(audio.duration || 0);
    const handleEnded = () => {
      if (isRepeatEnabled) {
        audio.currentTime = 0;
        void audio.play().catch(() => setIsPlaying(false));
        setCurrentTime(0);
        return;
      }

      cycleTrack(1);
    };
    const handlePlay = () => setIsPlaying(true);
    const handlePause = () => setIsPlaying(false);

    handleLoadedMetadata();
    handleTimeUpdate();

    audio.addEventListener("timeupdate", handleTimeUpdate);
    audio.addEventListener("loadedmetadata", handleLoadedMetadata);
    audio.addEventListener("durationchange", handleLoadedMetadata);
    audio.addEventListener("ended", handleEnded);
    audio.addEventListener("play", handlePlay);
    audio.addEventListener("pause", handlePause);

    return () => {
      audio.removeEventListener("timeupdate", handleTimeUpdate);
      audio.removeEventListener("loadedmetadata", handleLoadedMetadata);
      audio.removeEventListener("durationchange", handleLoadedMetadata);
      audio.removeEventListener("ended", handleEnded);
      audio.removeEventListener("play", handlePlay);
      audio.removeEventListener("pause", handlePause);
    };
  }, [isRepeatEnabled, queue]);

  useEffect(() => {
    const audio = audioRef.current;
    const nextUrl = activeTrack?.previewUrl?.trim();

    if (!audio || !nextUrl) {
      setCurrentTime(0);
      setDuration(0);
      return;
    }

    const resolvedUrl = new URL(nextUrl, window.location.href).href;

    if (audio.src !== resolvedUrl) {
      audio.pause();
      audio.src = resolvedUrl;
      audio.load();
      setCurrentTime(0);
      setDuration(0);
    }

    if (isPlaying) {
      void audio.play().catch(() => setIsPlaying(false));
    }
  }, [activeTrack]);

  useEffect(() => {
    const audio = audioRef.current;

    if (!audio || !activeTrack?.previewUrl) {
      return;
    }

    if (isPlaying) {
      void audio.play().catch(() => setIsPlaying(false));
    } else {
      audio.pause();
    }
  }, [isPlaying, activeTrack]);

  useEffect(
    () => () => {
      audioRef.current?.pause();
      if (audioRef.current) {
        audioRef.current.src = "";
      }
    },
    []
  );

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
      return;
    }

    let frame = 0;

    const paintAura = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        shell.style.setProperty("--pointer-x", `${event.clientX}px`);
        shell.style.setProperty("--pointer-y", `${event.clientY}px`);
      });
    };

    window.addEventListener("pointermove", paintAura);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", paintAura);
    };
  }, []);

  const allTracks = useMemo(() => {
    if (!data) return [];

    const seen = new Set<string>();
    return [...data.featuredTracks, ...data.freshTracks].filter((track) => {
      if (seen.has(track.id)) {
        return false;
      }

      seen.add(track.id);
      return true;
    });
  }, [data]);

  const likedTracks = useMemo(
    () => allTracks.filter((track) => likedTrackIds.includes(track.id)),
    [allTracks, likedTrackIds]
  );

  const queuedTracks = useMemo(() => {
    const seen = new Set<string>();
    return queue.filter((track) => {
      if (seen.has(track.id)) {
        return false;
      }
      seen.add(track.id);
      return true;
    });
  }, [queue]);

  const allPlaylists = useMemo(
    () => [...viewerPlaylists, ...(data?.playlists ?? [])],
    [viewerPlaylists, data?.playlists]
  );

  const filteredTracks = useMemo(() => {
    const lowered = query.trim().toLowerCase();
    const moodFiltered =
      activeNav === "wave"
        ? allTracks.filter((track) => track.mood.toLowerCase().includes(selectedMood.toLowerCase().slice(0, 3)))
        : allTracks;

    if (!lowered) return moodFiltered;

    return moodFiltered.filter((track) =>
      [track.title, track.artist, track.album, track.genre, track.mood].join(" ").toLowerCase().includes(lowered)
    );
  }, [activeNav, allTracks, query, selectedMood]);

  const queueIndex = queue.findIndex((track) => track.id === activeTrack?.id);
  const activeArtist = data?.artists.find((artist) => artist.name === activeTrack?.artist) ?? null;
  const mobileModes = siteContent.modes.filter((item) =>
    ["pulse", "search", "library", "auth"].includes(item.key)
  );

  const playTrack = (track: Track) => {
    setActiveTrack(track);
    setIsPlaying(Boolean(track.previewUrl));
  };

  const cycleTrack = (direction: 1 | -1) => {
    if (!queue.length) return;

    if (isShuffleEnabled && queue.length > 1) {
      const alternatives = queue.filter((track) => track.id !== activeTrack?.id);
      const nextTrack = alternatives[Math.floor(Math.random() * alternatives.length)] ?? queue[0];
      playTrack(nextTrack);
      return;
    }

    const nextIndex = queueIndex >= 0 ? (queueIndex + direction + queue.length) % queue.length : 0;
    playTrack(queue[nextIndex]);
  };

  const toggleLike = (trackId: string) => {
    const shouldLike = !likedTrackIds.includes(trackId);
    setLikedTrackIds((current) => (shouldLike ? [...current, trackId] : current.filter((id) => id !== trackId)));
    void toggleTrackLike(session, trackId, shouldLike);
  };

  const toggleFollow = (artistId: string) => {
    const shouldFollow = !followedArtistIds.includes(artistId);
    setFollowedArtistIds((current) =>
      shouldFollow ? [...current, artistId] : current.filter((id) => id !== artistId)
    );
    void toggleArtistFollow(session, artistId, shouldFollow);
  };

  const handleAuthSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsAuthLoading(true);

    try {
      if (authMode === "signup") {
        const { error } = await signUp(authForm.email, authForm.password, authForm.username);
        if (error) throw error;
        setAuthMessage("Проверь почту и подтверди регистрацию, если подтверждение включено в Supabase.");
      } else {
        const { error } = await signIn(authForm.email, authForm.password);
        if (error) throw error;
        setAuthMessage("Вход выполнен.");
      }
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : "Не удалось завершить авторизацию.");
    } finally {
      setIsAuthLoading(false);
    }
  };

  const saveQueueAsPlaylist = async () => {
    const trackIds = queuedTracks.map((track) => track.id);
    if (!trackIds.length) {
      return;
    }

    const cover = queuedTracks[0]?.cover || FALLBACK_COVER;
    const saved = await saveViewerPlaylist(session, {
      title: `Плейлист ${new Date().toLocaleDateString("ru-RU")}`,
      description: "Сохранённая очередь прослушивания",
      cover,
      gradient: "linear-gradient(135deg, #ff7a59, #2ad1c9)",
      trackIds
    });

    setViewerPlaylists((current) => [saved, ...current.filter((playlist) => playlist.id !== saved.id)]);
    setActiveNav("search");
  };

  const removePlaylist = async (playlistId: string) => {
    setViewerPlaylists((current) => current.filter((playlist) => playlist.id !== playlistId));
    await deleteViewerPlaylist(session, playlistId);
  };

  const handleCoverError = (event: SyntheticEvent<HTMLImageElement>) => {
    const image = event.currentTarget;
    if (image.dataset.fallbackApplied === "true") {
      return;
    }

    image.dataset.fallbackApplied = "true";
    image.src = FALLBACK_COVER;
  };

  const progressPercent = duration > 0 ? Math.min((currentTime / duration) * 100, 100) : 0;

  const seekAudio = (event: ChangeEvent<HTMLInputElement>) => {
    const audio = audioRef.current;
    if (!audio || !duration) {
      return;
    }

    const ratio = Number(event.currentTarget.value) / 100;
    const nextTime = duration * ratio;
    audio.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  if (!data) {
    return <div className="loading-shell" aria-hidden="true" />;
  }

  const authTitle =
    session ? siteContent.auth.connectedTitle : authMode === "signin" ? siteContent.auth.signinTitle : siteContent.auth.signupTitle;
  const authHint =
    session ? siteContent.auth.connectedHint : authMode === "signin" ? siteContent.auth.signinHint : siteContent.auth.signupHint;

  const renderMobileIcon = (key: NavKey) => {
    switch (key) {
      case "pulse":
        return (
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 18V6l11 6-11 6Z" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" />
          </svg>
        );
      case "search":
        return (
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="5" y="6" width="14" height="3" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.9" />
            <rect x="5" y="10.5" width="14" height="3" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.9" />
            <rect x="5" y="15" width="9" height="3" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.9" />
          </svg>
        );
      case "library":
        return (
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M12 19c4-2.7 6.5-5 6.5-8.2A3.8 3.8 0 0 0 12 8.4 3.8 3.8 0 0 0 5.5 10.8C5.5 14 8 16.3 12 19Z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinejoin="round"
            />
          </svg>
        );
      case "auth":
        return (
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="8" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.9" />
            <path d="M5.5 19c1.5-3 4-4.5 6.5-4.5S17 16 18.5 19" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
          </svg>
        );
      default:
        return null;
    }
  };

  return (
    <div className="app-shell" ref={shellRef}>
      <div className="live-background" aria-hidden="true">
        <span className="orb orb-a" />
        <span className="orb orb-b" />
        <span className="orb orb-c" />
        <span className="orb orb-d" />
        <span className="cursor-aura" />
        <span className="grid-noise" />
      </div>

      <aside className="sidebar">
        <div>
          <div className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 64 64" className="brand-icon" xmlns="http://www.w3.org/2000/svg">
              <defs>
                <linearGradient id="brand-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#ffd166" />
                  <stop offset="100%" stopColor="#ff7a59" />
                </linearGradient>
              </defs>
              <rect width="64" height="64" rx="18" fill="#171312" />
              <rect x="8" y="8" width="48" height="48" rx="16" fill="url(#brand-gradient)" />
              <path
                d="M20 39h8l6-14 4 8h6"
                fill="none"
                stroke="#171312"
                strokeWidth="5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <div className="brand-copy">
            <h1>{siteContent.brand.name}</h1>
            <p>{siteContent.brand.tagline}</p>
          </div>
        </div>

        <nav className="nav-panel">
          {siteContent.modes.map((item) => (
            <button
              key={item.key}
              className={item.key === activeNav ? "nav-item active" : "nav-item"}
              onClick={() => setActiveNav(item.key)}
            >
              <span>{item.label}</span>
              <small>{item.hint}</small>
            </button>
          ))}
        </nav>

        <section className="sidebar-card">
          <span className="eyebrow">Режим дня</span>
          <h3>Настрой волну вручную</h3>
          <p>Выбери настроение, чтобы быстро переключать атмосферу интерфейса.</p>
          <div className="mood-row">
            {siteContent.moods.map((mood) => (
              <button
                key={mood}
                className={mood === selectedMood ? "mood-pill active" : "mood-pill"}
                onClick={() => setSelectedMood(mood)}
              >
                {mood}
              </button>
            ))}
          </div>
        </section>
      </aside>

      <main className="content">
        {activeNav === "auth" ? (
          <section className="auth-view">
            <header className="hero auth-hero">
              <div className="hero-copy">
                <span className="eyebrow">{siteContent.auth.eyebrow}</span>
                <h2>{siteContent.auth.title}</h2>
                <p>{siteContent.auth.description}</p>
              </div>

              <div className="status-box">
                <span className="eyebrow">{siteContent.auth.panelTitle}</span>
                <strong>{session ? session.user.email : siteContent.auth.panelGuest}</strong>
                <p>{session ? siteContent.auth.panelUser : authHint}</p>
              </div>
            </header>

            <section className="auth-layout">
              <article className="auth-stage">
                <div className="auth-stage-copy">
                  <span className="eyebrow">Supabase Auth</span>
                  <h3>{authTitle}</h3>
                  <p>{authHint}</p>
                </div>

                {session ? (
                  <div className="account-stack">
                    <div className="account-chip">
                      <span>Email</span>
                      <strong>{session.user.email}</strong>
                    </div>
                    <button className="primary auth-submit" onClick={() => void signOut()}>
                      {siteContent.auth.signoutAction}
                    </button>
                  </div>
                ) : (
                  <form className="auth-form auth-stage-form" onSubmit={handleAuthSubmit}>
                    <input
                      type="email"
                      value={authForm.email}
                      placeholder={siteContent.auth.emailLabel}
                      onChange={(event) => setAuthForm((current) => ({ ...current, email: event.target.value }))}
                    />
                    <input
                      type="password"
                      value={authForm.password}
                      placeholder={siteContent.auth.passwordLabel}
                      onChange={(event) => setAuthForm((current) => ({ ...current, password: event.target.value }))}
                    />
                    {authMode === "signup" && (
                      <input
                        value={authForm.username}
                        placeholder={siteContent.auth.usernameLabel}
                        onChange={(event) => setAuthForm((current) => ({ ...current, username: event.target.value }))}
                      />
                    )}
                    <button className="primary full-width auth-submit" type="submit" disabled={isAuthLoading}>
                      {isAuthLoading
                        ? "Подключение..."
                        : authMode === "signin"
                          ? siteContent.auth.signinAction
                          : siteContent.auth.signupAction}
                    </button>
                    <button
                      className="ghost-button full-width"
                      type="button"
                      onClick={() => setAuthMode((current) => (current === "signin" ? "signup" : "signin"))}
                    >
                      {authMode === "signin" ? siteContent.auth.toggleToSignup : siteContent.auth.toggleToSignin}
                    </button>
                  </form>
                )}

                <p className="auth-message">{authMessage}</p>
              </article>

              <article className="auth-benefits">
                <span className="eyebrow">{siteContent.auth.syncTitle}</span>
                <div className="benefit-list">
                  {siteContent.auth.syncItems.map((item, index) => (
                    <div key={item} className="benefit-card" style={{ ["--delay" as string]: `${index * 120}ms` }}>
                      <strong>0{index + 1}</strong>
                      <p>{item}</p>
                    </div>
                  ))}
                </div>
              </article>
            </section>
          </section>
        ) : activeNav === "library" ? (
          <section className="library-view">
            <header className="section-head">
              <div>
                <span className="eyebrow">Избранное</span>
                <h3>Любимые треки</h3>
              </div>
            </header>

            {likedTracks.length ? (
              <section className="track-grid">
                {likedTracks.map((track) => (
                  <button
                    key={track.id}
                    className={activeTrack?.id === track.id ? "track-card active" : "track-card"}
                    onClick={() => playTrack(track)}
                    style={{ ["--accent" as string]: track.accent }}
                  >
                    <img src={track.cover || FALLBACK_COVER} alt={track.title} onError={handleCoverError} />
                    <div className="track-copy">
                      <strong>{track.title}</strong>
                      <span>{track.artist} • {track.duration}</span>
                      <small>{track.genre} • {track.mood} • {formatPlays(track.plays)} прослушиваний</small>
                    </div>
                    <div className="track-actions">
                      <span>♥ В избранном</span>
                      <button
                        className="ghost-button"
                        onClick={(event) => {
                          event.stopPropagation();
                          toggleLike(track.id);
                        }}
                      >
                        Убрать
                      </button>
                    </div>
                  </button>
                ))}
              </section>
            ) : (
              <section className="empty-section">
                <span className="eyebrow">Пусто</span>
                <h3>Пока нет избранных треков</h3>
                <p>Нажимай на сердечко у треков, и они будут появляться здесь.</p>
              </section>
            )}
          </section>
        ) : activeNav === "search" ? (
          <section className="playlist-view">
            <header className="section-head">
              <div>
                <span className="eyebrow">Плейлисты</span>
                <h3>Сборники и очереди</h3>
              </div>
            </header>

            <div className="section-head">
              <div />
              <button className="primary" type="button" onClick={saveQueueAsPlaylist} disabled={!queuedTracks.length}>
                Сохранить очередь
              </button>
            </div>

            {allPlaylists.length ? (
              <section className="playlist-grid">
                {allPlaylists.map((playlist) => (
                  <div key={playlist.id} className="playlist-card">
                    <div className="playlist-cover" style={{ background: playlist.gradient }}>
                      <img src={playlist.cover || FALLBACK_COVER} alt={playlist.title} onError={handleCoverError} />
                    </div>
                    <strong>{playlist.title}</strong>
                    <span>{playlist.description || `${playlist.trackIds.length} треков`}</span>
                    {playlist.isOwned && (
                      <button className="ghost-button" type="button" onClick={() => removePlaylist(playlist.id)}>
                        Удалить
                      </button>
                    )}
                  </div>
                ))}
              </section>
            ) : queuedTracks.length ? (
              <section className="playlist-detail">
                <span className="eyebrow">Текущая очередь</span>
                <h3>Быстрый плейлист</h3>
                <div className="playlist-track-list">
                  {queuedTracks.map((track) => (
                    <button
                      key={track.id}
                      className="queue-item"
                      onClick={() => playTrack(track)}
                    >
                      <span>{track.title} • {track.artist}</span>
                      <strong>{track.duration}</strong>
                    </button>
                  ))}
                </div>
              </section>
            ) : (
              <section className="empty-section">
                <span className="eyebrow">Пусто</span>
                <h3>Плейлистов пока нет</h3>
                <p>Добавляй треки в очередь или сохрани первые плейлисты, и они появятся в этом разделе.</p>
              </section>
            )}
          </section>
        ) : (
          <>
            <header className="hero">
              <div className="hero-copy">
                <span className="eyebrow">{siteContent.hero.eyebrow}</span>
                <h2>{siteContent.hero.title}</h2>
                <p>{siteContent.hero.description}</p>
              </div>

              <div className="search-box">
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Найти треки, артистов, альбомы, эфиры" />
                <div className="search-meta">
                  <span>{filteredTracks.length} результатов</span>
                  <span>Поиск по каталогу</span>
                </div>
              </div>
            </header>

            <section className="feature-grid">
              <article className={activeTrack ? "spotlight" : "spotlight empty-spotlight"}>
                {activeTrack ? (
                  <>
                    <div className="spotlight-copy">
                      <span className="eyebrow">Сейчас в фокусе</span>
                      <h3>{activeTrack.title}</h3>
                      <p>{activeTrack.artist} • {activeTrack.album}</p>
                      <div className="spotlight-meta">
                        <span>{activeTrack.genre}</span>
                        <span>{duration ? formatClock(duration) : activeTrack.duration}</span>
                      </div>
                      <div className="spotlight-actions">
                        <button className="primary" onClick={() => setIsPlaying((current) => !current)}>
                          {isPlaying ? "Пауза" : "Играть"}
                        </button>
                        <button className="secondary" onClick={() => toggleLike(activeTrack.id)}>
                          {likedTrackIds.includes(activeTrack.id) ? "Убрать лайк" : "В любимое"}
                        </button>
                        <button className="secondary" onClick={() => cycleTrack(1)}>
                          Следующий
                        </button>
                      </div>
                    </div>
                    <div className="spotlight-art">
                      <div
                        className="spotlight-art-glow"
                        style={{ backgroundImage: `url("${activeTrack.cover || FALLBACK_COVER}")` }}
                        aria-hidden="true"
                      />
                      <img src={activeTrack.cover || FALLBACK_COVER} alt={activeTrack.title} onError={handleCoverError} />
                    </div>
                  </>
                ) : (
                  <div className="empty-panel">
                    <span className="eyebrow">Пустое состояние</span>
                    <h3>Музыка пока не добавлена</h3>
                    <p>{siteContent.empty.tracks}</p>
                  </div>
                )}
              </article>

              <article className="stats-card">
                <span className="eyebrow">Твоя коллекция</span>
                <div className="stats-list">
                  {data.libraryStats.map((stat) => (
                    <div key={stat.label}>
                      <strong>{stat.value}</strong>
                      <span>{stat.label}</span>
                    </div>
                  ))}
                </div>
                {!likedTrackIds.length && <p className="inline-empty">{siteContent.empty.library}</p>}
              </article>
            </section>

            <section className="section-head">
              <div>
                <span className="eyebrow">{activeNav === "wave" ? "Алгоритм волн" : "Каталог"}</span>
                <h3>Реальные треки из базы</h3>
              </div>
            </section>

            {filteredTracks.length ? (
              <section className="track-grid">
                {filteredTracks.map((track) => (
                  <button
                    key={track.id}
                    className={activeTrack?.id === track.id ? "track-card active" : "track-card"}
                    onClick={() => playTrack(track)}
                    style={{ ["--accent" as string]: track.accent }}
                  >
                    <img src={track.cover} alt={track.title} />
                    <div className="track-copy">
                      <strong>{track.title}</strong>
                      <span>{track.artist} • {track.duration}</span>
                      <small>{track.genre} • {track.mood} • {formatPlays(track.plays)} прослушиваний</small>
                    </div>
                    <div className="track-actions">
                      <span>{likedTrackIds.includes(track.id) ? "♥ В любимом" : "+ В очередь"}</span>
                      <button
                        className="ghost-button"
                        onClick={(event) => {
                          event.stopPropagation();
                          if (!likedTrackIds.includes(track.id)) {
                            setQueue((current) => [track, ...current.filter((item) => item.id !== track.id)]);
                          }
                          toggleLike(track.id);
                        }}
                      >
                        {likedTrackIds.includes(track.id) ? "Лайк" : "Добавить"}
                      </button>
                    </div>
                  </button>
                ))}
              </section>
            ) : (
              <section className="empty-section compact-section">
                <p>{siteContent.empty.tracks}</p>
              </section>
            )}

            <section className="lower-grid">
              <article className="broadcast-panel">
                <span className="eyebrow">Эфир</span>
                <h3>Живые потоки</h3>
                {data.broadcasts.length ? data.broadcasts.map((broadcast) => (
                  <div key={broadcast.id} className="list-row">
                    <div>
                      <strong>{broadcast.title}</strong>
                      <span>{broadcast.host} • {broadcast.mood}</span>
                    </div>
                    <small>{broadcast.time}</small>
                  </div>
                )) : <p className="inline-empty">{siteContent.empty.broadcasts}</p>}
              </article>

              <article className="story-panel">
                <span className="eyebrow">Артисты</span>
                <h3>Подписки и профили</h3>
                {data.artists.length ? data.artists.map((artist) => (
                  <div key={artist.id} className="list-row">
                    <div>
                      <strong>{artist.name}</strong>
                      <span>{artist.listeners} • {artist.tag}</span>
                    </div>
                    <button className="ghost-button" onClick={() => toggleFollow(artist.id)}>
                      {followedArtistIds.includes(artist.id) ? "Отписаться" : "Подписаться"}
                    </button>
                  </div>
                )) : <p className="inline-empty">{siteContent.empty.artists}</p>}
              </article>
            </section>
          </>
        )}
      </main>

      {activeTrack && (
        <div className="desktop-bottom-player" aria-label="Нижний плеер">
          <div className="desktop-bottom-cover">
            <img src={activeTrack.cover || FALLBACK_COVER} alt={activeTrack.title} onError={handleCoverError} />
          </div>
          <div className="desktop-bottom-copy">
            <strong>{activeTrack.title}</strong>
            <span>{activeTrack.artist}</span>
            <small>{activeTrack.album}</small>
          </div>
          <div className="desktop-bottom-progress">
            <input
              type="range"
              min="0"
              max="100"
              step="0.1"
              value={progressPercent}
              onChange={seekAudio}
              style={{ ["--progress" as string]: `${progressPercent}%` }}
              aria-label="Перемотать трек"
            />
            <div className="desktop-progress-meta">
              <small>{formatClock(currentTime)}</small>
              <small>{formatClock(duration || 0)}</small>
            </div>
          </div>
          <div className="desktop-bottom-actions">
            <button
              type="button"
              className={isShuffleEnabled ? "desktop-icon-button active" : "desktop-icon-button"}
              onClick={() => setIsShuffleEnabled((current) => !current)}
              aria-label="Перемешивание"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 7h3l4 5 4-5h5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                <path d="m17 5 3 2-3 2" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M4 17h3l2.5-3.1" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M14.5 14 17 17h3" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                <path d="m17 15 3 2-3 2" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button type="button" className="desktop-icon-button" onClick={() => cycleTrack(-1)} aria-label="Назад">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M15.5 6 8.5 12l7 6V6Z" fill="currentColor" />
              </svg>
            </button>
            <button
              type="button"
              className={likedTrackIds.includes(activeTrack.id) ? "desktop-icon-button active" : "desktop-icon-button"}
              aria-label="Лайк"
              onClick={() => toggleLike(activeTrack.id)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M12 19c4-2.7 6.5-5 6.5-8.2A3.8 3.8 0 0 0 12 8.4 3.8 3.8 0 0 0 5.5 10.8C5.5 14 8 16.3 12 19Z"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <button
              type="button"
              className="desktop-icon-button play"
              aria-label={isPlaying ? "Пауза" : "Играть"}
              onClick={() => setIsPlaying((current) => !current)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                {isPlaying ? (
                  <>
                    <rect x="7" y="6" width="3.5" height="12" rx="1.2" fill="currentColor" />
                    <rect x="13.5" y="6" width="3.5" height="12" rx="1.2" fill="currentColor" />
                  </>
                ) : (
                  <path d="M8 6v12l10-6-10-6Z" fill="currentColor" />
                )}
              </svg>
            </button>
            <button type="button" className="desktop-icon-button" onClick={() => cycleTrack(1)} aria-label="Дальше">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m8.5 6 7 6-7 6V6Z" fill="currentColor" />
              </svg>
            </button>
            <button
              type="button"
              className={isRepeatEnabled ? "desktop-icon-button active" : "desktop-icon-button"}
              onClick={() => setIsRepeatEnabled((current) => !current)}
              aria-label="Повтор"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M7 7h9a3 3 0 0 1 0 6H9" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                <path d="m14 5 2 2-2 2" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M17 17H8a3 3 0 0 1 0-6h7" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                <path d="m10 15-2 2 2 2" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>
        </div>
      )}

      {activeTrack && (
        <>
          <div
            className="mobile-player-bar"
            onClick={() => setIsMobilePlayerOpen(true)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                setIsMobilePlayerOpen(true);
              }
            }}
            role="button"
            tabIndex={0}
            aria-label="Открыть мобильный плеер"
          >
            <img src={activeTrack.cover || FALLBACK_COVER} alt={activeTrack.title} onError={handleCoverError} />
            <div className="mobile-player-copy">
              <strong>{activeTrack.title}</strong>
              <span>{activeTrack.artist}</span>
            </div>
            <div className="mobile-player-actions">
              <button
                type="button"
                className="mobile-icon-button play"
                aria-label={isPlaying ? "Пауза" : "Играть"}
                onClick={(event) => {
                  event.stopPropagation();
                  setIsPlaying((current) => !current);
                }}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  {isPlaying ? (
                    <>
                      <rect x="7" y="6" width="3.5" height="12" rx="1.2" fill="currentColor" />
                      <rect x="13.5" y="6" width="3.5" height="12" rx="1.2" fill="currentColor" />
                    </>
                  ) : (
                    <path d="M8 6v12l10-6-10-6Z" fill="currentColor" />
                  )}
                </svg>
              </button>
            </div>
          </div>

          <div className={isMobilePlayerOpen ? "mobile-player-sheet open" : "mobile-player-sheet"}>
            <div className="mobile-player-topline">
              <span className="eyebrow">Сейчас играет</span>
              <button type="button" className="ghost-button mobile-hide-button" onClick={() => setIsMobilePlayerOpen(false)}>
                Скрыть
              </button>
            </div>
            <div className="mobile-player-art">
              <img src={activeTrack.cover || FALLBACK_COVER} alt={activeTrack.title} onError={handleCoverError} />
            </div>
            <div className="mobile-player-sheet-copy">
              <h3>{activeTrack.title}</h3>
              <p>{activeTrack.artist}</p>
              <span>{activeTrack.album}</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              step="0.1"
              value={progressPercent}
              onChange={seekAudio}
              style={{ ["--progress" as string]: `${progressPercent}%` }}
              className="mobile-player-progress"
              aria-label="Перемотать трек"
            />
            <div className="mobile-progress-meta">
              <small>{formatClock(currentTime)}</small>
              <small>{formatClock(duration || 0)}</small>
            </div>
            <div className="mobile-player-transport">
              <button
                type="button"
                className={isShuffleEnabled ? "mobile-circle-button active" : "mobile-circle-button"}
                onClick={() => setIsShuffleEnabled((current) => !current)}
                aria-label="Перемешивание"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 7h3l4 5 4-5h5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="m17 5 3 2-3 2" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M4 17h3l2.5-3.1" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M14.5 14 17 17h3" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="m17 15 3 2-3 2" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <button type="button" className="mobile-circle-button" onClick={() => cycleTrack(-1)} aria-label="Назад">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M15.5 6 8.5 12l7 6V6Z" fill="currentColor" />
                </svg>
              </button>
              <button
                type="button"
                className="mobile-circle-button play"
                onClick={() => setIsPlaying((current) => !current)}
                aria-label={isPlaying ? "Пауза" : "Играть"}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  {isPlaying ? (
                    <>
                      <rect x="7" y="6" width="3.5" height="12" rx="1.2" fill="currentColor" />
                      <rect x="13.5" y="6" width="3.5" height="12" rx="1.2" fill="currentColor" />
                    </>
                  ) : (
                    <path d="M8 6v12l10-6-10-6Z" fill="currentColor" />
                  )}
                </svg>
              </button>
              <button type="button" className="mobile-circle-button" onClick={() => cycleTrack(1)} aria-label="Дальше">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m8.5 6 7 6-7 6V6Z" fill="currentColor" />
                </svg>
              </button>
              <button
                type="button"
                className={isRepeatEnabled ? "mobile-circle-button active" : "mobile-circle-button"}
                onClick={() => setIsRepeatEnabled((current) => !current)}
                aria-label="Повтор"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M7 7h9a3 3 0 0 1 0 6H9" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="m14 5 2 2-2 2" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M17 17H8a3 3 0 0 1 0-6h7" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="m10 15-2 2 2 2" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
            <div className="mobile-player-secondary">
              <button
                type="button"
                className={likedTrackIds.includes(activeTrack.id) ? "mobile-secondary-button active" : "mobile-secondary-button"}
                onClick={() => toggleLike(activeTrack.id)}
              >
                В любимое
              </button>
              <button
                type="button"
                className="mobile-secondary-button"
                onClick={() => setQueue((current) => [activeTrack, ...current.filter((item) => item.id !== activeTrack.id)])}
              >
                В очередь
              </button>
            </div>
          </div>
          <button
            type="button"
            className={isMobilePlayerOpen ? "mobile-player-backdrop open" : "mobile-player-backdrop"}
            aria-label="Закрыть мобильный плеер"
            onClick={() => setIsMobilePlayerOpen(false)}
          />
        </>
      )}

      <nav className={isMobilePlayerOpen ? "mobile-bottom-nav hidden" : "mobile-bottom-nav"} aria-label="Мобильная навигация">
        {mobileModes.map((item) => (
          <button
            key={item.key}
            type="button"
            className={item.key === activeNav ? "mobile-nav-item active" : "mobile-nav-item"}
            onClick={() => setActiveNav(item.key)}
          >
            <span className="mobile-nav-icon">{renderMobileIcon(item.key)}</span>
            <span>{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
