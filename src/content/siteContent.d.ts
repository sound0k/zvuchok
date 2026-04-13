export type SiteContent = {
  brand: {
    name: string;
    tagline: string;
  };
  hero: {
    eyebrow: string;
    title: string;
    description: string;
  };
  modes: Array<{
    key: "pulse" | "wave" | "library" | "radio" | "search" | "auth";
    label: string;
    hint: string;
  }>;
  moods: string[];
  empty: {
    tracks: string;
    playlists: string;
    broadcasts: string;
    stories: string;
    artists: string;
    queue: string;
    library: string;
  };
  auth: {
    eyebrow: string;
    title: string;
    description: string;
    connectedTitle: string;
    signinTitle: string;
    signupTitle: string;
    connectedHint: string;
    signinHint: string;
    signupHint: string;
    emailLabel: string;
    passwordLabel: string;
    usernameLabel: string;
    signinAction: string;
    signupAction: string;
    toggleToSignup: string;
    toggleToSignin: string;
    signoutAction: string;
    panelTitle: string;
    panelGuest: string;
    panelUser: string;
    syncTitle: string;
    syncItems: string[];
  };
};

export const siteContent: SiteContent;
