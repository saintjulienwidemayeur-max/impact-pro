"use client";

import { ImagePlus, Loader2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/kit";
import { api, ApiError, post, readCsrfCookie } from "@/lib/api";
import type { AdminProduct } from "@/lib/types";

const PREFIX = "/api/v1/catalog/photos/";

/** Phone photos are several MB: scaled down in the browser (PNG keeps transparency). */
async function shrink(file: File): Promise<Blob> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  const type = file.type === "image/jpeg" ? "image/jpeg" : "image/webp";
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.88));
  return blob ?? file;
}

export function PhotosCard({ product, canWrite, onChange }: { product: AdminProduct; canWrite: boolean; onChange: () => void }) {
  const [busy, setBusy] = React.useState(false);
  const picker = React.useRef<HTMLInputElement>(null);
  const photos = (product.images ?? []).filter((u) => u.startsWith(PREFIX));
  const idOf = (url: string) => url.slice(PREFIX.length).split("?")[0];

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      toast.error(e instanceof ApiError ? (Object.values(e.fieldErrors())[0] ?? e.message) : "Cette image n'a pas pu être lue (essayez un JPG ou un PNG).");
    } finally {
      setBusy(false);
      onChange();
    }
  };

  const upload = (files: File[]) =>
    run(async () => {
      for (const file of files) {
        const form = new FormData();
        form.append("file", await shrink(file), file.name);
        const res = await fetch(`/api/v1/admin/products/${product.id}/photos`, {
          method: "POST",
          headers: { "x-csrf-token": readCsrfCookie() ?? "" },
          credentials: "same-origin",
          body: form,
        });
        if (!res.ok) throw new ApiError("La photo n'a pas pu être ajoutée.", res.status);
      }
      toast.success("Photo ajoutée.");
    });

  return (
    <Card className="space-y-3 lg:col-span-2" data-testid="photos">
      <h2 className="font-heading text-lg font-bold">Photos</h2>
      <p className="text-xs text-ip-muted">La première photo est affichée en boutique. Sans photo ajoutée ici, la boutique garde ses images d&apos;origine.</p>
      <ul className="flex flex-wrap gap-3">
        {photos.map((url, i) => (
          <li key={url} className="w-36">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={`${product.name} — photo ${i + 1}`} className="h-36 w-36 rounded-xl border border-ip-line bg-white object-contain" />
            {canWrite && (
              <div className="mt-1 flex justify-between text-xs font-semibold">
                {i === 0 ? (
                  <span className="text-ip-muted">Principale</span>
                ) : (
                  <button type="button" className="text-ip-teal" onClick={() => run(() => post(`/admin/products/${product.id}/photos/${idOf(url)}/primary`))}>
                    Mettre en 1re
                  </button>
                )}
                <button type="button" className="text-red-700" onClick={() => run(() => api(`/admin/products/${product.id}/photos/${idOf(url)}`, { method: "DELETE" }))}>
                  Retirer
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {canWrite && (
        <>
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => picker.current?.click()}>
            {busy ? <Loader2 className="animate-spin" /> : <ImagePlus />} Ajouter des photos
          </Button>
          <input
            ref={picker}
            type="file"
            data-testid="photo-input"
            accept="image/png,image/jpeg,image/webp"
            multiple
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              if (e.target.files?.length) void upload(Array.from(e.target.files));
              e.target.value = "";
            }}
          />
        </>
      )}
    </Card>
  );
}
