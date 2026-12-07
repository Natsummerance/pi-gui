import { useTranslation } from "../../i18n";
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import "../../styles/image-viewer-polish.css";
import { trapDialogFocus } from "../../ui/dialog-focus";

interface ImageAttachmentThumbProps {
  readonly src: string;
  readonly name: string;
  readonly className: string;
}

/** Image attachment thumbnail that opens the full image in a focused viewer when clicked. */
export function ImageAttachmentThumb({ src, name, className }: ImageAttachmentThumbProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  return (
    <>
      <button
        aria-label={t("conversation.viewImage", { name })}
        className={`image-attachment-thumb ${className}`}
        ref={triggerRef}
        title={name}
        type="button"
        onClick={() => setOpen(true)}
      >
        <img alt={name} src={src} />
      </button>
      {open ? (
        <ImageViewer
          name={name}
          src={src}
          onClose={() => {
            setOpen(false);
            triggerRef.current?.focus();
          }}
        />
      ) : null}
    </>
  );
}

function ImageViewer({
  src,
  name,
  onClose,
}: {
  readonly src: string;
  readonly name: string;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const changeZoom = (delta: number) =>
    setZoom((current) => Math.max(0.5, Math.min(3, Math.round((current + delta) * 100) / 100)));

  useEffect(() => {
    dialogRef.current?.querySelector<HTMLButtonElement>(".image-viewer__close")?.focus();
  }, []);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Tab") {
      trapDialogFocus(event, dialogRef.current);
      return;
    }
    if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      changeZoom(0.25);
      return;
    }
    if (event.key === "-") {
      event.preventDefault();
      changeZoom(-0.25);
      return;
    }
    if (event.key === "0") {
      event.preventDefault();
      setZoom(1);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
  };

  return createPortal(
    <div
      aria-label={name}
      aria-modal="true"
      className="image-viewer"
      data-testid="image-viewer"
      ref={dialogRef}
      role="dialog"
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="image-viewer__viewport"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <img
          alt={name}
          className="image-viewer__image"
          src={src}
          title={t("conversation.imageZoomTip")}
          onDoubleClick={() => setZoom((current) => (current > 1 ? 1 : 2))}
          onWheel={(event) => {
            if (event.ctrlKey || event.metaKey) {
              event.preventDefault();
              changeZoom(event.deltaY < 0 ? 0.25 : -0.25);
            }
          }}
          style={{ transform: `scale(${zoom})` }}
        />
      </div>
      <div className="image-viewer__zoom" role="group" aria-label={t("conversation.zoomReset")}>
        <button
          type="button"
          aria-label={t("conversation.zoomOut")}
          title={t("conversation.zoomOut")}
          disabled={zoom <= 0.5}
          onClick={() => changeZoom(-0.25)}
        >
          −
        </button>
        <button
          type="button"
          aria-label={t("conversation.zoomReset")}
          title={t("conversation.zoomReset")}
          onClick={() => setZoom(1)}
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          aria-label={t("conversation.zoomIn")}
          title={t("conversation.zoomIn")}
          disabled={zoom >= 3}
          onClick={() => changeZoom(0.25)}
        >
          +
        </button>
      </div>
      <button
        aria-label={t("local.copy056")}
        className="image-viewer__close"
        type="button"
        onClick={onClose}
      >
        ×
      </button>
    </div>,
    document.body,
  );
}
