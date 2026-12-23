"use client";

import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { ApiError, post } from "@/lib/api";
import { useFetch } from "@/lib/hooks";
import type { Category } from "@/lib/types";

/** Category of a product, with the possibility to add a new one on the spot. */
export function CategorySelect({ value, onChange, canCreate }: { value: string; onChange: (id: string) => void; canCreate: boolean }) {
  const { data, reload } = useFetch<Category[]>("/admin/categories");
  const [adding, setAdding] = React.useState(false);
  const [name, setName] = React.useState("");

  const add = async () => {
    try {
      const c = await post<Category>("/admin/categories", { name });
      setName("");
      setAdding(false);
      reload();
      onChange(c.id);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Action impossible.");
    }
  };

  return (
    <div className="space-y-2">
      <Field id="p-category" label="Catégorie" required>
        <Select id="p-category" value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Choisir…</option>
          {(data ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </Field>
      {canCreate &&
        (adding ? (
          <div className="flex gap-2">
            <Input aria-label="Nom de la nouvelle catégorie" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
            <Button type="button" variant="teal" size="sm" disabled={name.trim().length < 2} onClick={add}>
              Ajouter
            </Button>
          </div>
        ) : (
          <button type="button" className="text-sm font-semibold text-ip-teal hover:underline" onClick={() => setAdding(true)}>
            + Nouvelle catégorie
          </button>
        ))}
    </div>
  );
}
