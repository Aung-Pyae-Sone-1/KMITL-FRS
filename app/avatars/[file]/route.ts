import { readFile } from "fs/promises";
import path from "path";

// Under `npm run start`, Next.js only serves the public/ files that existed at build time.
// Pictures uploaded after that reach this route instead.
const TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };

export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  // Plain file names only, so the address cannot reach outside the folder.
  const match = /^[\w-]+\.(jpg|png|webp|gif)$/.exec(file);
  const data = match ? await readFile(path.join(process.cwd(), "public", "avatars", file)).catch(() => null) : null;
  if (!match || !data) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: { "Content-Type": TYPES[match[1]], "X-Content-Type-Options": "nosniff" },
  });
}
