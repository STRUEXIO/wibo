import { useCallback, useRef, useState } from "react";
import { FileUpload } from "./FileUpload";
import { ImagePlacement } from "./ImagePlacement";
import type { ImageAsset } from "./images";
import type { BoardFile } from "./file-library";
import type { ImagePlacementDraft } from "./image-placement";

export function ImageImport({
  files,
  boardId,
  writable,
  canPlace,
  onClose,
  onPlace,
  onBusyChange,
  onChanged,
  atDropPosition = false,
}: {
  files: File[];
  boardId: string;
  writable: boolean;
  canPlace: boolean;
  onClose: () => void;
  onPlace: (assets: ImageAsset[], columns: number) => boolean;
  onBusyChange: (busy: boolean) => void;
  onChanged: () => void;
  atDropPosition?: boolean;
}) {
  const [assets, setAssets] = useState<BoardFile[]>();
  const trigger = useRef<HTMLElement | null>(null);
  const draft = useRef<ImagePlacementDraft | undefined>(undefined);
  const rememberDraft = useCallback((value: ImagePlacementDraft) => {
    draft.current = value;
  }, []);
  return (
    <>
      <div hidden={!!assets}>
        <FileUpload
          files={files}
          boardId={boardId}
          writable={writable}
          onClose={onClose}
          onChanged={onChanged}
          onBusyChange={onBusyChange}
          existingNames={[]}
          canPlaceImages={canPlace}
          onImagesReady={(images) => {
            trigger.current = document.activeElement as HTMLElement;
            setAssets(
              images.map((image) => ({
                ...image,
                media_type: "image/webp",
                size: 0,
                created: 0,
                revision: 0,
              })),
            );
          }}
        />
      </div>
      {assets && (
        <ImagePlacement
          files={assets}
          boardId={boardId}
          canPlace={canPlace}
          initiallySelected
          atDropPosition={atDropPosition}
          initialDraft={draft.current}
          onDraftChange={rememberDraft}
          onPlace={(images, columns) => {
            if (!onPlace(images, columns)) return false;
            onClose();
            return true;
          }}
          onClose={() => {
            setAssets(undefined);
            requestAnimationFrame(() => trigger.current?.focus());
          }}
          onBusyChange={onBusyChange}
        />
      )}
    </>
  );
}
