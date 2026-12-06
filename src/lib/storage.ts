import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { supabaseSecretKeyFromEnv, supabaseUrlFromEnv } from "./supabase/env";

/**
 * Scorecard photos. In production they go to a private Supabase Storage
 * bucket ("scorecards"); locally they are written under .data/uploads.
 */
const BUCKET = "scorecards";
const localDir = path.join(process.cwd(), ".data", "uploads");

function supabaseAdmin() {
  const url = supabaseUrlFromEnv();
  const key = supabaseSecretKeyFromEnv();
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function savePhoto(key: string, bytes: Buffer, contentType: string): Promise<string> {
  const sb = supabaseAdmin();
  if (sb) {
    let { error } = await sb.storage.from(BUCKET).upload(key, bytes, { contentType, upsert: true });
    if (error) {
      // First upload on a new project: create the private bucket, then retry
      await sb.storage.createBucket(BUCKET, { public: false });
      ({ error } = await sb.storage.from(BUCKET).upload(key, bytes, { contentType, upsert: true }));
    }
    if (error) throw error;
    return key;
  }
  const file = path.join(localDir, key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, bytes);
  return key;
}

export async function loadPhoto(key: string): Promise<{ bytes: Buffer; contentType: string } | null> {
  const contentType = key.endsWith(".png") ? "image/png" : key.endsWith(".webp") ? "image/webp" : "image/jpeg";
  const sb = supabaseAdmin();
  if (sb) {
    const { data, error } = await sb.storage.from(BUCKET).download(key);
    if (error || !data) return null;
    return { bytes: Buffer.from(await data.arrayBuffer()), contentType };
  }
  try {
    return { bytes: await readFile(path.join(localDir, key)), contentType };
  } catch {
    return null;
  }
}
