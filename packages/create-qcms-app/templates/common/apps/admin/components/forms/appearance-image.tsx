"use client";

import { useCallback, useId, useRef, useState, type ClipboardEvent, type ReactNode } from "react";

import { FieldHelp } from "@/components/help-tip";
import { Alert } from "@/components/kit";
import {
  IMAGE_MAX_BYTES,
  IMAGE_TYPES,
  ImageRefused,
  paletteFromImage,
  type ImagePalette,
  type ImagePaletteRefusal,
} from "@/lib/forms/image-palette";
import { t, type MessageKey } from "@/lib/i18n/en";

const REFUSALS: Readonly<Record<ImagePaletteRefusal, MessageKey>> = {
  "no-colour": "appearance.image.noColour",
  "too-large": "appearance.image.tooLarge",
  unreadable: "appearance.image.unreadable",
  unsupported: "appearance.image.unsupported",
};

function imageIn(list: FileList | null): File | undefined {
  return Array.from(list ?? []).find((file) =>
    (IMAGE_TYPES as readonly string[]).includes(file.type),
  );
}

export interface AppearanceImageProps {
  readonly locked: boolean;
  readonly describedBy: string | undefined;
  readonly busy: boolean;
  /** With no address row before it, the screenshot is the section's one way in and reads as such. */
  readonly alone: boolean;
  /** The palette the browser read, which the drawer turns into a look through the API. */
  readonly onPalette: (palette: ImagePalette) => void;
}

/**
 * A screenshot read where it sits. Paste, drop or choose an image and the browser counts its
 * colours; the image itself never leaves the page and nothing is kept until the person
 * confirms the colours it offered.
 */
export function AppearanceImage({
  locked,
  describedBy,
  busy,
  alone,
  onPalette,
}: AppearanceImageProps): ReactNode {
  const hintId = useId();
  const field = useRef<HTMLInputElement>(null);
  const [refusal, setRefusal] = useState<ImagePaletteRefusal | undefined>(undefined);
  const [over, setOver] = useState(false);
  const [reading, setReading] = useState(false);

  const read = useCallback(
    (file: File | undefined): void => {
      if (locked || file === undefined) return;
      setRefusal(undefined);
      setReading(true);
      void paletteFromImage(file)
        .then((palette) => {
          onPalette(palette);
        })
        .catch((err: unknown) => {
          setRefusal(err instanceof ImageRefused ? err.reason : "unreadable");
        })
        .finally(() => {
          setReading(false);
        });
    },
    [locked, onPalette],
  );

  const megabytes = Math.round(IMAGE_MAX_BYTES / (1024 * 1024));
  const heading = t(alone ? "appearance.image.alone" : "appearance.image.heading");
  return (
    /* The group holds focus so Ctrl+V lands here, and the button is the labelled control:
       the file input stays out of the tab order and out of the accessibility tree. */
    <div
      className="qcms-aderive__paste"
      data-testid="qcms-appearance-image"
      data-over={over ? "" : undefined}
      role="group"
      tabIndex={0}
      aria-label={heading}
      aria-describedby={[hintId, describedBy].filter((id) => id !== undefined).join(" ")}
      onPaste={(event: ClipboardEvent<HTMLElement>) => {
        const file = imageIn(event.clipboardData.files);
        if (file === undefined) return;
        event.preventDefault();
        read(file);
      }}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => {
        setOver(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        read(imageIn(event.dataTransfer.files));
      }}
    >
      <FieldHelp
        help={t("appearance.image.hint", { size: megabytes })}
        label={heading}
        helpId={hintId}
      >
        <span className="qcms-adrawer__sublabel">{heading}</span>
      </FieldHelp>
      <input
        ref={field}
        type="file"
        className="qcms-aderive__file"
        data-testid="qcms-appearance-image-file"
        accept={IMAGE_TYPES.join(",")}
        disabled={locked}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          read(imageIn(event.target.files));
          event.target.value = "";
        }}
      />
      <div className="qcms-aderive__pick">
        <button
          type="button"
          className="qcms-adrawer__derive"
          data-testid="qcms-appearance-image-choose"
          disabled={locked || busy || reading}
          {...(describedBy === undefined ? {} : { "aria-describedby": describedBy })}
          onClick={() => {
            field.current?.click();
          }}
        >
          {t(reading ? "appearance.image.reading" : "appearance.image.choose")}
        </button>
        <span className="qcms-adrawer__hint">{t("appearance.image.also")}</span>
      </div>
      {refusal !== undefined && (
        <div data-testid="qcms-appearance-image-error">
          <Alert variant="error">{t(REFUSALS[refusal])}</Alert>
        </div>
      )}
    </div>
  );
}
