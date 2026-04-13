export type NavKey = "pulse" | "wave" | "library" | "radio" | "search" | "auth";

export type Track = {
  id: string;
  title: string;
  artist: string;
  album: string;
  cover: string;
  duration: string;
  genre: string;
  mood: string;
  plays: number;
  accent: string;
  previewUrl?: string;
};

export type Artist = {
  id: string;
  name: string;
  listeners: string;
  tag: string;
  avatar: string;
};

export type Playlist = {
  id: string;
  title: string;
  description: string;
  cover: string;
  gradient: string;
  trackIds: string[];
  isOwned?: boolean;
};

export type Broadcast = {
  id: string;
  title: string;
  host: string;
  mood: string;
  time: string;
};

export type StoryCard = {
  id: string;
  title: string;
  description: string;
  meta: string;
};

export type LibraryStat = {
  label: string;
  value: string;
};

export type AppData = {
  featuredTracks: Track[];
  freshTracks: Track[];
  artists: Artist[];
  playlists: Playlist[];
  broadcasts: Broadcast[];
  stories: StoryCard[];
  libraryStats: LibraryStat[];
};

export type ViewerState = {
  likedTrackIds: string[];
  followedArtistIds: string[];
  playlists: Playlist[];
};

export type CreatorRelease = {
  albumId: string;
  artistId: string;
  artistName: string;
  albumTitle: string;
  coverUrl: string;
  trackId: string;
  trackTitle: string;
  audioUrl: string;
  releasedAt: string;
};

export type RepoMusicTrack = {
  title: string;
  artist: string;
  src: string;
  cover: string;
  album?: string;
  duration?: string;
  genre?: string;
  mood?: string;
  accent?: string;
};
