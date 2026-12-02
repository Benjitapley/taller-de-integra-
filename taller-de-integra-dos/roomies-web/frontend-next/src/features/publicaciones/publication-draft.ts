import type { PublicationKind } from "./publication-limits";
export type PublicationDraft = { fields: Record<string, string>; files: File[]; savedAt: string };

async function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("roomies-publication-drafts", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("drafts");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Cierra otras pestañas para guardar el borrador."));
  });
}

export async function readPublicationDraft(owner: number, kind: PublicationKind = "Arrendador"): Promise<PublicationDraft | null> {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction("drafts", "readonly");
      const store = transaction.objectStore("drafts");
      const request = store.get(`${owner}:${kind}`);
      const legacy = kind === "Arrendador" ? store.get(owner) : null;
      transaction.oncomplete = () => resolve(request.result ?? legacy?.result ?? null);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally { db.close(); }
}

export async function storePublicationDraft(owner: number, draft: PublicationDraft | null, kind: PublicationKind = "Arrendador"): Promise<void> {
  const db = await database();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction("drafts", "readwrite");
      const store = transaction.objectStore("drafts");
      if (draft) store.put(draft, `${owner}:${kind}`);
      else store.delete(`${owner}:${kind}`);
      if (kind === "Arrendador") store.delete(owner);
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
    });
  } finally { db.close(); }
}
