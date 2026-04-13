import { Session } from "@supabase/supabase-js";
import { mockData } from "../data/mockData";
import { AppData, CreatorRelease, Playlist, RepoMusicTrack, Track, ViewerState } from "../types/music";
import { supabase } from "./supabase";

const STORAGE_KEYS = {
  likes: "zvuchok-liked-track-ids",
  follows: "zvuchok-followed-artist-ids",
  playlists: "zvuchok-playlists"
} as const;

const normalizeTrack = (row: Record<string, unknown>): Track => ({
  id: String(row.id),
  title: String(row.title ?? ""),
  artist: String(row.artist_name ?? "Неизвестный артист"),
  album: String(row.album_title ?? "Сингл"),
  cover: String(row.cover_url ?? ""),
  duration: String(row.duration_label ?? "0:00"),
  genre: String(row.genre ?? "mixed"),
  mood: String(row.mood ?? "нейтральное"),
  plays: Number(row.plays ?? 0),
  accent: String(row.accent_color ?? "#ff7a59"),
  previewUrl: row.preview_url ? String(row.preview_url) : undefined
});

const normalizePlaylist = (row: Record<string, unknown>): Playlist => ({
  id: String(row.id),
  title: String(row.title ?? ""),
  description: String(row.description ?? ""),
  cover: String(row.cover_url ?? ""),
  gradient: String(row.gradient ?? "linear-gradient(135deg, #ff7a59, #2ad1c9)"),
  trackIds: Array.isArray(row.track_ids) ? row.track_ids.map(String) : [],
  isOwned: true
});

const canUseStorage = () => typeof window !== "undefined" && typeof window.localStorage !== "undefined";

const readJsonStorage = <T>(key: string, fallback: T): T => {
  if (!canUseStorage()) {
    return fallback;
  }

  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};

const writeJsonStorage = <T>(key: string, value: T) => {
  if (!canUseStorage()) {
    return;
  }

  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    return;
  }
};

const readViewerPlaylists = (): Playlist[] =>
  readJsonStorage<Playlist[]>(STORAGE_KEYS.playlists, []).map((playlist) => ({
    ...playlist,
    isOwned: true
  }));

const normalizeUsername = (value: string, email?: string) => {
  const fallback = email?.split("@")[0] ?? "zvuchok-user";
  const normalized = (value || fallback)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9а-яё_-]+/gi, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30);

  return normalized || "zvuchok-user";
};

export const readLocalViewerState = (): ViewerState => ({
  likedTrackIds: readJsonStorage<string[]>(STORAGE_KEYS.likes, []),
  followedArtistIds: readJsonStorage<string[]>(STORAGE_KEYS.follows, []),
  playlists: readViewerPlaylists()
});

const withBaseUrl = (value: string) => {
  const baseUrl = import.meta.env.BASE_URL ?? "/";
  const normalizedBase = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  const normalizedValue = value.startsWith("/") ? value.slice(1) : value;
  return `${normalizedBase}${normalizedValue}`;
};

const normalizeRepoAsset = (value: string, prefix = "") => {
  if (!value) {
    return "";
  }

  if (/^https?:\/\//i.test(value)) {
    return value;
  }

  const normalizedPrefix = prefix.replace(/^\/+|\/+$/g, "");
  const normalizedValue = value.replace(/^\/+/, "");
  const path = normalizedPrefix ? `${normalizedPrefix}/${normalizedValue}` : normalizedValue;
  return withBaseUrl(path);
};

const makeRepoTrackId = (track: RepoMusicTrack) => {
  const raw = `${track.artist ?? ""}::${track.title ?? ""}::${track.src ?? ""}`.trim().toLowerCase();
  return `repo-track-${raw.replace(/[^a-z0-9а-яё]+/gi, "-").replace(/^-+|-+$/g, "") || "item"}`;
};

const normalizeRepoTrack = (track: RepoMusicTrack, index: number, assetPrefix = ""): Track => ({
  id: makeRepoTrackId(track),
  title: String(track.title ?? "").trim(),
  artist: String(track.artist ?? "Неизвестный артист").trim(),
  album: String(track.album ?? "Сингл").trim(),
  cover: normalizeRepoAsset(String(track.cover ?? ""), assetPrefix),
  duration: String(track.duration ?? "0:00"),
  genre: String(track.genre ?? "mixed"),
  mood: String(track.mood ?? "neutral"),
  plays: 0,
  accent: String(track.accent ?? "#ff7a59"),
  previewUrl: normalizeRepoAsset(String(track.src ?? ""), assetPrefix)
});

async function loadRepoMusic(): Promise<Track[]> {
  const candidates = [
    { manifestPath: withBaseUrl("music.json"), assetPrefix: "" },
    { manifestPath: withBaseUrl("docs/music.json"), assetPrefix: "docs" }
  ];

  for (const candidate of candidates) {
    try {
      const response = await fetch(candidate.manifestPath, { cache: "no-store" });
      if (!response.ok) {
        continue;
      }

      const data = (await response.json()) as unknown;
      if (!Array.isArray(data) || data.length === 0) {
        continue;
      }

      const tracks = data
        .filter((item): item is RepoMusicTrack => {
          if (!item || typeof item !== "object") {
            return false;
          }

          const row = item as Record<string, unknown>;
          return typeof row.title === "string" && typeof row.artist === "string" && typeof row.src === "string";
        })
        .map((item, index) => normalizeRepoTrack(item, index, candidate.assetPrefix))
        .filter((track) => Boolean(track.title) && Boolean(track.artist) && Boolean(track.previewUrl));

      if (tracks.length > 0) {
        return tracks;
      }
    } catch {
      continue;
    }
  }

  return [];
}

export async function loadAppData(): Promise<AppData> {
  const repoTracks = await loadRepoMusic();
  if (repoTracks.length > 0) {
    const artists = Array.from(new Map(repoTracks.map((track, index) => [
      track.artist,
      {
        id: `repo-artist-${index + 1}`,
        name: track.artist,
        listeners: "локальный релиз",
        tag: "независимый артист",
        avatar: track.cover
      }
    ])).values()).slice(0, 3);

    return {
      ...mockData,
      featuredTracks: repoTracks.slice(0, 3),
      freshTracks: repoTracks.slice(0, 12),
      artists,
      libraryStats: [
        { label: "Сохранено треков", value: String(repoTracks.length) },
        { label: "Плейлистов", value: "0" },
        { label: "Любимых артистов", value: String(artists.length) },
        { label: "Часов прослушивания", value: "0" }
      ]
    };
  }

  if (!supabase) {
    return mockData;
  }

  try {
    const [featuredResult, freshResult, artistResult, playlistResult] = await Promise.all([
      supabase.from("catalog_tracks").select("*").order("rank_score", { ascending: false }).limit(3),
      supabase.from("catalog_tracks").select("*").order("released_at", { ascending: false }).limit(3),
      supabase.from("artist_spotlight").select("*").limit(3),
      supabase.from("editorial_playlists").select("*").limit(3)
    ]);

    if (featuredResult.error || freshResult.error || artistResult.error || playlistResult.error) {
      return mockData;
    }

    return {
      ...mockData,
      featuredTracks: (featuredResult.data ?? []).map(normalizeTrack),
      freshTracks: (freshResult.data ?? []).map(normalizeTrack),
      artists: (artistResult.data ?? []).map((row) => ({
        id: String(row.id),
        name: String(row.name ?? ""),
        listeners: String(row.monthly_listeners ?? "0"),
        tag: String(row.tagline ?? ""),
        avatar: String(row.avatar_url ?? "")
      })),
      playlists: (playlistResult.data ?? []).map(normalizePlaylist)
    };
  } catch {
    return mockData;
  }
}

export async function ensureProfile(session: Session | null) {
  if (!supabase || !session?.user) {
    return;
  }

  const username = normalizeUsername(String(session.user.user_metadata.username ?? ""), session.user.email);

  await supabase.from("profiles").upsert({
    id: session.user.id,
    username,
    display_name: String(session.user.user_metadata.display_name ?? username)
  });
}

export async function loadViewerState(session: Session | null): Promise<ViewerState> {
  const localState = readLocalViewerState();
  const localLikedTrackIds = localState.likedTrackIds;
  const localFollowedArtistIds = localState.followedArtistIds;
  const localPlaylists = localState.playlists;

  if (!supabase || !session?.user) {
    return {
      likedTrackIds: localLikedTrackIds,
      followedArtistIds: localFollowedArtistIds,
      playlists: localPlaylists
    };
  }

  const [likesResult, savedTracksResult, followsResult, playlistsResult, userPlaylistsResult] = await Promise.all([
    supabase.from("likes").select("track_id").eq("profile_id", session.user.id),
    supabase.from("saved_tracks").select("track_ref").eq("profile_id", session.user.id),
    supabase.from("follows").select("artist_id").eq("profile_id", session.user.id),
    supabase
      .from("playlists")
      .select(
        `
        id,
        title,
        description,
        cover_url,
        gradient,
        playlist_tracks(track_id, position)
      `
      )
      .eq("owner_id", session.user.id)
      .eq("is_editorial", false),
    supabase
      .from("user_playlists")
      .select(
        `
        id,
        title,
        description,
        cover_url,
        gradient,
        user_playlist_tracks(track_ref, position)
      `
      )
      .eq("owner_id", session.user.id)
  ]);

  const remoteLikedTrackIds = (likesResult.data ?? []).map((row) => String(row.track_id));
  const savedTrackIds = (savedTracksResult.data ?? []).map((row) => String(row.track_ref));
  const remoteFollowedArtistIds = (followsResult.data ?? []).map((row) => String(row.artist_id));
  const remotePlaylists = (playlistsResult.data ?? []).map((row) => ({
    id: String(row.id),
    title: String(row.title ?? ""),
    description: String(row.description ?? ""),
    cover: String(row.cover_url ?? ""),
    gradient: String(row.gradient ?? "linear-gradient(135deg, #ff7a59, #2ad1c9)"),
    trackIds: Array.isArray(row.playlist_tracks)
      ? [...row.playlist_tracks]
          .sort((left, right) => Number(left.position ?? 0) - Number(right.position ?? 0))
          .map((track) => String(track.track_id))
      : [],
    isOwned: true
  }));
  const remoteUserPlaylists = (userPlaylistsResult.data ?? []).map((row) => ({
    id: String(row.id),
    title: String(row.title ?? ""),
    description: String(row.description ?? ""),
    cover: String(row.cover_url ?? ""),
    gradient: String(row.gradient ?? "linear-gradient(135deg, #ff7a59, #2ad1c9)"),
    trackIds: Array.isArray(row.user_playlist_tracks)
      ? [...row.user_playlist_tracks]
          .sort((left, right) => Number(left.position ?? 0) - Number(right.position ?? 0))
          .map((track) => String(track.track_ref))
      : [],
    isOwned: true
  }));

  const likedTrackIds = Array.from(new Set([...localLikedTrackIds, ...remoteLikedTrackIds, ...savedTrackIds]));
  const followedArtistIds = Array.from(new Set([...localFollowedArtistIds, ...remoteFollowedArtistIds]));
  const playlists = [
    ...localPlaylists.filter(
      (playlist) =>
        !remotePlaylists.some((remotePlaylist) => remotePlaylist.id === playlist.id) &&
        !remoteUserPlaylists.some((remotePlaylist) => remotePlaylist.id === playlist.id)
    ),
    ...remoteUserPlaylists,
    ...remotePlaylists
  ];

  if (likesResult.error || savedTracksResult.error || followsResult.error || playlistsResult.error || userPlaylistsResult.error) {
    return {
      likedTrackIds: localLikedTrackIds,
      followedArtistIds: localFollowedArtistIds,
      playlists: localPlaylists
    };
  }

  writeJsonStorage(STORAGE_KEYS.likes, likedTrackIds);
  writeJsonStorage(STORAGE_KEYS.follows, followedArtistIds);
  writeJsonStorage(STORAGE_KEYS.playlists, playlists);

  return {
    likedTrackIds,
    followedArtistIds,
    playlists
  };
}

export async function toggleTrackLike(session: Session | null, trackId: string, shouldLike: boolean) {
  const nextLiked = shouldLike
    ? Array.from(new Set([...readJsonStorage<string[]>(STORAGE_KEYS.likes, []), trackId]))
    : readJsonStorage<string[]>(STORAGE_KEYS.likes, []).filter((id) => id !== trackId);
  writeJsonStorage(STORAGE_KEYS.likes, nextLiked);

  if (trackId.startsWith("repo-track-")) {
    if (!supabase || !session?.user) {
      return;
    }

    if (shouldLike) {
      await supabase.from("saved_tracks").upsert({ profile_id: session.user.id, track_ref: trackId });
      return;
    }

    await supabase.from("saved_tracks").delete().eq("profile_id", session.user.id).eq("track_ref", trackId);
    return;
  }

  if (!supabase || !session?.user) {
    return;
  }

  if (shouldLike) {
    await supabase.from("likes").upsert({ profile_id: session.user.id, track_id: trackId });
    return;
  }

  await supabase.from("likes").delete().eq("profile_id", session.user.id).eq("track_id", trackId);
}

export async function toggleArtistFollow(session: Session | null, artistId: string, shouldFollow: boolean) {
  const nextFollowed = shouldFollow
    ? Array.from(new Set([...readJsonStorage<string[]>(STORAGE_KEYS.follows, []), artistId]))
    : readJsonStorage<string[]>(STORAGE_KEYS.follows, []).filter((id) => id !== artistId);
  writeJsonStorage(STORAGE_KEYS.follows, nextFollowed);

  if (!supabase || !session?.user) {
    return;
  }

  if (shouldFollow) {
    await supabase.from("follows").upsert({ profile_id: session.user.id, artist_id: artistId });
    return;
  }

  await supabase.from("follows").delete().eq("profile_id", session.user.id).eq("artist_id", artistId);
}

export async function createRoutePlaylist(session: Session | null, title: string, description: string, trackIds: string[]) {
  if (!supabase || !session?.user) {
    return null;
  }

  const { data: playlist, error } = await supabase
    .from("playlists")
    .insert({
      owner_id: session.user.id,
      title,
      description,
      visibility: "private",
      is_editorial: false
    })
    .select("id")
    .single();

  if (error || !playlist) {
    return null;
  }

  if (trackIds.length > 0) {
    await supabase.from("playlist_tracks").insert(
      trackIds.map((trackId, index) => ({
        playlist_id: playlist.id,
        track_id: trackId,
        position: index + 1
      }))
    );
  }

  return playlist.id as string;
}

export async function saveViewerPlaylist(
  session: Session | null,
  playlist: Omit<Playlist, "id"> & { id?: string }
): Promise<Playlist> {
  const normalized: Playlist = {
    id: playlist.id ?? `playlist-${Date.now()}`,
    title: playlist.title.trim() || "Мой плейлист",
    description: playlist.description.trim(),
    cover: playlist.cover,
    gradient: playlist.gradient || "linear-gradient(135deg, #ff7a59, #2ad1c9)",
    trackIds: Array.from(new Set(playlist.trackIds)),
    isOwned: true
  };

  const currentLocalPlaylists = readViewerPlaylists();
  const nextLocalPlaylists = [
    normalized,
    ...currentLocalPlaylists.filter((item) => item.id !== normalized.id)
  ];
  writeJsonStorage(STORAGE_KEYS.playlists, nextLocalPlaylists);

  if (!supabase || !session?.user) {
    return normalized;
  }

  const hasRepoTracks = normalized.trackIds.some((trackId) => trackId.startsWith("repo-track-"));

  if (hasRepoTracks) {
    const { data: savedPlaylist, error } = await supabase
      .from("user_playlists")
      .upsert(
        {
          id: normalized.id.startsWith("playlist-") ? undefined : normalized.id,
          owner_id: session.user.id,
          title: normalized.title,
          description: normalized.description,
          cover_url: normalized.cover,
          gradient: normalized.gradient
        },
        { onConflict: "id" }
      )
      .select("id")
      .single();

    if (error || !savedPlaylist) {
      return normalized;
    }

    await supabase.from("user_playlist_tracks").delete().eq("playlist_id", savedPlaylist.id);

    if (normalized.trackIds.length) {
      await supabase.from("user_playlist_tracks").insert(
        normalized.trackIds.map((trackId, index) => ({
          playlist_id: savedPlaylist.id,
          track_ref: trackId,
          position: index + 1
        }))
      );
    }

    const persisted = { ...normalized, id: String(savedPlaylist.id) };
    writeJsonStorage(
      STORAGE_KEYS.playlists,
      [persisted, ...currentLocalPlaylists.filter((item) => item.id !== normalized.id && item.id !== persisted.id)]
    );

    return persisted;
  }

  const { data: savedPlaylist, error } = await supabase
    .from("playlists")
    .upsert(
      {
        id: normalized.id.startsWith("playlist-") ? undefined : normalized.id,
        owner_id: session.user.id,
        title: normalized.title,
        description: normalized.description,
        cover_url: normalized.cover,
        gradient: normalized.gradient,
        visibility: "private",
        is_editorial: false
      },
      { onConflict: "id" }
    )
    .select("id")
    .single();

  if (error || !savedPlaylist) {
    return normalized;
  }

  await supabase.from("playlist_tracks").delete().eq("playlist_id", savedPlaylist.id);

  if (normalized.trackIds.length) {
    await supabase.from("playlist_tracks").insert(
      normalized.trackIds.map((trackId, index) => ({
        playlist_id: savedPlaylist.id,
        track_id: trackId,
        position: index + 1
      }))
    );
  }

  const persisted = { ...normalized, id: String(savedPlaylist.id) };
  writeJsonStorage(
    STORAGE_KEYS.playlists,
    [persisted, ...currentLocalPlaylists.filter((item) => item.id !== normalized.id && item.id !== persisted.id)]
  );

  return persisted;
}

export async function deleteViewerPlaylist(session: Session | null, playlistId: string) {
  writeJsonStorage(
    STORAGE_KEYS.playlists,
    readViewerPlaylists().filter((playlist) => playlist.id !== playlistId)
  );

  if (!supabase || !session?.user) {
    return;
  }

  await supabase.from("playlists").delete().eq("id", playlistId).eq("owner_id", session.user.id);
  await supabase.from("user_playlists").delete().eq("id", playlistId).eq("owner_id", session.user.id);
}

const slugify = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9а-яё]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);

const fileExtension = (fileName: string) => fileName.split(".").pop()?.toLowerCase() ?? "bin";

async function uploadPublicAsset(bucket: "covers" | "tracks", session: Session, file: File) {
  if (!supabase) {
    throw new Error("Supabase не настроен");
  }

  const path = `${session.user.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.${fileExtension(file.name)}`;
  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    cacheControl: "3600",
    upsert: false
  });

  if (error) {
    throw error;
  }

  const { data } = supabase.storage.from(bucket).getPublicUrl(path);
  return data.publicUrl;
}

async function ensureCreatorArtist(session: Session, artistName: string, coverUrl: string) {
  if (!supabase) {
    throw new Error("Supabase не настроен");
  }

  const artistSlug = `${slugify(artistName)}-${session.user.id.slice(0, 8)}`;
  const { data: existing } = await supabase.from("artists").select("id").eq("slug", artistSlug).maybeSingle();

  if (existing?.id) {
    return existing.id as string;
  }

  const { data, error } = await supabase
    .from("artists")
    .insert({
      owner_id: session.user.id,
      slug: artistSlug,
      name: artistName,
      cover_url: coverUrl,
      avatar_url: coverUrl,
      tagline: "независимый артист",
      monthly_listeners: "новый релиз"
    })
    .select("id")
    .single();

  if (error || !data) {
    throw error ?? new Error("Не удалось создать артиста");
  }

  return data.id as string;
}

type UploadReleaseInput = {
  artistName: string;
  albumTitle: string;
  trackTitle: string;
  genre: string;
  mood: string;
  durationLabel: string;
  coverFile: File;
  audioFile?: File | null;
  audioUrl?: string;
};

export async function uploadRelease(session: Session | null, input: UploadReleaseInput) {
  if (!supabase || !session?.user) {
    throw new Error("Нужен активный аккаунт Supabase");
  }

  const coverUrl = await uploadPublicAsset("covers", session, input.coverFile);
  const externalAudioUrl = input.audioUrl?.trim();
  const audioUrl =
    externalAudioUrl && /^https?:\/\//i.test(externalAudioUrl)
      ? externalAudioUrl
      : input.audioFile
        ? await uploadPublicAsset("tracks", session, input.audioFile)
        : null;

  if (!audioUrl) {
    throw new Error("Нужна прямая ссылка на аудиофайл или локальный аудиофайл.");
  }

  const artistId = await ensureCreatorArtist(session, input.artistName, coverUrl);

  const { data: album, error: albumError } = await supabase
    .from("albums")
    .insert({
      artist_id: artistId,
      title: input.albumTitle,
      cover_url: coverUrl,
      release_type: "single",
      accent_color: "#2ad1c9"
    })
    .select("id")
    .single();

  if (albumError || !album) {
    throw albumError ?? new Error("Не удалось создать релиз");
  }

  const { error: trackError } = await supabase.from("tracks").insert({
    album_id: album.id,
    title: input.trackTitle,
    duration_label: input.durationLabel || "3:00",
    audio_url: audioUrl,
    preview_url: audioUrl,
    cover_url: coverUrl,
    genre: input.genre || "mixed",
    mood: input.mood || "neutral",
    accent_color: "#2ad1c9",
    released_at: new Date().toISOString().slice(0, 10),
    rank_score: 10
  });

  if (trackError) {
    throw trackError;
  }
}

export async function loadCreatorReleases(session: Session | null): Promise<CreatorRelease[]> {
  if (!supabase || !session?.user) {
    return [];
  }

  const { data, error } = await supabase
    .from("albums")
    .select(
      `
      id,
      title,
      cover_url,
      released_at,
      artists!inner(id, name, owner_id),
      tracks(id, title, audio_url)
    `
    )
    .eq("artists.owner_id", session.user.id)
    .order("created_at", { ascending: false });

  if (error || !data) {
    return [];
  }

  return data.flatMap((album) => {
    const artist = Array.isArray(album.artists) ? album.artists[0] : album.artists;
    if (!artist) {
      return [];
    }

    return (album.tracks ?? []).map((track) => ({
      albumId: String(album.id),
      artistId: String(artist.id),
      artistName: String(artist.name),
      albumTitle: String(album.title),
      coverUrl: String(album.cover_url ?? ""),
      trackId: String(track.id),
      trackTitle: String(track.title ?? ""),
      audioUrl: String(track.audio_url ?? ""),
      releasedAt: String(album.released_at ?? "")
    }));
  });
}

const storagePathFromUrl = (bucket: "covers" | "tracks", url: string) => {
  const marker = `/object/public/${bucket}/`;
  const index = url.indexOf(marker);
  return index >= 0 ? url.slice(index + marker.length) : null;
};

export async function deleteCreatorRelease(session: Session | null, release: CreatorRelease) {
  if (!supabase || !session?.user) {
    throw new Error("Нужен активный аккаунт Supabase");
  }

  const audioPath = storagePathFromUrl("tracks", release.audioUrl);
  const coverPath = storagePathFromUrl("covers", release.coverUrl);

  if (audioPath) {
    await supabase.storage.from("tracks").remove([audioPath]);
  }

  if (coverPath) {
    await supabase.storage.from("covers").remove([coverPath]);
  }

  await supabase.from("albums").delete().eq("id", release.albumId);
}
