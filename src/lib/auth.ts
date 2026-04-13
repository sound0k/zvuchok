import { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";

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

export async function getSession(): Promise<Session | null> {
  if (!supabase) {
    return null;
  }

  const { data } = await supabase.auth.getSession();
  return data.session;
}

export async function signIn(email: string, password: string) {
  if (!supabase) {
    throw new Error("Supabase не настроен");
  }

  return supabase.auth.signInWithPassword({ email, password });
}

export async function signUp(email: string, password: string, username: string) {
  if (!supabase) {
    throw new Error("Supabase не настроен");
  }

  const safeUsername = normalizeUsername(username, email);

  return supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        username: safeUsername,
        display_name: username.trim() || safeUsername
      }
    }
  });
}

export async function signOut() {
  if (!supabase) {
    return;
  }

  await supabase.auth.signOut();
}
