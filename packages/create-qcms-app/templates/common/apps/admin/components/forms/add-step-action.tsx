"use client";

import { useEffect, useRef, useState } from "react";

import { Button, Dialog, TextField } from "@/components/kit";
import { resetAddStepRequests, useAddStepRequests } from "@/lib/forms/add-step-request";
import { useBuilderRail } from "@/lib/forms/builder-bridge";
import { t } from "@/lib/i18n/en";

/** Add step, in the builder's heading row: it acts on the draft the screen holds. */
export function AddStepAction() {
  const builder = useBuilderRail();
  const requests = useAddStepRequests();
  const [adding, setAdding] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  // Consume each request once so ordinary builder rerenders cannot reopen the add-step dialog.
  const seen = useRef(0);

  useEffect(() => {
    if (requests === seen.current) return;
    seen.current = requests;
    setNewTitle("");
    setAdding(true);
  }, [requests]);

  // Reset the module request on unmount so returning to the route cannot reopen a stale dialog.
  useEffect(() => resetAddStepRequests, []);

  if (builder === undefined) return null;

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
          <Button
            variant="primary"
            size="md"
            isDisabled={newTitle.trim() === ""}
            onPress={() => {
              builder.add(newTitle.trim());
              setAdding(false);
            }}
          >
            {t("forms.steps.addDone")}
          </Button>
        </Dialog>
      )}
    </>
  );
}
