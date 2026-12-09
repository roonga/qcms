"use client";

import { useState } from "react";

import { Button, Dialog, TextField } from "@/components/kit";
import { t } from "@/lib/i18n/en";

/** Add step, in the step navigator: it acts on the draft the screen holds. */
export function AddStepAction({ onAdd }: { readonly onAdd: (title: string) => void }) {
  const [adding, setAdding] = useState(false);
  const [newTitle, setNewTitle] = useState("");

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onPress={() => {
          setNewTitle("");
          setAdding(true);
        }}
      >
        {t("forms.steps.add")}
      </Button>
      {adding && (
        <Dialog
          isOpen
          title={t("forms.steps.add")}
          onOpenChange={(isOpen: boolean) => {
            if (!isOpen) setAdding(false);
          }}
        >
          <TextField label={t("forms.steps.newTitle")} value={newTitle} onChange={setNewTitle} />
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              size="md"
              isDisabled={newTitle.trim() === ""}
              onPress={() => {
                onAdd(newTitle.trim());
                setAdding(false);
              }}
            >
              {t("forms.steps.addDone")}
            </Button>
            <Button
              variant="ghost"
              size="md"
              onPress={() => {
                setAdding(false);
              }}
            >
              {t("forms.action.cancel")}
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
