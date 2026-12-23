"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Dialog } from "@/components/ui/kit";
import { ApiError, post } from "@/lib/api";
import type { AdminProduct } from "@/lib/types";
import { CategorySelect } from "./category-select";

const slugify = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70);

/** The product starts as a draft: photos are added on its page, then it is published. */
export function NewProductDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [name, setName] = React.useState("");
  const [categoryId, setCategoryId] = React.useState("");
  const [price, setPrice] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const valid = slugify(name).length >= 2 && categoryId && Number(price) > 0;

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    const basePrice = Number(price).toFixed(2);
    const body = { name: name.trim(), categoryId, basePrice, description, priceTiers: [{ minQty: 1, unitPrice: basePrice }] };
    try {
      let created: AdminProduct;
      try {
        created = await post<AdminProduct>("/admin/products", { ...body, slug: slugify(name) });
      } catch (err) {
        if (!(err instanceof ApiError && err.status === 409)) throw err;
        created = await post<AdminProduct>("/admin/products", { ...body, slug: `${slugify(name)}-${Date.now().toString(36)}` });
      }
      toast.success("Produit créé. Ajoutez ses photos puis passez-le en « Actif ».");
      router.push(`/produits/${created.id}`);
    } catch (err) {
      toast.error(err instanceof ApiError ? (Object.values(err.fieldErrors())[0] ?? err.message) : "Action impossible.");
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={onClose} title="Nouveau produit">
      <form onSubmit={create} className="flex flex-col gap-3">
        <Field id="n-name" label="Nom" required>
          <Input id="n-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={160} />
        </Field>
        <CategorySelect value={categoryId} onChange={setCategoryId} canCreate />
        <Field id="n-price" label="Prix de base (HTG)" required hint="La boutique n'affiche pas les prix ; il sert aux devis.">
          <Input id="n-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value.replace(",", "."))} />
        </Field>
        <Field id="n-desc" label="Description">
          <Textarea id="n-desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={4000} />
        </Field>
        <div className="flex justify-end">
          <Button type="submit" variant="teal" disabled={!valid || busy} data-testid="product-create">
            {busy && <Loader2 className="animate-spin" />} Créer le produit
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
