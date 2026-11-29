import { supabase } from "@/lib/supabase";

export const eventFileBucket = "event-files";
export const eventFileSizeLimit = 5_000_000_000;

export function eventFileName(objectName: string) {
  const encoded = objectName.slice(37);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(
      Uint8Array.from(atob(encoded.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0))
    ) || objectName;
  } catch {
    return objectName;
  }
}

export async function uploadEventFile(eventId: string, file: File, signal: AbortSignal, onProgress: (percent: number) => void) {
  const client = supabase;
  if (!client) throw new Error("Dateien benötigen eine Verbindung zu Supabase.");
  if (!file.size || file.size > eventFileSizeLimit) throw new Error("Die Datei muss zwischen 1 Byte und 5 GB groß sein.");
  const fileNameBytes = new TextEncoder().encode(file.name);
  if (fileNameBytes.length > 650) throw new Error("Der Dateiname ist zu lang. Bitte kürze ihn.");
  const encodedName = btoa(String.fromCharCode(...fileNameBytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const objectName = `${eventId}/${crypto.randomUUID()}-${encodedName}`;
  const { Upload } = await import("tus-js-client");
  const endpoint = new URL("/storage/v1/upload/resumable", process.env.NEXT_PUBLIC_SUPABASE_URL);
  signal.throwIfAborted();

  await new Promise<void>((resolve, reject) => {
    const finish = (error?: unknown) => {
      signal.removeEventListener("abort", cancel);
      if (error) reject(error);
      else resolve();
    };
    const upload = new Upload(file, {
      endpoint: endpoint.href,
      chunkSize: 6 * 1024 * 1024,
      retryDelays: [0, 1000, 3000, 5000, 10000],
      storeFingerprintForResuming: false,
      uploadDataDuringCreation: true,
      metadata: { bucketName: eventFileBucket, objectName, contentType: "application/octet-stream", cacheControl: "0" },
      onBeforeRequest: async (request) => {
        const target = new URL(request.getURL(), endpoint);
        if (target.origin !== endpoint.origin || (target.pathname !== endpoint.pathname && !target.pathname.startsWith(`${endpoint.pathname}/`))) {
          throw new Error("Das NAS hat eine ungültige Upload-Adresse zurückgegeben.");
        }
        const { data } = await client.auth.getSession();
        signal.throwIfAborted();
        if (!data.session) throw new Error("Bitte melde dich erneut an.");
        request.setHeader("Authorization", `Bearer ${data.session.access_token}`);
        request.setHeader("apikey", process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "");
      },
      onProgress: (bytesSent, total) => onProgress(Math.min(99, Math.floor(bytesSent / total * 100))),
      onSuccess: () => finish(),
      onError: finish
    });
    function cancel() {
      void upload.abort().catch(() => undefined);
      finish(signal.reason);
    }
    signal.addEventListener("abort", cancel, { once: true });
    upload.start();
  });
}
