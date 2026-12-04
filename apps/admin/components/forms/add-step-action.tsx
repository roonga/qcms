"use client";

import { useEffect, useRef, useState } from "react";

import { Button, Dialog, TextField } from "@/components/kit";
import {
  requestAddStep,
  resetAddStepRequests,
  useAddStepRequests,
} from "@/lib/forms/add-step-request";
import { useBuilderRail } from "@/lib/forms/builder-bridge";
import { t } from "@/lib/i18n/en";

export const ADD_STEP_HASH = "#new-step";

/** Add step, in the builder's heading row: it acts on the draft the screen holds. */
export function AddStepButton() {
  return (
    <Button variant="ghost" size="sm" onPress={requestAddStep}>
      {t("forms.steps.add")}
    </Button>
  );
}

/* The dialog outlives the heading row, which is drawn for the form alone: the step navigator asks
   for it while a step is selected. */
export function AddStepDialogHost() {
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

  // Read the fragment in the browser; fragments never reach the server and must not affect page caching.
  useEffect(() => {
    if (window.location.hash !== ADD_STEP_HASH) return;
    setNewTitle("");
    setAdding(true);
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }, []);

  if (builder === undefined || !adding) return null;

  return (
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
  );
}
