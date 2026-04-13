import { AppData } from "../types/music";

export const mockData: AppData = {
  featuredTracks: [],
  freshTracks: [],
  artists: [],
  playlists: [],
  broadcasts: [],
  stories: [],
  libraryStats: [
    { label: "Сохранено треков", value: "0" },
    { label: "Плейлистов", value: "0" },
    { label: "Любимых артистов", value: "0" },
    { label: "Часов прослушивания", value: "0" }
  ]
};
