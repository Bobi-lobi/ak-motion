"use client";

import { Download, Paperclip, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { eventFileBucket, eventFileName, uploadEventFile } from "@/lib/event-files";
import { supabase } from "@/lib/supabase";
import type { AttachmentFile } from "@/lib/types";

type FileEntry = { name: string; objectName?: string; url?: string };

export function EventFiles({ eventId, legacyFiles, canManage, onDetach }: {
  eventId: string;
  legacyFiles: AttachmentFile[];
  canManage: boolean;
  onDetach: (file: AttachmentFile) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const uploadRef = useRef<AbortController | null>(null);
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [upload, setUpload] = useState<{ name: string; percent: number } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [confirmFile, setConfirmFile] = useState<FileEntry | null>(null);

  const load = useCallback(async () => {
    if (!supabase || !canManage) return [];
    const rows: FileEntry[] = [];
    const storage = supabase.storage.from(eventFileBucket);
    const pageSize = 100;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await storage.list(eventId, { limit: pageSize, offset, sortBy: { column: "name", order: "asc" } });
      if (error) throw error;
      rows.push(...data.filter((row) => row.id).map((row) => ({
        name: eventFileName(row.name), objectName: `${eventId}/${row.name}`
      })));
      if (data.length < pageSize) return rows;
    }
  }, [eventId, canManage]);

  useEffect(() => {
    let active = true;
    load().then((rows) => {
      if (active) setFiles(rows);
    }).catch(() => {
      if (active) setError("Dateiliste konnte nicht geladen werden. Bitte prüfe die Dateispeicher-Migration auf dem NAS.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
      uploadRef.current?.abort();
    };
  }, [load]);

  async function addFiles(selected: File[]) {
    if (!selected.length || uploadRef.current || busy) return;
    const controller = new AbortController();
    uploadRef.current = controller;
    setError("");
    const failures: string[] = [];
    try {
      for (const file of selected) {
        setUpload({ name: file.name, percent: 0 });
        try {
          await uploadEventFile(eventId, file, controller.signal, (percent) => setUpload({ name: file.name, percent }));
        } catch (uploadError) {
          if (controller.signal.aborted) return;
          failures.push(`${file.name}: ${uploadError instanceof Error ? uploadError.message : "Upload fehlgeschlagen"}`);
        }
      }
      setFiles(await load());
      if (failures.length) setError(`Upload fehlgeschlagen: ${failures.join(", ")}. Prüfe die Verbindung und das NAS-Limit (max. 5 GB pro Datei).`);
    } catch {
      setError("Dateiliste konnte nicht aktualisiert werden. Öffne die Veranstaltung erneut.");
    } finally {
      uploadRef.current = null;
      if (!controller.signal.aborted) setUpload(null);
    }
  }

  async function download(file: FileEntry) {
    if (!supabase || !file.objectName) return;
    setError("");
    try {
      const { data, error } = await supabase.storage.from(eventFileBucket).createSignedUrl(file.objectName, 300, { download: file.name });
      if (error) throw error;
      const link = document.createElement("a");
      link.href = data.signedUrl;
      link.rel = "noreferrer";
      link.click();
    } catch {
      setError("Der Download konnte nicht gestartet werden.");
    }
  }

  async function remove(file: FileEntry) {
    if (!supabase || busy) return;
    setBusy(true);
    setError("");
    try {
      if (file.objectName) {
        const { error } = await supabase.storage.from(eventFileBucket).remove([file.objectName]);
        if (error) throw error;
        setFiles((current) => current.filter((row) => row.objectName !== file.objectName));
      } else if (file.url) {
        const { error } = await supabase.rpc("detach_legacy_event_file", { event_id: eventId, file_name: file.name, file_url: file.url });
        if (error) throw error;
        onDetach({ name: file.name, url: file.url, type: "" });
      }
      setConfirmFile(null);
    } catch {
      setError("Die Datei konnte nicht entfernt werden.");
    } finally {
      setBusy(false);
    }
  }

  const rows: FileEntry[] = [...legacyFiles.filter((file) => /^(https?:\/\/|data:)/i.test(file.url)), ...files];

  return (
    <section className="event-files" aria-label="Veranstaltungsdateien">
      <div className="event-files-heading">
        <button type="button" className="event-files-label" disabled={!canManage || !!upload || busy} onClick={() => inputRef.current?.click()}>
          <Paperclip size={17} /> Dateien
        </button>
        {canManage ? <button type="button" className="button compact" disabled={!!upload || busy} onClick={() => inputRef.current?.click()}><Plus size={15} /> Hinzufügen</button> : null}
        <input ref={inputRef} type="file" multiple hidden onChange={(event) => {
          void addFiles(Array.from(event.currentTarget.files ?? []));
          event.currentTarget.value = "";
        }} />
      </div>
      {upload ? <div className="event-file-progress">
        <span>{upload.name} · {upload.percent} %</span>
        <progress aria-label={`Upload von ${upload.name}`} value={upload.percent} max={100} />
      </div> : null}
      {rows.length ? <ul className="event-file-list">{rows.map((file, index) => (
        <li key={file.objectName ?? `${file.name}-${index}`}>
          <span title={file.name}>{file.name}</span>
          {file.url
            ? <a className="icon-button ghost" aria-label={`${file.name} herunterladen`} href={file.url} download={file.name} target="_blank" rel="noopener noreferrer"><Download size={16} /></a>
            : <button type="button" className="icon-button ghost" aria-label={`${file.name} herunterladen`} onClick={() => void download(file)}><Download size={16} /></button>}
          {canManage ? <button type="button" className="icon-button ghost" disabled={busy || !!upload} aria-label={`${file.name} löschen`} onClick={() => setConfirmFile(file)}><Trash2 size={16} /></button> : null}
        </li>
      ))}</ul> : loading ? <small>Dateien werden geladen …</small> : <small>Keine Dateien</small>}
      {confirmFile ? <div className="event-file-confirm">
        <span>{confirmFile.name} für das Team entfernen?</span>
        <button type="button" className="button compact" disabled={busy || !!upload} onClick={() => void remove(confirmFile)}>Entfernen</button>
        <button type="button" className="secondary-button" disabled={busy} onClick={() => setConfirmFile(null)}>Abbrechen</button>
      </div> : null}
      {error ? <p className="error-text" role="alert">{error}</p> : null}
    </section>
  );
}
