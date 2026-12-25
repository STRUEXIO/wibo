import { uiText } from "../shared/i18n.mjs";
import { BoardPrivacy, type BoardPrivacyState } from "./BoardPrivacy";
import { NotificationButton } from "./Notifications";
import {
  Film,
  Music2,
  PanelTop,
  RectangleHorizontal,
  Maximize2 as MediaExpand,
} from "lucide-react";
import { MediaUpload } from "./MediaUpload";
import {
  mediaItem,
  playerSize,
  playerModes,
  type MediaAsset,
  type PlayerMode,
} from "./media";
import { isMedia } from "../shared/media.mjs";
import {
  boardCapabilities,
  type BoardCapabilities,
} from "../shared/permissions.mjs";
import { Brand } from "./Appearance";
import { fileRenameDirty, type FileRenameDraft } from "./file-rename-draft";
import {
  boardExitBlockers,
  pendingTextEdit,
  type BoardExitReason,
} from "./board-exit";
import { ActionMenu } from "./ActionMenu";
import { QuickTextTools } from "./QuickTextTools";
import { QuickAppearanceTools } from "./QuickAppearanceTools";
import { QuickArrangeTools } from "./QuickArrangeTools";
import { QuickConnectionTools } from "./QuickConnectionTools";
import { selectCanvasItem } from "./canvas-selection";
import { LockOptions } from "./LockOptions";
import { CameraHistory, zoomCamera } from "./camera-history";
import { fileObjects } from "./file-library";
import { newFileLibraryView, reviewFileLibraryView } from "./file-library-view";
import { colorSurfaces } from "./object-color";
import { surfaceColors } from "./ColorPalette";
import {
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import {
  requestWithDeadline,
  saveFailure,
  saveLabel,
  type SaveFeedback,
  type ConnectionState,
} from "./save-status";
import { SaveNotice } from "./SaveNotice";
import {
  ArrowLeft,
  CornerUpLeft,
  MousePointer2,
  Hand,
  StickyNote,
  Type,
  Columns3,
  CalendarRange,
  Table2,
  Network,
  Upload,
  ListTree,
  Square,
  ArrowUpRight,
  Minus,
  Plus,
  Maximize,
  Trash2,
  Copy,
  CopyPlus,
  SquarePlus,
  Palette,
  Ellipsis,
  Group,
  Ungroup,
  LockKeyhole,
  Unlock,
  Settings2,
  LayoutGrid,
  Scaling,
  Download,
  Share2,
  Paperclip,
  Undo2,
  Pencil,
  Eraser,
  Circle,
  Diamond,
  Minus as LineIcon,
  Redo2,
  AlignStartVertical,
  List,
  Frame,
  ImagePlus,
  Crop,
  FileText,
  Magnet,
  AlignVerticalSpaceAround,
  ClipboardPaste,
  Scissors,
  Play,
  Users,
  Clock3,
  MessageSquare,
  Vote,
  Search,
  History,
  Command,
} from "lucide-react";
import { api, guestToken, loadBlob } from "./api";
import { GuestProfileButton, type GuestProfile } from "./GuestProfile";
import { RecoveryNotice } from "./RecoveryNotice";
import {
  acknowledgeRecovery,
  captureRecovery,
  planRecovery,
  prepareRecoveryReload,
  readRecovery,
  recoveryKey,
  writeRecovery,
  type RecoveryCopy,
} from "./local-recovery";
import { confirmScene, unsavedChanges, type ServerStamps } from "./scene-delta";
import {
  emptyScene,
  merge,
  newItem,
  update,
  type Item,
  type Scene,
} from "./model";
import {
  EditorHistory,
  duplicate,
  selectionBox,
  inBox,
  editable,
  movable,
  allowedChange,
  expandGroups,
  group,
  ungroup,
  type Box,
  bounds,
} from "./editor";
import { Layers } from "./Layers";
import { selectLayers } from "./layer-list";
import { arrangeStack, type StackAction } from "./stack-order";
import { itemTextChanges } from "./item-text";
import { RotationHandle } from "./RotationHandle";
import { rotationChanges } from "./rotation";
import { canRotate, visualBox } from "../shared/rotation.mjs";
import { resizeCorner } from "./resize";
import { RichTextEditor } from "./RichTextEditor";
import { canRichText } from "../shared/rich-text.mjs";
import { itemLinkChanges } from "./item-link";
import { validItemLink } from "../shared/item-link.mjs";
import { recoverableLazy, FeatureRecoveryContext } from "./RecoverableFeature";
import { prepareFeatureReload, type RecoveryState } from "./feature-recovery";
const ItemLinkDialog = recoverableLazy(
  () => import("./ItemLinkDialog"),
  "ItemLinkDialog",
  () => uiText("Elementlinks"),
);
import {
  replaceSources,
  replaceTexts,
  type ReplaceSource,
  type ReplaceOptions,
} from "./text-replace";
import type { ReplaceDraft } from "./ReplaceTextDialog";
const ReplaceTextDialog = recoverableLazy(
  () => import("./ReplaceTextDialog"),
  "ReplaceTextDialog",
  () => uiText("Suchen und Ersetzen"),
);
import { boardCommands } from "./board-commands";
const CommandDialog = recoverableLazy(
  () => import("./CommandDialog"),
  "CommandDialog",
  () => uiText("Schnellaktionen"),
);
import { AgendaPanel } from "./AgendaPanel";
import {
  agendaChanges,
  agendaTimerPreset,
  type AgendaInput,
  type AgendaTimerPreset,
} from "./agenda";
const AgendaDialog = recoverableLazy(
  () => import("./AgendaDialog"),
  "AgendaDialog",
  () => uiText("Workshopplanung"),
);
const TableEditor = recoverableLazy(
  () => import("./TableEditor"),
  "TableEditor",
  () => uiText("Tabelle"),
);
const OutlineDialog = recoverableLazy(
  () => import("./OutlineDialog"),
  "OutlineDialog",
  () => uiText("Mindmap aus Gliederung"),
);
const TimelineDialog = recoverableLazy(
  () => import("./TimelineDialog"),
  "TimelineDialog",
  () => uiText("Zeitleiste"),
);
const KanbanDialog = recoverableLazy(
  () => import("./KanbanDialog"),
  "KanbanDialog",
  () => uiText("Kanban-Spalten"),
);
import { fitTextItems } from "./text-fit";
import { withTextHeightMeasure } from "./measure-text";
import { appendPenPoints, eraserHits, erasePenItems } from "./freehand";
const BoardExport = recoverableLazy<
  ComponentProps<typeof import("./BoardExport").BoardExport>
>(
  () =>
    import("./BoardExport").then((module) => ({ default: module.BoardExport })),
  "BoardExport",
  "Boardexport",
  true,
);
import { FilePanel } from "./FilePanel";
import { Presenter, type StageShare } from "./Presenter";
import { wantsAutoFollow, withoutFollowParam } from "./presentation-stage";
import { Participants, PresenceOverlay } from "./Presence";
import { participantPoint } from "./participants";
import { newParticipantView } from "./participant-view";
import { usePresence } from "./usePresence";
import { LiveReactions } from "./LiveReactions";
import { HandQueue } from "./HandQueue";
import { FollowView, SharingControls } from "./Workshop";
import { cameraView, type SharedView } from "../shared/workshop.mjs";
import { followedLocation } from "./follow-view";
import { useWorkshopFlow } from "./useWorkshopFlow";
import { FlowBar } from "./FlowBar";
import { agendaFrames } from "../shared/flow.mjs";
import { useWorkshopTimer } from "./useWorkshopTimer";
import { TimerBadge, TimerPanel } from "./WorkshopTimer";
import { useComments } from "./useComments";
import { findElementTarget, type ElementTarget } from "./element-link";
const ElementLinkDialog = recoverableLazy<
  ComponentProps<typeof import("./ElementLinkDialog").ElementLinkDialog>
>(
  () =>
    import("./ElementLinkDialog").then((module) => ({
      default: module.ElementLinkDialog,
    })),
  "ElementLinkDialog",
  () => uiText("Link zu diesem Element"),
);
import { CommentPanel, CommentPins } from "./CommentPanel";
import { Dialog } from "./Dialog";
const CommentEdit = recoverableLazy<
  ComponentProps<typeof import("./CommentEdit").CommentEdit>
>(
  () =>
    import("./CommentEdit").then((module) => ({ default: module.CommentEdit })),
  "CommentEdit",
  () => uiText("Beitrag bearbeiten"),
);
import { useVoting } from "./useVoting";
const VotingPanel = recoverableLazy<
  ComponentProps<typeof import("./VotingPanel").VotingPanel>
>(
  () =>
    import("./VotingPanel").then((module) => ({ default: module.VotingPanel })),
  "VotingPanel",
  () => uiText("Punktabstimmung"),
  true,
);
const GuestLinks = recoverableLazy<{ boardId: string; reloadToken: number }>(
  () =>
    import("./GuestLinks").then((module) => ({ default: module.GuestLinks })),
  "GuestLinks",
  () => uiText("Gastfreigaben"),
  true,
);
const BoardVersions = recoverableLazy<
  ComponentProps<typeof import("./BoardVersions").BoardVersions>
>(
  () =>
    import("./BoardVersions").then((module) => ({
      default: module.BoardVersions,
    })),
  "BoardVersions",
  () => uiText("Gespeicherte Boardstände"),
  true,
);
import { BoardNavigator, ResultControls } from "./BoardNavigator";
import {
  findBoardItems,
  nextResult,
  centerCamera,
  type SearchKind,
} from "./navigation";
import { presentationFrames, moveSlide } from "./presentation";
import { insertSlideAfter, sortFramesByPosition } from "./slide-layout";
import { appendFrameOrders } from "./frame-order";
import {
  newTable,
  resizedTable,
  reshapeExtras,
  columnFractions,
  dragColumnBorder,
} from "./table";
import type { Timeline } from "./timeline";
import {
  addTopic,
  arrangeMindmaps,
  collapsedCount,
  hiddenMindmapIds,
  mindmapFromOutline,
  mindmapOutline,
  isMindmapNode,
  newMindmap,
  withMindmapSubtrees,
} from "./mindmap";
import type { TableChange } from "./TableEditor";
import {
  arrangeKanbans,
  editKanbanColumns,
  editTimeline,
  KANBAN_HEADER,
  KANBAN_TITLE,
  newTimeline,
  kanbanCards,
  newKanban,
  isKanban,
  type KanbanColumn,
} from "./kanban";
import { Drawing } from "./Drawing";
import { MediaLayer, isMediaItem } from "./BoardMedia";
import { BoardItem, noItems, type BoardItemActions } from "./BoardItem";
import { imageNearViewport } from "./image-visibility";
import { imageItem, type ImageAsset } from "./images";
import { imagePlacementItems } from "./image-placement";
import { ImageImport } from "./ImageImport";
import { validateImageBatch } from "./image-import";
import { clipboardImages } from "./clipboard-images";
import { transferClipboardImages } from "./clipboard-image-transfer";
import { readImageData, singleImageUpload } from "./single-image-upload";
import { boardFileDrop } from "./board-file-drop";
import {
  beginCreation,
  creationPreview,
  prepareCreatedItem,
  constrainedTools,
} from "./creation";
import {
  boxKeys,
  corners,
  cornerLabels,
  resizeBox,
  snapResize,
  geometryChanges,
  type Corner,
} from "./resize";
import {
  scaleDraft,
  scaleSelection,
  type ScaleDraft,
  type ScaleAnchor,
} from "./selection-scale";
const ScaleDialog = recoverableLazy(
  () => import("./ScaleDialog"),
  "ScaleDialog",
  () => uiText("Auswahl skalieren"),
);
import {
  connectionDraft,
  connectionChanges,
  connectionSelectionChanges,
  type ConnectionAction,
  type ConnectionDraft,
  type ConnectionValues,
} from "./connection-edit";
const ConnectionDialog = recoverableLazy(
  () => import("./ConnectionDialog"),
  "ConnectionDialog",
  () => uiText("Verbindungsziele"),
);
const GeometryDialog = recoverableLazy(
  () => import("./GeometryDialog"),
  "GeometryDialog",
  () => uiText("Position und Größe"),
);
import { pdfPageItems } from "./pdf";
import { isBoardClipboard, noteItems, type NoteMode } from "./note-import";
import type { TableOptions } from "./table-import";
const NoteImport = recoverableLazy(
  () => import("./NoteImport"),
  "NoteImport",
  () => uiText("Notizen aus Text"),
);
import { canStyleText, formatTextItems, type TextPatch } from "./text-format";
const TextFormatDialog = recoverableLazy(
  () => import("./TextFormatDialog"),
  "TextFormatDialog",
  () => uiText("Textgestaltung"),
);
import {
  canChangeType,
  changeItemTypes,
  type ChangeableType,
} from "./item-type";
const ItemTypeDialog = recoverableLazy(
  () => import("./ItemTypeDialog"),
  "ItemTypeDialog",
  () => uiText("Objekttyp"),
);
import { formatConnections, type ConnectionPatch } from "./connection-format";
const ConnectionFormatDialog = recoverableLazy(
  () => import("./ConnectionFormatDialog"),
  "ConnectionFormatDialog",
  () => uiText("Liniengestaltung"),
);
import { canStyleStroke, contourStyle } from "../shared/stroke-style.mjs";
import { cropImage, type ImageCrop } from "./image-crop";
const ImageCropDialog = recoverableLazy(
  () => import("./ImageCropDialog"),
  "ImageCropDialog",
  () => uiText("Bildzuschnitt"),
);
import { formatContours, type ContourPatch } from "./contour-format";
const ContourDialog = recoverableLazy(
  () => import("./ContourDialog"),
  "ContourDialog",
  () => uiText("Konturgestaltung"),
);
import {
  captureStyle,
  transferStyle,
  rememberStyle,
  rememberedStyle,
  type StyleSample,
  type StyleSection,
} from "./style-transfer";
const StyleTransferDialog = recoverableLazy(
  () => import("./StyleTransferDialog"),
  "StyleTransferDialog",
  () => uiText("Gestaltung übertragen"),
);
import { layoutSelection, type LayoutAction } from "./layout";
import {
  gridDraft,
  arrangeGrid,
  type GridDraft,
  type GridOptions,
} from "./grid-layout";
const GridDialog = recoverableLazy(
  () => import("./GridDialog"),
  "GridDialog",
  () => uiText("Auswahl aufräumen"),
);
import {
  copyObjects,
  parseClipboard,
  pasteObjects,
  rememberClipboard,
  rememberedClipboard,
} from "./clipboard";
import { snapMove, snapTargets, type SnapGuide } from "./snapping";
const PdfImport = recoverableLazy(
  () => import("./PdfImport"),
  "PdfImport",
  () => uiText("PDF-Import"),
);
import {
  carryFrameContents,
  frameAround,
  frameContents,
  withFrameContents,
} from "./frames";
import {
  makeStroke,
  renderBox,
  endpoints,
  isConnector,
  labels,
  rewireEndpoint,
} from "./geometry";
type BoardData = {
  privacy: BoardPrivacyState;
  team_id?: string;
  capabilities: BoardCapabilities;
  canCreateBoards: boolean;
  id: string;
  title: string;
  role: string;
  scene: Scene;
  metadata_version: number;
  canUseVersions: boolean;
  currentAccountId: string | null;
  guestProfile: GuestProfile | null;
};
const colors = surfaceColors().map(([, color]) => color);
export function Board({
  id,
  recoveryOwner,
  onBack,
  fitOnOpen = false,
  elementTarget = { invalid: false },
  onOpen,
}: {
  id: string;
  recoveryOwner?: string;
  onBack: (teamId?: string) => void;
  fitOnOpen?: boolean;
  elementTarget?: ElementTarget;
  onOpen: (id: string) => void;
}) {
  const [board, setBoard] = useState<BoardData>(),
    [scene, setScene] = useState<Scene>(emptyScene),
    [errorNotice, setErrorNotice] = useState<{
      message: string;
      files: boolean;
      navigation?: BoardExitReason;
    }>({
      message: "",
      files: false,
    }),
    [saveFeedback, setSaveFeedback] = useState<SaveFeedback>({ phase: "idle" }),
    [connection, setConnection] = useState<ConnectionState>("connecting"),
    [connectionIssue, setConnectionIssue] = useState("");
  const status = saveLabel(saveFeedback, connection);
  const error = errorNotice.message;
  function setError(message: string, files = false) {
    setErrorNotice({ message, files });
  }
  function changeFileOperations(busy: boolean) {
    fileOperations.current += busy ? 1 : -1;
    if (!busy && fileOperations.current === 0 && alive.current)
      setErrorNotice((current) =>
        current.navigation === "files"
          ? { message: "", files: false }
          : current,
      );
  }
  const [fileReviewRequest, setFileReviewRequest] = useState(0);
  const [mediaUploadKind, setMediaUploadKind] = useState<"audio" | "video">();
  const [fileReviewKind, setFileReviewKind] = useState<"all" | "image">(
    "image",
  );
  const [recovery, setRecovery] = useState<RecoveryCopy>();
  const [recoveryIssue, setRecoveryIssue] = useState("");
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [localCopyStatus, setLocalCopyStatus] = useState("");
  const [localCopyFailed, setLocalCopyFailed] = useState(false);
  const recoveryChecked = useRef(false);
  const recoveryPending = useRef(false);
  const recoveryIdentityValid = useRef(true);
  const localCopy = useRef<RecoveryCopy | undefined>(undefined);
  const recoveryReloadAllowed = useRef(false);
  const [tool, setTool] = useState("select"),
    [smoothPen, setSmoothPen] = useState(true),
    [erasing, setErasing] = useState<string[]>([]),
    [eraserPoint, setEraserPoint] = useState<{ x: number; y: number }>(),
    [selected, setSelected] = useState<string[]>([]),
    [draft, setDraft] = useState<Item>(),
    [uploadingImage, setUploadingImage] = useState(false),
    [clipboardBusy, setClipboardBusy] = useState(false),
    [clipboardProgress, setClipboardProgress] = useState<{
      completed: number;
      total: number;
    }>(),
    [clipboardMessage, setClipboardMessage] = useState(""),
    [noteImport, setNoteImport] = useState<{ text: string }>(),
    [formatting, setFormatting] = useState<Item[]>(),
    [formattingMode, setFormattingMode] = useState<"text" | "type">("text"),
    [lineFormatting, setLineFormatting] = useState<Item[]>(),
    [gridLayout, setGridLayout] = useState<GridDraft>(),
    [imageCropping, setImageCropping] = useState<Item>(),
    [linkEditing, setLinkEditing] = useState<Item>(),
    [sharingElement, setSharingElement] = useState<Item>(),
    [textReplacing, setTextReplacing] = useState<ReplaceDraft>(),
    [commandsOpen, setCommandsOpen] = useState(false),
    [pendingCommand, setPendingCommand] = useState<string>(),
    [agendaEditing, setAgendaEditing] = useState<Item>(),
    [kanbanEditing, setKanbanEditing] = useState<Item>(),
    [timelineEditing, setTimelineEditing] = useState<Item>(),
    [outlineImport, setOutlineImport] = useState<string>(),
    [tableEditing, setTableEditing] = useState<Item>(),
    [tableStart, setTableStart] = useState<{ row: number; column: number }>(),
    [cellEdit, setCellEdit] = useState<{
      id: string;
      row: number;
      column: number;
      value: string;
    }>(),
    [timerPreset, setTimerPreset] = useState<AgendaTimerPreset>(),
    [copiedStyle, setCopiedStyle] = useState<StyleSample | undefined>(
      rememberedStyle,
    ),
    [styleTransfer, setStyleTransfer] = useState<{
      items: Item[];
      sample: StyleSample;
    }>(),
    [contourFormatting, setContourFormatting] = useState<{
      items: Item[];
      penDefaults?: boolean;
    }>(),
    [penSettings, setPenSettings] = useState({
      stroke: "#34564c",
      strokeWidth: 3,
      strokeStyle: "solid" as NonNullable<Item["strokeStyle"]>,
    }),
    [geometryEdit, setGeometryEdit] = useState<Item>(),
    [endpointEditing, setEndpointEditing] = useState<ConnectionDraft>(),
    [scaling, setScaling] = useState<ScaleDraft>(),
    [presentation, setPresentation] = useState<string>(),
    [sharing, setSharing] = useState(false),
    [invitedAt, setInvitedAt] = useState(0),
    [following, setFollowing] = useState<string>(),
    [stageShare, setStageShare] = useState<StageShare | null>(null),
    [autoFollow, setAutoFollow] = useState(() =>
      wantsAutoFollow(location.search),
    ),
    [dismissedInvites, setDismissedInvites] = useState<string[]>([]),
    [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 }),
    [imageImport, setImageImport] = useState<{
      files: File[];
      position?: { x: number; y: number };
    }>(),
    [fileDragOver, setFileDragOver] = useState(false),
    [pdfJob, setPdfJob] = useState<{
      file: File;
      position?: { x: number; y: number };
      originalId?: string;
    }>(),
    [marquee, setMarquee] = useState<Box>(),
    [snapping, setSnapping] = useState(true),
    [proportionalDrawing, setProportionalDrawing] = useState(false),
    [guides, setGuides] = useState<SnapGuide[]>([]),
    [multi, setMulti] = useState(false),
    [historyTick, setHistoryTick] = useState(0),
    [view, setView] = useState({ x: 80, y: 80, z: 1 }),
    [panel, setPanel] = useState(""),
    [versionTick, setVersionTick] = useState(0),
    [searchQuery, setSearchQuery] = useState(""),
    [searchKind, setSearchKind] = useState<SearchKind>("all"),
    [searchActive, setSearchActive] = useState<string>(),
    [filesTick, setFilesTick] = useState(0),
    [inviteTick, setInviteTick] = useState(0),
    [editText, setEditText] = useState<
      Item & { originalText: string; originalRichText?: Item["richText"] }
    >(),
    [fitTextOnSave, setFitTextOnSave] = useState(false),
    [textEditError, setTextEditError] = useState("");
  const itemActions = useRef<BoardItemActions>({
    keyDown() {},
    doubleClick() {},
  });
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const privacyRevision = useRef<number | undefined>(undefined);
  const privacyGeneration = useRef(0);
  const sceneRef = useRef(scene),
    // Saves send only objects the server has not confirmed (not the whole board).
    serverStamps = useRef<ServerStamps>(new Map()),
    dirty = useRef(false),
    timer = useRef<ReturnType<typeof setTimeout>>(undefined),
    saving = useRef(false),
    lockPending = useRef(false),
    alive = useRef(true),
    history = useRef(new EditorHistory()),
    svg = useRef<SVGSVGElement>(null),
    imageInput = useRef<HTMLInputElement>(null),
    pdfInput = useRef<HTMLInputElement>(null),
    drag = useRef<any>(null),
    pointers = useRef(new Map<number, { x: number; y: number }>()),
    pinch = useRef<any>(null);
  const pasting = useRef(false);
  const cameraHistory = useRef(new CameraHistory());
  const [cameraBackCount, setCameraBackCount] = useState(0);
  const viewRef = useRef(view);
  viewRef.current = view;
  function jumpView(next: typeof view, remember = true) {
    if (remember)
      cameraHistory.current.remember(viewRef.current, next, canvasSize);
    setCameraBackCount(cameraHistory.current.length);
    viewRef.current = next;
    setView(next);
  }
  function previousView() {
    if (editorModalBusy || pointers.current.size) return;
    const previous = cameraHistory.current.back(viewRef.current, canvasSize);
    setCameraBackCount(cameraHistory.current.length);
    if (!cameraHistory.current.length)
      requestAnimationFrame(() => searchTrigger.current?.focus());
    if (!previous) return;
    viewRef.current = previous;
    setView(previous);
    setSearchActive(undefined);
    setPanel("");
  }
  const saveAttempts = useRef(0),
    saveBlocked = useRef(false),
    saveAbort = useRef<AbortController | undefined>(undefined);
  const fileOperations = useRef(0);
  const [fileRenameDraft, setFileRenameDraft] = useState<FileRenameDraft>();
  const [fileLibraryView, setFileLibraryView] = useState(newFileLibraryView);
  const [participantView, setParticipantView] = useState(newParticipantView);
  const fileRenameDraftRef = useRef(fileRenameDraft);
  fileRenameDraftRef.current = fileRenameDraft;
  const textEditorInput = useRef<HTMLTextAreaElement>(null);
  const richTextInput = useRef<HTMLDivElement>(null);
  const exitState = useRef({ text: false, comments: false, operation: false });
  function readExitState() {
    return {
      ...exitState.current,
      fileDraft: fileRenameDirty(fileRenameDraftRef.current),
      files: !!imageUpload.current || fileOperations.current > 0,
      operation:
        exitState.current.operation ||
        !!drag.current ||
        !!pinch.current ||
        lockPending.current,
      dirty: dirty.current,
      saving: saving.current,
    };
  }
  useEffect(() => {
    if (
      errorNotice.navigation &&
      !boardExitBlockers(readExitState()).some(
        (reason) => reason.kind === errorNotice.navigation,
      )
    )
      setErrorNotice((current) =>
        current === errorNotice ? { message: "", files: false } : current,
      );
  });
  const imageUpload = useRef<AbortController | undefined>(undefined);
  const clipboardTransfer = useRef<AbortController | undefined>(undefined);
  const imageUploadRights = useRef({ content: false, files: false });
  const fileDragDepth = useRef(0);
  useEffect(() => {
    const reset = () => {
      fileDragDepth.current = 0;
      setFileDragOver(false);
    };
    const outside = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) {
        event.preventDefault();
        if (event.type === "dragover") event.dataTransfer.dropEffect = "none";
        else reset();
      }
    };
    window.addEventListener("dragover", outside);
    window.addEventListener("drop", outside);
    window.addEventListener("dragend", reset);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("dragover", outside);
      window.removeEventListener("drop", outside);
      window.removeEventListener("dragend", reset);
      window.removeEventListener("blur", reset);
    };
  }, []);
  const searchTrigger = useRef<HTMLButtonElement>(null);
  const layersTrigger = useRef<HTMLButtonElement>(null);
  const peopleTrigger = useRef<HTMLButtonElement>(null);
  const timerTrigger = useRef<HTMLButtonElement>(null);
  const workshopDrawer = useRef<HTMLElement>(null);
  const workshopFocus = useRef<string | undefined>(undefined);
  useEffect(() => {
    const requested = workshopFocus.current;
    workshopFocus.current = undefined;
    if (requested !== panel) return;
    // Keyboard entry goes straight to the panel; pointer entry never opens a mobile keyboard.
    (
      workshopDrawer.current?.querySelector<HTMLElement>(
        "input:not(:disabled), select:not(:disabled)",
      ) ??
      workshopDrawer.current?.querySelector<HTMLElement>(
        "button:not(:disabled)",
      )
    )?.focus();
  }, [panel]);
  function toggleWorkshopPanel(which: "people" | "timer", keyboard: boolean) {
    workshopFocus.current = undefined;
    if (panel === which) closeWorkshopPanel();
    else {
      if (keyboard) workshopFocus.current = which;
      setPanel(which);
    }
  }
  function closeWorkshopPanel() {
    const trigger = panel === "people" ? peopleTrigger : timerTrigger;
    setPanel("");
    trigger.current?.focus({ preventScroll: true });
  }
  const elementLinkTrigger = useRef<HTMLElement | null>(null);
  function closeElementLink() {
    setSharingElement(undefined);
    requestAnimationFrame(() => {
      if (elementLinkTrigger.current?.isConnected)
        elementLinkTrigger.current.focus();
      else layersTrigger.current?.focus();
    });
  }
  function openElementLink(item: Item) {
    if (dirty.current || saving.current) {
      setError(
        uiText("Bitte warten, bis die Boardänderungen gespeichert sind, und den Elementlink dann erneut öffnen."),
      );
      return;
    }
    if (item.isDeleted || drag.current || presentation || following) return;
    elementLinkTrigger.current = document.activeElement as HTMLElement | null;
    setSharingElement(item);
  }
  const searchResults = useMemo(
    () => findBoardItems(scene.elements, searchQuery, searchKind),
    [scene.elements, searchQuery, searchKind],
  );
  const searchIndex = searchResults.findIndex(
    (item) => item.id === searchActive,
  );
  const searchItem = searchIndex >= 0 ? searchResults[searchIndex] : undefined;
  const searchBox = searchItem
    ? renderBox(searchItem, scene.elements)
    : undefined;
  function openNavigator() {
    if (
      editText ||
      mediaUploadKind ||
      imageImport ||
      pdfJob ||
      noteImport ||
      formatting ||
      lineFormatting ||
      contourFormatting ||
      imageCropping ||
      styleTransfer ||
      gridLayout ||
      linkEditing ||
      textReplacing ||
      commandsOpen ||
      agendaEditing ||
      geometryEdit ||
      endpointEditing ||
      scaling ||
      presentation ||
      following ||
      drag.current
    )
      return;
    setPanel("navigate");
    if (panel === "navigate")
      document
        .querySelector<HTMLInputElement>(".board-navigator input")
        ?.focus();
  }
  function closeNavigator() {
    setPanel("");
    searchTrigger.current?.focus();
  }
  function locateResult(item: Item) {
    setSelected([]);
    setTool("select");
    setSearchActive(item.id);
    fit(item);
    if (panel === "navigate") closeNavigator();
    else setPanel("");
  }
  function stepResult(step: -1 | 1) {
    const item = nextResult(searchResults, searchActive, step);
    if (item) locateResult(item);
  }
  const initiallyFitted = useRef(false);
  useEffect(() => {
    if (
      fitOnOpen &&
      !elementTarget.id &&
      !elementTarget.invalid &&
      board &&
      canvasSize.width > 0 &&
      canvasSize.height > 0 &&
      !initiallyFitted.current
    ) {
      initiallyFitted.current = true;
      fit(undefined, false);
    }
  }, [
    fitOnOpen,
    board?.id,
    canvasSize.width,
    canvasSize.height,
    elementTarget.id,
    elementTarget.invalid,
  ]);
  const presence = usePresence(
    selected,
    presentation !== undefined || following !== undefined,
  );
  const count = presence.peers.length;
  const rights = board?.capabilities ?? boardCapabilities(board?.role);
  const workshopWritable = rights.workshop && !recovery && !recoveryBusy;
  const reactionControls = (
    <div className="workshop-feedback">
      <LiveReactions presence={presence} />
      <HandQueue presence={presence} canModerate={workshopWritable} />
    </div>
  );
  const workshopTimer = useWorkshopTimer(id);
  const workshopFlow = useWorkshopFlow(id);
  const [flowFollow, setFlowFollow] = useState(true);
  const [flowNow, setFlowNow] = useState(Date.now);
  useEffect(() => {
    if (!workshopFlow.flow.active) return;
    const tick = setInterval(() => setFlowNow(Date.now()), 30000);
    return () => clearInterval(tick);
  }, [workshopFlow.flow.active]);
  const comments = useComments(id);
  const initialThread = useRef(
    new URLSearchParams(location.search).get("thread"),
  );
  useEffect(() => {
    const thread = initialThread.current;
    if (!thread || !comments.loaded) return;
    initialThread.current = null;
    if (comments.state.threads.some((t) => t.id === thread)) {
      comments.focus(thread);
      setPanel("comments");
    } else setError(uiText("Die verlinkte Diskussion ist nicht mehr verfügbar."));
  }, [comments.loaded]);
  const visitedElement = useRef<string | undefined>(undefined);
  const editorModalBusy = !!(
    privacyOpen ||
    editText ||
    mediaUploadKind ||
    imageImport ||
    pdfJob ||
    noteImport ||
    formatting ||
    lineFormatting ||
    contourFormatting ||
    imageCropping ||
    styleTransfer ||
    gridLayout ||
    linkEditing ||
    sharingElement ||
    textReplacing ||
    commandsOpen ||
    agendaEditing ||
    geometryEdit ||
    endpointEditing ||
    scaling ||
    presentation ||
    following ||
    comments.editing ||
    drag.current
  );
  const targetNavigationBusy = !!panel || editorModalBusy;
  useEffect(() => {
    const key = elementTarget.invalid
      ? "invalid:"
      : elementTarget.id
        ? `object:${elementTarget.id}`
        : undefined;
    if (!key) {
      visitedElement.current = undefined;
      return;
    }
    if (
      !board ||
      !canvasSize.width ||
      !canvasSize.height ||
      visitedElement.current === key
    )
      return;
    if (targetNavigationBusy) {
      setClipboardMessage(
        uiText("Linkziel wartet: Bitte die offene Bearbeitung oder Seitenleiste schließen."),
      );
      return;
    }
    visitedElement.current = key;
    initiallyFitted.current = true;
    const result = findElementTarget(sceneRef.current.elements, elementTarget);
    setSelected([]);
    setTool("select");
    setPanel("");
    setSearchQuery("");
    setSearchKind("all");
    if (result.item) {
      setSearchActive(result.item.id);
      fit(result.item);
      setClipboardMessage(
        uiText("Verlinktes Element: {0}", (result.item.text || labels[result.item.type]).slice(0, 160)),
      );
    } else {
      setSearchActive(undefined);
      setError(result.error || uiText("Element nicht gefunden."));
      fit();
    }
  }, [
    elementTarget.id,
    elementTarget.invalid,
    board?.id,
    canvasSize.width,
    canvasSize.height,
    targetNavigationBusy,
  ]);
  const voting = useVoting(id);
  exitState.current = {
    text: pendingTextEdit(editText, fitTextOnSave),
    comments: comments.busy || comments.hasDrafts,
    operation: workshopTimer.busy || voting.busy,
  };
  const recoveryState = useRef<RecoveryState>({
    dirty: false,
    saving: false,
    busy: false,
    commentDrafts: false,
    drafts: [],
  });
  recoveryState.current = {
    dirty: false,
    saving: false,
    busy:
      uploadingImage ||
      clipboardBusy ||
      comments.busy ||
      workshopTimer.busy ||
      voting.busy,
    commentDrafts: comments.hasDrafts,
    drafts: Object.entries({
      ElementLinkDialog: sharingElement,
      CommentEdit: comments.editing,
      TextEditor: editText,
      FileRename: fileRenameDirty(fileRenameDraft),
      NoteImport: noteImport,
      TextFormatDialog: formattingMode === "text" && formatting,
      ItemTypeDialog: formattingMode === "type" && formatting,
      ConnectionFormatDialog: lineFormatting,
      ContourDialog: contourFormatting,
      ImageCropDialog: imageCropping,
      StyleTransferDialog: styleTransfer,
      GridDialog: gridLayout,
      ItemLinkDialog: linkEditing,
      ReplaceTextDialog: textReplacing,
      CommandDialog: commandsOpen,
      AgendaDialog: agendaEditing,
      GeometryDialog: geometryEdit,
      ConnectionDialog: endpointEditing,
      ScaleDialog: scaling,
      PdfImport: pdfJob,
      ImageImport: imageImport,
      PendingCommand: pendingCommand,
      Drawing: draft,
      TimerPreset: timerPreset,
      GuestLinks: panel === "share",
      VotingPanel: panel === "voting",
      // Panels can contain local form values that are not owned by Board.
      OpenPanel:
        panel && panel !== "share" && panel !== "voting" ? panel : undefined,
    })
      .filter(([, value]) => !!value)
      .map(([feature]) => feature),
  };
  async function reloadFeature(feature: string) {
    await prepareFeatureReload(
      () => ({
        ...recoveryState.current,
        dirty: dirty.current,
        saving: saving.current,
        busy:
          recoveryState.current.busy ||
          !!drag.current ||
          !!pinch.current ||
          pasting.current ||
          lockPending.current ||
          fileOperations.current > 0,
      }),
      flush,
      feature,
    );
    if (!alive.current) throw new Error(uiText("Das Board ist nicht mehr geöffnet."));
    window.location.reload();
  }
  const timerDisplay = (
    <TimerBadge timer={workshopTimer} connected={count > 0} />
  );
  const presentationTrigger = useRef<HTMLElement | null>(null);
  const [presentationReturnFrame, setPresentationReturnFrame] = useState<{
    id: string;
    viewport?: { width: number; height: number };
  }>();
  const presentationFit = useRef(fit);
  presentationFit.current = fit;
  const [followingReturn, setFollowingReturn] = useState<SharedView>();
  const followingFit = useRef(fitBox);
  followingFit.current = fitBox;
  useEffect(() => {
    if (!followingReturn || following || presentation) return;
    // Closing the participants panel changes the available board width.
    const timer = setTimeout(() => {
      if (!alive.current) return;
      setFollowingReturn(undefined);
      const target = followedLocation(
        sceneRef.current.elements,
        followingReturn,
      );
      if (!target.box) {
        setError(
          uiText("Der gezeigte Rahmen ist nicht mehr vorhanden. Die bisherige Boardansicht bleibt erhalten."),
        );
        restoreFollowingFocus();
        return;
      }
      setSelected(target.frame ? [target.frame.id] : []);
      followingFit.current(target.box, !!target.frame);
      // Large boards only draw nearby objects: focus after the view update renders.
      requestAnimationFrame(() => {
        const focus = target.frame
          ? svg.current?.querySelector<SVGGElement>(
              `[data-item="${CSS.escape(target.frame.id)}"]`,
            )
          : svg.current;
        focus?.focus({ preventScroll: true });
      });
    }, 50);
    return () => clearTimeout(timer);
  }, [
    followingReturn,
    following,
    presentation,
    canvasSize.width,
    canvasSize.height,
  ]);
  useEffect(() => {
    if (!presentationReturnFrame || presentation) return;
    // Native fullscreen transitions can resize after exitFullscreen resolves.
    // Wait for a quiet viewport, restarting if its dimensions change again.
    const timer = setTimeout(
      () => {
        if (!alive.current) return;
        setPresentationReturnFrame(undefined);
        const current = sceneRef.current.elements.find(
          (item) =>
            item.id === presentationReturnFrame.id &&
            item.type === "frame" &&
            !item.isDeleted,
        );
        if (current) {
          presentationFit.current(current);
          requestAnimationFrame(() =>
            svg.current
              ?.querySelector<SVGGElement>(
                `[data-item="${CSS.escape(current.id)}"]`,
              )
              ?.focus({ preventScroll: true }),
          );
        } else {
          setError(
            uiText("Der gezeigte Rahmen ist nicht mehr vorhanden. Die bisherige Boardansicht bleibt erhalten."),
          );
          restorePresentationFocus();
        }
      },
      presentationReturnFrame.viewport &&
        (window.innerWidth !== presentationReturnFrame.viewport.width ||
          window.innerHeight !== presentationReturnFrame.viewport.height)
        ? 1500
        : 50,
    );
    return () => clearTimeout(timer);
  }, [
    presentationReturnFrame,
    presentation,
    canvasSize.width,
    canvasSize.height,
  ]);
  const commentable = rights.comments && !recovery && !recoveryBusy;
  const filesWritable = rights.files && !recovery && !recoveryBusy;
  const writable =
      !!board &&
      rights.content &&
      !recovery &&
      !recoveryBusy &&
      (!recoveryOwner || board.currentAccountId === recoveryOwner),
    selectedItems = scene.elements.filter(
      (e) => selected.includes(e.id) && !e.isDeleted,
    ),
    active = selectedItems.length === 1 ? selectedItems[0] : undefined,
    selectionColors = selectedItems
      .filter((i) => i.type !== "image" && !isMedia(i))
      .map((i) =>
        (isConnector(i) || i.type === "pen"
          ? (i.stroke ?? "#34564c")
          : i.color
        ).toLowerCase(),
      ),
    selectionColor =
      selectionColors.length &&
      selectionColors.every((color) => color === selectionColors[0])
        ? selectionColors[0]
        : "repeating-linear-gradient(45deg, #879990 0 3px, #ffffff 3px 6px)",
    displayElements = scene.elements.map((i) =>
      draft?.id === i.id ? draft : i,
    );
  const kanbanCounts = useMemo(
    () =>
      scene.elements
        .filter((i) => isKanban(i) && !i.timeline)
        .map((frame) => ({
          frame,
          counts: kanbanCards(frame, scene.elements).map((c) => c.length),
        })),
    [scene.elements],
  );
  const flowFrames = useMemo(
    () => agendaFrames(scene.elements),
    [scene.elements],
  );
  // Moderated flow: moderators and following participants move along.
  const flowFrame = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const next = workshopFlow.flow.active ? workshopFlow.flow.frameId : null;
    const previous = flowFrame.current;
    flowFrame.current = next;
    if (!next || next === previous || presentation || following) return;
    if (!workshopWritable && !flowFollow) return;
    const frame = sceneRef.current.elements.find(
      (i) => i.id === next && !i.isDeleted,
    );
    if (frame) fit(frame);
  }, [workshopFlow.flow.frameId, workshopFlow.flow.active]);
  const mindmapHidden = useMemo(
    () => hiddenMindmapIds(scene.elements),
    [scene.elements],
  );
  // Large boards draw only objects near the visible area (plus half a screen
  // around it), so panning, zooming and live updates stay fluid on tablets.
  const cullView =
    displayElements.length > 500 && canvasSize.width && canvasSize.height
      ? {
          left: (-view.x - canvasSize.width / 2) / view.z,
          right: (canvasSize.width * 1.5 - view.x) / view.z,
          top: (-view.y - canvasSize.height / 2) / view.z,
          bottom: (canvasSize.height * 1.5 - view.y) / view.z,
        }
      : null;
  itemActions.current = {
    keyDown(e, item) {
      if (lockPending.current || drag.current) return;
      if (
        e.key === "Enter" &&
        !(e.shiftKey && isMindmapNode(item)) &&
        writable &&
        editable(item) &&
        item.type !== "pen"
      ) {
        e.preventDefault();
        e.stopPropagation();
        setSelected([item.id]);
        openText(item);
      }
      if (e.key === " ") {
        e.preventDefault();
        e.stopPropagation();
        setSelected((current) =>
          selectCanvasItem(
            sceneRef.current.elements,
            current,
            item.id,
            e.shiftKey ? "toggle" : "replace",
          ),
        );
      }
    },
    doubleClick(item, event) {
      if (
        tool === "select" &&
        writable &&
        editable(item) &&
        item.type !== "pen"
      ) {
        if (item.type === "table" && event) {
          // Open the table editor at the cell that was double-clicked.
          const p = world(event.clientX, event.clientY);
          const fractions = columnFractions(item);
          let x = (p.x - item.x) / item.width,
            column = 0;
          while (column < fractions.length - 1 && x > fractions[column]) {
            x -= fractions[column];
            column++;
          }
          const rows = item.tableCells?.length || 1;
          const row = Math.max(
            0,
            Math.min(
              rows - 1,
              Math.floor(((p.y - item.y) / item.height) * rows),
            ),
          );
          // Type directly into the cell; the table editor stays available
          // via Enter or the text button for rows and columns.
          openCell(item, row, column);
          return;
        }
        setTableStart(undefined);
        openText(item);
      }
    },
  };
  const frames = presentationFrames(scene.elements);
  imageUploadRights.current = { content: writable, files: filesWritable };
  const invitation = presence.peers.find(
    (p) =>
      p.id !== presence.self &&
      p.view &&
      p.invitation &&
      !dismissedInvites.includes(p.invitation.id),
  );
  useEffect(() => {
    if (!svg.current) return;
    const observer = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      setCanvasSize({ width, height });
    });
    observer.observe(svg.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const extras = {
      ...(presentation && stageShare?.pointer
        ? { pointer: stageShare.pointer }
        : {}),
      ...(presentation && stageShare?.blank ? { blank: stageShare.blank } : {}),
    };
    const free = presentation ? stageShare?.free : null;
    presence.share(
      sharing && workshopWritable && !following
        ? presentation
          ? free
            ? { kind: "canvas", ...free, ...extras }
            : { kind: "frame", frameId: presentation, ...extras }
          : cameraView(view, canvasSize)
        : null,
    );
  }, [
    sharing,
    workshopWritable,
    following,
    presentation,
    view,
    canvasSize,
    stageShare,
  ]);
  // A viewer link (QR code) follows the first shared presentation once.
  useEffect(() => {
    if (!autoFollow || following || presentation) return;
    const presenter = presence.peers.find(
      (p) => p.id !== presence.self && p.view,
    );
    if (!presenter) return;
    setAutoFollow(false);
    window.history.replaceState(
      window.history.state,
      "",
      withoutFollowParam(location.href),
    );
    beginFollowing(presenter.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFollow, following, presentation, presence.peers, presence.self]);
  const sharingControls = workshopWritable ? (
    <SharingControls
      sharing={sharing}
      connected={count > 0}
      sentAt={invitedAt}
      onShare={setSharing}
      onInvite={() => {
        if (presence.invite()) setInvitedAt(Date.now());
      }}
    />
  ) : undefined;
  function beginFollowing(peerId: string) {
    if (
      drag.current ||
      editText ||
      mediaUploadKind ||
      imageImport ||
      pdfJob ||
      noteImport ||
      formatting ||
      lineFormatting ||
      contourFormatting ||
      imageCropping ||
      styleTransfer ||
      gridLayout ||
      linkEditing ||
      textReplacing ||
      commandsOpen ||
      agendaEditing ||
      geometryEdit ||
      endpointEditing ||
      scaling ||
      pasting.current ||
      uploadingImage
    ) {
      setError(uiText("Bitte zuerst die aktuelle Bearbeitung abschließen."));
      return;
    }
    if (
      !presence.peers.some(
        (p) => p.id === peerId && p.id !== presence.self && p.view,
      )
    )
      return;
    presentationTrigger.current = document.activeElement as HTMLElement | null;
    setSharing(false);
    setFollowingReturn(undefined);
    setFollowing(peerId);
    setDismissedInvites((ids) => [
      ...ids.slice(-49),
      ...presence.peers
        .filter((p) => p.id === peerId && p.invitation)
        .map((p) => p.invitation!.id),
    ]);
  }
  function finishFollowing(location?: SharedView) {
    if (!alive.current) return;
    setFollowing(undefined);
    if (location) {
      setPanel("");
      setTool("select");
      setFollowingReturn({ ...location });
    } else requestAnimationFrame(restoreFollowingFocus);
  }
  function restoreFollowingFocus() {
    if (!alive.current) return;
    const trigger = presentationTrigger.current;
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    else
      (
        document.querySelector<HTMLInputElement>("[data-participant-search]") ??
        document.querySelector<HTMLButtonElement>("[data-participants-button]")
      )?.focus({ preventScroll: true });
  }
  function apply(next: Scene) {
    sceneRef.current = next;
    setScene(next);
  }
  function acceptBoard(data: BoardData) {
    if (data.privacy.revision < (privacyRevision.current ?? 0)) return;
    const changed = privacyRevision.current !== data.privacy.revision;
    privacyRevision.current = data.privacy.revision;
    setBoard(data);
    if (changed) {
      privacyGeneration.current++;
      saveAbort.current?.abort();
      clearTimeout(timer.current);
      if (localCopy.current && dirty.current) {
        persistCopy(localCopy.current);
        recoveryPending.current = true;
        setRecovery(localCopy.current);
        setRecoveryIssue(
          uiText("Die Sichtbarkeit wurde geändert. Ungespeicherte Boardänderungen bleiben als lokale Kopie erhalten."),
        );
      }
      dirty.current = false;
      saveBlocked.current = false;
      lockPending.current = false;
      serverStamps.current = new Map();
      history.current = new EditorHistory();
      drag.current = null;
      pointers.current.clear();
      pinch.current = null;
      setSelected([]);
      setPanel("");
      setPresentation(undefined);
      setFollowing(undefined);
      setSaveFeedback({ phase: "idle" });
      confirmScene(serverStamps.current, data.scene);
      apply(data.scene);
    } else {
      confirmScene(serverStamps.current, data.scene);
      apply(
        data.privacy.restricted
          ? data.scene
          : merge(sceneRef.current, data.scene),
      );
    }
  }
  async function refreshPrivacy() {
    const data = await api<BoardData>("/boards/" + id);
    if (alive.current) acceptBoard(data);
  }
  async function flush() {
    const generation = privacyGeneration.current;
    if (
      !dirty.current ||
      saving.current ||
      saveBlocked.current ||
      recoveryPending.current ||
      !recoveryIdentityValid.current ||
      !alive.current
    )
      return;
    clearTimeout(timer.current);
    let succeeded = false;
    let retryDelay = 400;
    const abort = new AbortController();
    saveAbort.current = abort;
    saving.current = true;
    dirty.current = false;
    setSaveFeedback((current) => ({ ...current, phase: "saving" }));
    try {
      const elements = unsavedChanges(serverStamps.current, sceneRef.current);
      const result: Scene = elements.length
        ? await requestWithDeadline(
            (signal) =>
              api<Scene>(
                "/boards/" + id + "/scene",
                "PUT",
                { elements, files: {} },
                { signal },
              ),
            abort.signal,
          )
        : { elements: [], files: {} };
      if (generation !== privacyGeneration.current) return false;
      confirmScene(serverStamps.current, result);
      succeeded = true;
      if (alive.current) {
        apply(merge(sceneRef.current, result));
        if (localCopy.current)
          persistCopy(
            acknowledgeRecovery(localCopy.current, result, sceneRef.current),
          );
        saveAttempts.current = 0;
        saveBlocked.current = false;
        setSaveFeedback({
          phase: dirty.current ? "pending" : "idle",
          lastSavedAt: Date.now(),
        });
        if (!dirty.current) lockPending.current = false;
      }
    } catch (e) {
      if (generation !== privacyGeneration.current) return false;
      dirty.current = true;
      let failure = e;
      if ((e as { status?: number }).status === 409) {
        try {
          const latest = await requestWithDeadline(
            (signal) =>
              api<BoardData>("/boards/" + id, "GET", undefined, { signal }),
            abort.signal,
          );
          confirmScene(serverStamps.current, latest.scene);
          const conflictId = (e as { conflictId?: string }).conflictId;
          if (!conflictId) throw e;
          const recovered = merge(
            {
              elements: sceneRef.current.elements.filter(
                (i) => i.id !== conflictId,
              ),
              files: {},
            },
            latest.scene,
          );
          if (alive.current) {
            apply(recovered);
            if (localCopy.current)
              persistCopy(
                acknowledgeRecovery(localCopy.current, latest.scene, recovered),
              );
          }
          dirty.current =
            JSON.stringify(recovered) !== JSON.stringify(latest.scene);
          lockPending.current = false;
          if (alive.current) setError((e as Error).message);
          failure = new Error(
            uiText("Übrige Änderungen werden nach dem Konflikt erneut gespeichert."),
          );
        } catch (recoveryError) {
          failure = recoveryError;
          /* Keep pending changes if refresh fails. */
        }
      }
      if (alive.current) {
        if (dirty.current) {
          const policy = saveFailure(failure, ++saveAttempts.current);
          saveBlocked.current = policy.blocked;
          retryDelay = policy.retryDelay ?? 0;
          setSaveFeedback((current) => ({
            ...current,
            phase: "failed",
            ...policy,
          }));
        } else {
          saveAttempts.current = 0;
          setSaveFeedback((current) => ({
            phase: "idle",
            lastSavedAt: current.lastSavedAt,
          }));
        }
      }
    } finally {
      saving.current = false;
      if (saveAbort.current === abort) saveAbort.current = undefined;
      clearTimeout(timer.current);
      if (dirty.current && alive.current && !saveBlocked.current)
        timer.current = setTimeout(flush, retryDelay);
    }
    return succeeded;
  }
  function change(items: Item[]) {
    if (!writable) return;
    if (recoveryOwner) {
      const copy = captureRecovery(
        localCopy.current,
        recoveryOwner,
        id,
        sceneRef.current,
        items,
      );
      // A drag can emit dozens of changes per second; persist its final state once.
      if (drag.current) localCopy.current = copy;
      else persistCopy(copy);
    }
    apply(merge(sceneRef.current, { elements: items, files: {} }));
    dirty.current = true;
    if (!saveBlocked.current && !saving.current) {
      setSaveFeedback((current) => ({ ...current, phase: "pending" }));
      clearTimeout(timer.current);
      timer.current = setTimeout(
        flush,
        saveAttempts.current
          ? saveFailure(undefined, saveAttempts.current).retryDelay
          : 400,
      );
    }
  }
  function retrySave() {
    if (saving.current || !dirty.current || !alive.current) return;
    saveBlocked.current = false;
    saveAttempts.current = 0;
    clearTimeout(timer.current);
    void flush();
  }
  function persistCopy(copy: RecoveryCopy) {
    localCopy.current = copy.entries.length ? copy : undefined;
    try {
      writeRecovery(sessionStorage, copy);
      setLocalCopyFailed(false);
      setLocalCopyStatus(
        copy.entries.length
          ? uiText("Lokale Wiederherstellungskopie für diesen Tab aktualisiert. Nach Neuladen mit demselben Konto verfügbar; kein Schutz beim Schließen des Tabs.")
          : "",
      );
    } catch (e) {
      setLocalCopyFailed(true);
      setLocalCopyStatus(
        e instanceof Error && e.message.includes("2 MB")
          ? e.message
          : uiText("Die lokale Kopie konnte nicht aktualisiert werden. Bitte den Tab geöffnet lassen; bei Neuladen können Änderungen fehlen."),
      );
    }
  }
  async function restoreLocalCopy() {
    if (!recovery || recoveryBusy) return;
    setRecoveryBusy(true);
    setRecoveryIssue("");
    try {
      const latest = await requestWithDeadline((signal) =>
        api<BoardData>("/boards/" + id, "GET", undefined, { signal }),
      );
      if (!alive.current) return;
      setBoard(latest);
      confirmScene(serverStamps.current, latest.scene);
      apply(merge(sceneRef.current, latest.scene));
      if (latest.currentAccountId !== recoveryOwner)
        throw new Error(
          uiText("Die Anmeldung wurde geändert. Bitte mit dem ursprünglichen Konto neu anmelden; die lokale Kopie bleibt erhalten."),
        );
      if (!(latest.capabilities ?? boardCapabilities(latest.role)).content)
        throw new Error(
          uiText("Zum Wiederherstellen werden Bearbeitungsrechte benötigt. Die lokale Kopie bleibt erhalten."),
        );
      // Use the latest received scene as well as the request result.
      const items = planRecovery(recovery, sceneRef.current);
      history.current.record(sceneRef.current.elements, items);
      apply(merge(sceneRef.current, { elements: items, files: {} }));
      persistCopy(
        acknowledgeRecovery(recovery, latest.scene, sceneRef.current),
      );
      recoveryPending.current = false;
      setRecovery(undefined);
      dirty.current = items.length > 0;
      if (items.length) {
        setSaveFeedback({ phase: "pending" });
        setHistoryTick((n) => n + 1);
        void flush();
      } else
        setClipboardMessage(
          uiText("Die lokalen Änderungen sind bereits auf dem Server gespeichert."),
        );
    } catch (e) {
      if (alive.current) setRecoveryIssue((e as Error).message);
    } finally {
      if (alive.current) setRecoveryBusy(false);
    }
  }
  function discardLocalCopy() {
    if (!recovery || !recoveryOwner || recoveryBusy) return;
    try {
      sessionStorage.removeItem(recoveryKey(recoveryOwner, id));
      localCopy.current = undefined;
      recoveryPending.current = false;
      setRecovery(undefined);
      setRecoveryIssue("");
      setLocalCopyStatus("");
    } catch {
      setRecoveryIssue(
        uiText("Die lokale Kopie konnte nicht entfernt werden. Bitte Browsereinstellungen prüfen."),
      );
    }
  }
  function reloadWithCopy() {
    try {
      prepareRecoveryReload(
        sessionStorage,
        localCopy.current,
        sceneRef.current,
        {
          ...recoveryState.current,
          dirty: dirty.current,
          saving: saving.current,
          busy:
            recoveryState.current.busy ||
            !!drag.current ||
            !!pinch.current ||
            pasting.current ||
            lockPending.current ||
            fileOperations.current > 0,
        },
      );
      recoveryReloadAllowed.current = true;
      window.location.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function alter(item: Item, patch: Partial<Item>) {
    commit([update(item, patch)]);
  }
  function commit(items: Item[], endpointEdit = false, carryContents = true) {
    if (!writable) return;
    try {
      if (carryContents)
        items = carryFrameContents(sceneRef.current.elements, items);
      // Kanban frames keep their cards stacked in columns.
      items = arrangeKanbans(sceneRef.current.elements, items);
      // Mindmaps cascade deletions and keep their tree layout.
      items = arrangeMindmaps(sceneRef.current.elements, items);
    } catch (e) {
      setError((e as Error).message);
      return;
    }
    if (
      items.some(
        (i) => i.type === "frame" && (i.width > 10000 || i.height > 10000),
      )
    ) {
      setError(uiText("Der Rahmen ist zu groß. Maximal 10.000 × 10.000 Boardpunkte."));
      return;
    }
    if (
      endpointEdit &&
      items.some(
        (i) =>
          i.width > 10000 ||
          i.height > 10000 ||
          Math.abs(i.x) > 1000000 ||
          Math.abs(i.y) > 1000000,
      )
    ) {
      setError(
        uiText("Die Verbindung ist zu groß. Bitte den Endpunkt näher platzieren."),
      );
      return;
    }
    if (lockPending.current) {
      setError(uiText("Die Sperre wird noch gespeichert. Bitte kurz warten."));
      return;
    }
    const existing = new Map(sceneRef.current.elements.map((i) => [i.id, i]));
    const newFrames = items.filter(
      (i) =>
        i.type === "frame" && i.frameOrder === undefined && !existing.has(i.id),
    );
    if (newFrames.length) {
      const appended = new Map(
        appendFrameOrders(newFrames, newFrames, sceneRef.current.elements).map(
          (i) => [i.id, i],
        ),
      );
      items = items.map((i) => appended.get(i.id) ?? i);
    }
    items = items.filter((item) => {
      const old = existing.get(item.id);
      if (
        endpointEdit ||
        !old ||
        !isConnector(old) ||
        (!old.startBinding && !old.endBinding)
      )
        return true;
      const keepsBindings =
        JSON.stringify([old.startBinding, old.endBinding]) ===
        JSON.stringify([item.startBinding, item.endBinding]);
      return (
        !keepsBindings ||
        ["x", "y", "width", "height"].every(
          (key) => old[key as keyof Item] === item[key as keyof Item],
        )
      );
    });
    if (!items.length) {
      setError(
        uiText("Verbundene Linien folgen ihren Zielobjekten. Zum freien Verschieben zuerst „Verbindung lösen“."),
      );
      return;
    }
    if (
      items.some(
        (i) => existing.has(i.id) && !allowedChange(existing.get(i.id)!, i),
      )
    ) {
      setError(
        uiText("Auswahl enthält gesperrte Elemente. Bitte zuerst in der Ebenenliste entsperren."),
      );
      return;
    }
    history.current.record(sceneRef.current.elements, items);
    const changesLock = items.some(
      (i) => (existing.get(i.id)?.lock ?? "none") !== (i.lock ?? "none"),
    );
    change(items);
    if (changesLock) {
      lockPending.current = true;
      clearTimeout(timer.current);
      void flush();
    }
    setHistoryTick((t) => t + 1);
    return true;
  }
  function transformSelected(patch: Partial<Item>) {
    commit(selectedItems.map((item) => update(item, patch)));
  }
  function arrangeSelection(action: LayoutAction) {
    assertQuickFormatting();
    const items = layoutSelection(sceneRef.current.elements, selected, action);
    if (items.length && !commit(items))
      throw new Error(uiText("Die Ausrichtung konnte nicht übernommen werden."));
  }
  function quickStack(action: StackAction) {
    assertQuickFormatting();
    const changes = arrangeStack(sceneRef.current.elements, selected, action);
    if (changes.length && !commit(changes, false, false))
      throw new Error(uiText("Die Ebenenreihenfolge konnte nicht übernommen werden."));
  }
  function startPresentation(startId?: string) {
    if (
      drag.current ||
      editText ||
      mediaUploadKind ||
      imageImport ||
      pdfJob ||
      noteImport ||
      formatting ||
      lineFormatting ||
      contourFormatting ||
      imageCropping ||
      styleTransfer ||
      gridLayout ||
      linkEditing ||
      textReplacing ||
      commandsOpen ||
      agendaEditing ||
      geometryEdit ||
      endpointEditing ||
      scaling ||
      pasting.current ||
      uploadingImage
    )
      return;
    const frames = presentationFrames(sceneRef.current.elements);
    if (!frames.length) {
      setPanel("frames");
      return;
    }
    presentationTrigger.current = document.activeElement as HTMLElement | null;
    setPresentation(
      startId || (active?.type === "frame" ? active.id : frames[0].id),
    );
    setPresentationReturnFrame(undefined);
    setFollowingReturn(undefined);
  }
  /** Presentation order = reading order of the layout (rows, left to right). */
  function sortFrames() {
    try {
      const changes = sortFramesByPosition(sceneRef.current.elements);
      setError("");
      if (changes.length) commit(changes);
      return changes.length;
    } catch (e) {
      setError((e as Error).message);
      return -1;
    }
  }
  function insertSlide(frameId: string) {
    try {
      const { changes, slide } = insertSlideAfter(
        sceneRef.current.elements,
        frameId,
      );
      setError("");
      commit(changes);
      setSelected([slide.id]);
      fit(slide);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function reorderFrame(frameId: string, direction: -1 | 1) {
    try {
      const changes = moveSlide(sceneRef.current.elements, frameId, direction);
      setError("");
      if (changes.length) commit(changes);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function finishPresentation(
    frameId?: string,
    viewport?: { width: number; height: number },
  ) {
    if (!alive.current) return;
    setPresentation(undefined);
    setSharing(false);
    const target = frameId
      ? sceneRef.current.elements.find(
          (item) =>
            item.id === frameId && item.type === "frame" && !item.isDeleted,
        )
      : undefined;
    if (target) {
      setPanel("");
      setTool("select");
      setSelected([target.id]);
      setPresentationReturnFrame({ id: target.id, viewport });
    } else if (frameId) {
      setError(
        uiText("Der gezeigte Rahmen ist nicht mehr vorhanden. Die bisherige Boardansicht bleibt erhalten."),
      );
    }
    if (!target) requestAnimationFrame(restorePresentationFocus);
  }
  function restorePresentationFocus() {
    if (!alive.current) return;
    const trigger = presentationTrigger.current;
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    else
      document
        .querySelector<HTMLButtonElement>(
          uiText("button[aria-label=\"Rahmen präsentieren\"]"),
        )
        ?.focus();
  }
  function copyToClipboard(cut = false, event?: ClipboardEvent) {
    if (!writable || drag.current || lockPending.current || pasting.current)
      return;
    try {
      const copied = copyObjects(
        sceneRef.current.elements,
        selected,
        id,
        location.origin,
      );
      if (event) {
        if (!event.clipboardData)
          throw new Error(uiText("Zwischenablage nicht verfügbar."));
        event.clipboardData.setData("text/plain", copied.text);
        event.preventDefault();
      }
      rememberClipboard(copied.text);
      if (cut) {
        if (!commit(copied.items.map((i) => update(i, { isDeleted: true }))))
          return;
        setSelected([]);
      }
      setError("");
      setClipboardMessage(
        `${copied.items.length} ${copied.items.length === 1 ? uiText("Objekt") : uiText("Objekte")} ${cut ? uiText("ausgeschnitten") : uiText("kopiert")}${event ? "." : uiText(" · mit WiBo-Einfügen einsetzen.")}`,
      );
    } catch (e) {
      event?.preventDefault();
      setError((e as Error).message);
    }
  }
  async function pasteFromClipboard(text: string) {
    if (
      !writable ||
      pasting.current ||
      imageUpload.current ||
      drag.current ||
      lockPending.current
    )
      return;
    pasting.current = true;
    const controller = new AbortController();
    clipboardTransfer.current = controller;
    changeFileOperations(true);
    setClipboardBusy(true);
    setClipboardProgress(undefined);
    setClipboardMessage("");
    setError("");
    let copiedFiles = 0,
      uncertain = false;
    try {
      const payload = parseClipboard(text);
      const rect = svg.current!.getBoundingClientRect();
      const center = world(
        rect.left + rect.width / 2,
        rect.top + rect.height / 2,
      );
      // Validate placement before uploading any assets.
      pasteObjects(payload, center, sceneRef.current);
      const transfer = await transferClipboardImages(payload, id, {
        origin: location.origin,
        signal: controller.signal,
        canTransfer: () =>
          alive.current &&
          imageUploadRights.current.content &&
          imageUploadRights.current.files,
        download: (source, asset, signal) =>
          loadBlob(`/boards/${source}/images/${asset}`, signal),
        copyMedia: (source, asset, signal) =>
          api(
            `/boards/${id}/media/copy`,
            "POST",
            { source, asset },
            { signal },
          ),
        read: readImageData,
        upload: (name, data, signal) =>
          api(`/boards/${id}/images`, "POST", { name, data }, { signal }),
        progress: (completed, total) => {
          if (alive.current) setClipboardProgress({ completed, total });
        },
      });
      copiedFiles = transfer.copied;
      if (!transfer.ok) {
        uncertain = transfer.state === "unknown";
        throw new Error(
          uncertain
            ? uiText("Die Bestätigung einer Dateiübertragung ist unklar.")
            : transfer.message,
        );
      }
      if (!alive.current) return;
      if (
        !imageUploadRights.current.content ||
        drag.current ||
        lockPending.current
      )
        throw new Error(
          uiText("Die Auswahl konnte wegen geänderter Rechte oder laufender Bearbeitung nicht eingefügt werden."),
        );
      const items = pasteObjects(
        payload,
        center,
        sceneRef.current,
        transfer.assets,
      );
      if (!commit(items))
        throw new Error(uiText("Die Auswahl konnte nicht eingefügt werden."));
      setError("");
      setSelected(items.map((i) => i.id));
      setTool("select");
      setPanel("");
      fit({ ...items[0], ...bounds(items.map((i) => renderBox(i, items))) });
      setClipboardMessage(
        uiText("{0} {1} eingefügt.", items.length, items.length === 1 ? uiText("Objekt") : uiText("Objekte")),
      );
    } catch (e) {
      if (alive.current)
        setError(
          (e as Error).message +
            (copiedFiles || uncertain
              ? uiText(" Es wurde keine Teil-Auswahl eingefügt. Bereits übertragene Dateien bleiben unter „Dateien“. Bitte dort prüfen, bevor du die Auswahl erneut einfügst.")
              : ""),
          !!(copiedFiles || uncertain),
        );
    } finally {
      pasting.current = false;
      if (clipboardTransfer.current === controller)
        clipboardTransfer.current = undefined;
      changeFileOperations(false);
      if (alive.current) {
        setClipboardBusy(false);
        setClipboardProgress(undefined);
        if (copiedFiles || uncertain) setFilesTick((n) => n + 1);
      }
    }
  }
  function insertMindmap() {
    if (!writable || drag.current || lockPending.current) return;
    const rect = svg.current!.getBoundingClientRect();
    const root = newMindmap(
      world(rect.left + rect.width / 2, rect.top + rect.height / 2),
    );
    if (commit([root])) {
      setSelected([root.id]);
      setTool("select");
      openText(root);
    }
  }
  /** Drag a table's inner column border; one undo step per drag. */
  function startColumnDrag(
    e: React.PointerEvent<SVGRectElement>,
    table: Item,
    index: number,
  ) {
    e.stopPropagation();
    e.preventDefault();
    if (!writable || lockPending.current) return;
    const startX = world(e.clientX, e.clientY).x;
    let latest = table;
    const move = (event: PointerEvent) => {
      const dx = world(event.clientX, event.clientY).x - startX;
      latest = update(latest, {
        tableColumnWidths: dragColumnBorder(table, index, dx),
      });
      change([latest]);
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      if (latest !== table) {
        history.current.record([table], [latest]);
        setHistoryTick((t) => t + 1);
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  }
  function toggleMindmapBranch(item: Item) {
    if (!writable || !editable(item)) return;
    const current = sceneRef.current.elements.find((i) => i.id === item.id);
    if (!current) return;
    commit(
      [
        update(current, {
          mindmapCollapsed: current.mindmapCollapsed ? undefined : true,
        }),
      ],
      false,
      false,
    );
    setSelected([current.id]);
  }
  function placeMindmapOutline(text: string) {
    const rect = svg.current!.getBoundingClientRect();
    const items = mindmapFromOutline(
      text,
      world(rect.left + rect.width / 2, rect.top + rect.height / 2),
    );
    if (!commit(items, false, false))
      throw new Error(uiText("Die Mindmap konnte noch nicht eingefügt werden."));
    setOutlineImport(undefined);
    setSelected([items[0].id]);
    setTool("select");
  }
  function addMindmapTopic(target: Item, mode: "child" | "sibling") {
    if (!writable || drag.current || lockPending.current) return;
    try {
      const { node, changes } = addTopic(
        sceneRef.current.elements,
        target,
        mode,
      );
      if (commit(changes, false, false)) {
        setSelected([node.id]);
        openText(node);
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function openCell(table: Item, row: number, column: number) {
    const cells = table.tableCells || [[""]];
    setSelected([table.id]);
    setCellEdit({
      id: table.id,
      row,
      column,
      value: cells[row]?.[column] ?? "",
    });
  }
  /** Saves the open cell; optionally moves on to another cell. */
  function commitCell(move?: { row: number; column: number }) {
    const edit = cellEdit;
    if (!edit) return;
    const table = sceneRef.current.elements.find(
      (i) => i.id === edit.id && !i.isDeleted && i.type === "table",
    );
    setCellEdit(undefined);
    if (!table || !editable(table)) return;
    const cells = table.tableCells || [[""]];
    if (
      cells[edit.row]?.[edit.column] !== undefined &&
      cells[edit.row][edit.column] !== edit.value
    ) {
      const next = cells.map((r) => [...r]);
      next[edit.row][edit.column] = edit.value.slice(0, 1000);
      commit([update(table, { tableCells: next })], false, false);
    }
    if (
      move &&
      move.row >= 0 &&
      move.row < cells.length &&
      move.column >= 0 &&
      move.column < cells[0].length
    )
      setCellEdit({
        id: table.id,
        row: move.row,
        column: move.column,
        value: cells[move.row][move.column],
      });
  }
  function insertTable() {
    if (!writable || drag.current || lockPending.current) return;
    const rect = svg.current!.getBoundingClientRect();
    const table = newTable(
      world(rect.left + rect.width / 2, rect.top + rect.height / 2),
    );
    if (commit([table])) {
      setSelected([table.id]);
      setTool("select");
      setTableEditing(table);
    }
  }
  function applyTable(change: TableChange) {
    const table = sceneRef.current.elements.find(
      (i) => i.id === tableEditing?.id && !i.isDeleted,
    );
    if (!table || table.type !== "table" || !editable(table)) {
      setError(uiText("Die Tabelle wurde entfernt oder gesperrt."));
      setTableEditing(undefined);
      return;
    }
    const size = resizedTable(table, change.cells);
    if (
      commit(
        [
          update(table, {
            tableCells: change.cells,
            tableHeader: change.header,
            ...reshapeExtras(table, change.cells, {
              widths: change.widths,
              colors: change.colors,
            }),
            ...size,
          }),
        ],
        false,
        false,
      )
    )
      setTableEditing(undefined);
  }
  function insertTimeline() {
    if (!writable || drag.current || lockPending.current) return;
    const rect = svg.current!.getBoundingClientRect();
    const timeline = newTimeline(
      world(rect.left + rect.width / 2, rect.top + rect.height / 2),
      sceneRef.current.elements,
    );
    if (commit([timeline])) {
      setSelected([timeline.id]);
      setTool("select");
    }
  }
  function applyTimeline(timeline: Timeline | null) {
    const frame = sceneRef.current.elements.find(
      (i) => i.id === timelineEditing?.id && !i.isDeleted,
    );
    if (!frame || frame.type !== "frame" || !editable(frame)) {
      setError(uiText("Der Rahmen wurde entfernt oder gesperrt."));
      setTimelineEditing(undefined);
      return;
    }
    try {
      const changes = timeline
        ? editTimeline(frame, timeline, sceneRef.current.elements)
        : [update(frame, { timeline: undefined })];
      if (commit(changes, false, false)) setTimelineEditing(undefined);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function insertKanban() {
    if (!writable || drag.current || lockPending.current) return;
    const rect = svg.current!.getBoundingClientRect();
    const kanban = newKanban(
      world(rect.left + rect.width / 2, rect.top + rect.height / 2),
      sceneRef.current.elements,
    );
    if (commit([kanban])) {
      setSelected([kanban.id]);
      setTool("select");
    }
  }
  function applyKanban(columns: KanbanColumn[] | null) {
    const frame = sceneRef.current.elements.find(
      (i) => i.id === kanbanEditing?.id && !i.isDeleted,
    );
    if (!frame || frame.type !== "frame" || !editable(frame)) {
      setError(uiText("Der Rahmen wurde entfernt oder gesperrt."));
      setKanbanEditing(undefined);
      return;
    }
    try {
      const changes = columns
        ? editKanbanColumns(frame, columns, sceneRef.current.elements)
        : [update(frame, { kanbanColumns: undefined })];
      if (commit(changes, false, false)) setKanbanEditing(undefined);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function placeNotes(
    text: string,
    mode: NoteMode,
    columns: number,
    color: string,
    options?: TableOptions,
  ) {
    if (
      !writable ||
      drag.current ||
      lockPending.current ||
      pasting.current ||
      uploadingImage
    )
      throw new Error(uiText("Bitte zuerst die laufende Bearbeitung abschließen."));
    const rect = svg.current!.getBoundingClientRect();
    const items = noteItems(
      text,
      mode,
      columns,
      color,
      world(rect.left + rect.width / 2, rect.top + rect.height / 2),
      sceneRef.current,
      options,
    );
    if (!commit(items))
      throw new Error(uiText("Die Notizen konnten noch nicht eingefügt werden."));
    setNoteImport(undefined);
    setSelected(items.map((i) => i.id));
    setTool("select");
    setPanel("");
    setError("");
    fit({ ...items[0], ...bounds(items) });
    setClipboardMessage(
      uiText("{0} {1} eingefügt.", items.length, items.length === 1 ? uiText("Notiz") : uiText("Notizen")),
    );
  }
  function assertQuickFormatting() {
    if (
      !writable ||
      editText ||
      mediaUploadKind ||
      imageImport ||
      pdfJob ||
      noteImport ||
      formatting ||
      lineFormatting ||
      contourFormatting ||
      imageCropping ||
      styleTransfer ||
      gridLayout ||
      linkEditing ||
      textReplacing ||
      commandsOpen ||
      agendaEditing ||
      geometryEdit ||
      endpointEditing ||
      scaling ||
      pasting.current ||
      uploadingImage ||
      lockPending.current ||
      drag.current
    )
      throw new Error(uiText("Bitte zuerst die laufende Bearbeitung abschließen."));
  }
  function quickObjectColor(color: string) {
    assertQuickFormatting();
    const changes = colorSurfaces(
      sceneRef.current.elements,
      selectedItems,
      color,
    );
    if (changes.length && !commit(changes, false, false))
      throw new Error(uiText("Die Objektfarbe konnte nicht übernommen werden."));
  }
  function quickContourFormat(patch: ContourPatch) {
    assertQuickFormatting();
    const changes = formatContours(
      sceneRef.current.elements,
      selectedItems.filter(canStyleStroke),
      patch,
    );
    if (changes.length && !commit(changes, false, false))
      throw new Error(uiText("Die Kontur konnte nicht übernommen werden."));
  }
  function quickConnectionStyle(patch: ConnectionPatch) {
    assertQuickFormatting();
    const changes = formatConnections(
      sceneRef.current.elements,
      selectedItems.filter(isConnector),
      patch,
    );
    if (changes.length && !commit(changes, false, false))
      throw new Error(uiText("Die Liniengestaltung konnte nicht übernommen werden."));
  }
  function quickConnectionAction(action: ConnectionAction) {
    assertQuickFormatting();
    const changes = connectionSelectionChanges(
      sceneRef.current.elements,
      selectedItems.filter(isConnector),
      action,
    );
    if (changes.length && !commit(changes, true, false))
      throw new Error(uiText("Die Verbindungen konnten nicht geändert werden."));
  }
  function quickTextFormat(patch: TextPatch) {
    assertQuickFormatting();
    const changes = formatTextItems(
      sceneRef.current.elements,
      selectedItems.filter(canStyleText),
      patch,
    );
    if (changes.length && !commit(changes, false, false))
      throw new Error(uiText("Die Textgestaltung konnte nicht übernommen werden."));
  }
  function applyTextFormat(patch: TextPatch) {
    if (
      !writable ||
      !formatting ||
      geometryEdit ||
      endpointEditing ||
      scaling ||
      lockPending.current ||
      drag.current
    )
      throw new Error(uiText("Bitte zuerst die laufende Bearbeitung abschließen."));
    const items = formatTextItems(sceneRef.current.elements, formatting, patch);
    if (items.length && !commit(items))
      throw new Error(
        uiText("Die Textgestaltung konnte noch nicht übernommen werden."),
      );
    setFormatting(undefined);
    setClipboardMessage(
      items.length
        ? uiText("Textgestaltung übernommen.")
        : uiText("Die Auswahl hat bereits diese Textgestaltung."),
    );
  }
  const typeTrigger = useRef<HTMLElement | null>(null);
  function closeItemType() {
    setFormatting(undefined);
    requestAnimationFrame(() => {
      if (typeTrigger.current?.isConnected) typeTrigger.current.focus();
      else
        document
          .querySelector<HTMLButtonElement>(
            uiText("button[aria-label=\"Ebenen und Objekte\"]"),
          )
          ?.focus();
    });
  }
  function openItemType() {
    if (
      !writable ||
      editorModalBusy ||
      commandsOpen ||
      uploadingImage ||
      pasting.current ||
      lockPending.current
    )
      return;
    const items = sceneRef.current.elements.filter(
      (item) => selected.includes(item.id) && !item.isDeleted,
    );
    if (
      !items.length ||
      items.length > 200 ||
      !items.every(canChangeType) ||
      !items.every(editable)
    )
      return;
    typeTrigger.current = document.activeElement as HTMLElement;
    setFormattingMode("type");
    setFormatting(structuredClone(items));
  }
  function applyItemType(type: ChangeableType) {
    if (
      !writable ||
      !formatting ||
      formattingMode !== "type" ||
      lockPending.current ||
      drag.current
    )
      throw new Error(uiText("Bitte zuerst die laufende Bearbeitung abschließen."));
    const items = changeItemTypes(sceneRef.current.elements, formatting, type);
    if (items.length && !commit(items, false, false))
      throw new Error(uiText("Die Objekttypen konnten noch nicht übernommen werden."));
    closeItemType();
    setClipboardMessage(
      items.length
        ? uiText("{0} Objekttypen geändert.", items.length)
        : uiText("Die Auswahl hat bereits diesen Objekttyp."),
    );
  }
  function applyConnectionFormat(patch: ConnectionPatch) {
    if (!writable || !lineFormatting || lockPending.current || drag.current)
      throw new Error(uiText("Bitte zuerst die laufende Bearbeitung abschließen."));
    const items = formatConnections(
      sceneRef.current.elements,
      lineFormatting,
      patch,
    );
    if (items.length && !commit(items, false, false))
      throw new Error(
        uiText("Die Liniengestaltung konnte noch nicht übernommen werden."),
      );
    setLineFormatting(undefined);
    setClipboardMessage(
      items.length
        ? uiText("Liniengestaltung übernommen.")
        : uiText("Die Auswahl hat bereits diese Liniengestaltung."),
    );
  }
  function applyContourFormat(patch: ContourPatch) {
    if (
      !writable ||
      !contourFormatting ||
      imageCropping ||
      lockPending.current ||
      drag.current
    )
      throw new Error(uiText("Bitte zuerst die laufende Bearbeitung abschließen."));
    const originals = contourFormatting.items;
    const changes = formatContours(
      contourFormatting.penDefaults ? originals : sceneRef.current.elements,
      originals,
      patch,
    );
    if (contourFormatting.penDefaults) {
      const style = contourStyle(changes[0] ?? originals[0]);
      setPenSettings({
        stroke: style.stroke,
        strokeWidth: style.strokeWidth,
        strokeStyle: style.strokeStyle,
      });
      setClipboardMessage(uiText("Stifteinstellungen für neue Striche übernommen."));
    } else {
      if (changes.length && !commit(changes, false, false))
        throw new Error(uiText("Die Gestaltung konnte noch nicht übernommen werden."));
      setClipboardMessage(
        changes.length
          ? uiText("Kontur und Füllung übernommen.")
          : uiText("Die Auswahl hat bereits diese Gestaltung."),
      );
    }
    setContourFormatting(undefined);
  }
  function openImageCrop() {
    if (
      !writable ||
      editText ||
      mediaUploadKind ||
      imageImport ||
      pdfJob ||
      noteImport ||
      formatting ||
      lineFormatting ||
      contourFormatting ||
      imageCropping ||
      styleTransfer ||
      gridLayout ||
      linkEditing ||
      textReplacing ||
      commandsOpen ||
      agendaEditing ||
      geometryEdit ||
      endpointEditing ||
      scaling ||
      pasting.current ||
      uploadingImage ||
      lockPending.current ||
      drag.current
    )
      return;

    if (
      selectedItems.length === 1 &&
      active?.type === "image" &&
      editable(active)
    )
      setImageCropping(structuredClone(active));
  }
  function applyImageCrop(crop: ImageCrop) {
    if (!writable || !imageCropping || lockPending.current || drag.current)
      throw new Error(uiText("Bitte zuerst die laufende Bearbeitung abschließen."));
    const items = cropImage(sceneRef.current.elements, imageCropping, crop);
    if (items.length && !commit(items, false, false))
      throw new Error(uiText("Der Zuschnitt konnte noch nicht übernommen werden."));
    setImageCropping(undefined);
    setClipboardMessage(
      items.length
        ? uiText("Bildausschnitt übernommen.")
        : uiText("Der Ausschnitt ist unverändert."),
    );
  }
  function openContourFormat(penDefaults = false) {
    if (
      !writable ||
      editText ||
      mediaUploadKind ||
      imageImport ||
      pdfJob ||
      noteImport ||
      formatting ||
      lineFormatting ||
      contourFormatting ||
      imageCropping ||
      styleTransfer ||
      gridLayout ||
      linkEditing ||
      textReplacing ||
      commandsOpen ||
      agendaEditing ||
      geometryEdit ||
      endpointEditing ||
      scaling ||
      pasting.current ||
      uploadingImage ||
      lockPending.current ||
      drag.current
    )
      return;
    const items = penDefaults
      ? [
          {
            ...makeStroke(
              "pen",
              [
                { x: 0, y: 0 },
                { x: 200, y: 100 },
              ],
              [],
              penSettings.stroke,
            ),
            ...penSettings,
          },
        ]
      : selectedItems.filter(canStyleStroke).map((item) => ({ ...item }));
    if (items.length && items.every(editable))
      setContourFormatting({ items, penDefaults });
  }
  function copySelectionStyle() {
    if (!active || drag.current || lockPending.current) return;
    try {
      const sample = captureStyle(active);
      rememberStyle(sample);
      setCopiedStyle(sample);
      setClipboardMessage(
        uiText("Gestaltung kopiert. Ziele auswählen und Gestaltung übertragen."),
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function openStyleTransfer() {
    if (
      !writable ||
      !copiedStyle ||
      !selectedItems.length ||
      editText ||
      mediaUploadKind ||
      imageImport ||
      pdfJob ||
      noteImport ||
      formatting ||
      lineFormatting ||
      contourFormatting ||
      imageCropping ||
      styleTransfer ||
      gridLayout ||
      linkEditing ||
      textReplacing ||
      commandsOpen ||
      agendaEditing ||
      geometryEdit ||
      endpointEditing ||
      scaling ||
      pasting.current ||
      uploadingImage ||
      lockPending.current ||
      drag.current
    )
      return;
    setStyleTransfer({
      items: selectedItems.map((item) => ({ ...item })),
      sample: structuredClone(copiedStyle),
    });
  }
  function applyStyleTransfer(sections: StyleSection[]) {
    if (!writable || !styleTransfer || lockPending.current || drag.current)
      throw new Error(uiText("Bitte zuerst die laufende Bearbeitung abschließen."));
    const changes = transferStyle(
      sceneRef.current.elements,
      styleTransfer.items,
      styleTransfer.sample,
      sections,
    );
    if (changes.length && !commit(changes, false, false))
      throw new Error(uiText("Die Gestaltung konnte noch nicht übertragen werden."));
    setStyleTransfer(undefined);
    setClipboardMessage(
      changes.length
        ? uiText("Gestaltung auf {0} übertragen.", changes.length === 1 ? uiText("ein Element") : uiText("{0} Elemente", changes.length))
        : uiText("Die passenden Elemente haben bereits diese Gestaltung."),
    );
  }
  function openGridLayout() {
    if (
      !writable ||
      editText ||
      mediaUploadKind ||
      imageImport ||
      pdfJob ||
      noteImport ||
      formatting ||
      lineFormatting ||
      contourFormatting ||
      imageCropping ||
      styleTransfer ||
      gridLayout ||
      linkEditing ||
      textReplacing ||
      commandsOpen ||
      agendaEditing ||
      geometryEdit ||
      endpointEditing ||
      scaling ||
      pasting.current ||
      uploadingImage ||
      lockPending.current ||
      drag.current
    )
      return;
    try {
      setGridLayout(gridDraft(sceneRef.current.elements, selected));
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function applyGridLayout(options: GridOptions) {
    if (!writable || !gridLayout || lockPending.current || drag.current)
      throw new Error(uiText("Bitte zuerst die laufende Bearbeitung abschließen."));
    const changes = arrangeGrid(sceneRef.current.elements, gridLayout, options);
    if (changes.length && !commit(changes, false, false))
      throw new Error(uiText("Die Auswahl konnte noch nicht aufgeräumt werden."));
    setGridLayout(undefined);
    setClipboardMessage(
      changes.length
        ? uiText("Auswahl im Raster angeordnet.")
        : uiText("Die Auswahl hat bereits diese Anordnung."),
    );
  }
  function openItemLink(item: Item) {
    if (
      editText ||
      mediaUploadKind ||
      imageImport ||
      pdfJob ||
      noteImport ||
      formatting ||
      lineFormatting ||
      contourFormatting ||
      imageCropping ||
      styleTransfer ||
      gridLayout ||
      linkEditing ||
      textReplacing ||
      commandsOpen ||
      agendaEditing ||
      geometryEdit ||
      endpointEditing ||
      scaling ||
      pasting.current ||
      uploadingImage ||
      lockPending.current ||
      drag.current
    )
      return;
    setLinkEditing({ ...item });
  }
  function applyItemLink(value: string) {
    if (!writable || !linkEditing || lockPending.current || drag.current)
      throw new Error(uiText("Bitte zuerst die laufende Bearbeitung abschließen."));
    const changes = itemLinkChanges(
      sceneRef.current.elements,
      linkEditing,
      value,
    );
    if (changes.length && !commit(changes, false, false))
      throw new Error(uiText("Der Link konnte noch nicht gespeichert werden."));
    setLinkEditing(undefined);
    setClipboardMessage(
      changes[0]?.link
        ? uiText("Link am Element gespeichert.")
        : changes.length
          ? uiText("Link am Element entfernt.")
          : uiText("Der Link ist unverändert."),
    );
  }
  function openTextReplace(scope: ReplaceDraft["scope"]) {
    if (
      !writable ||
      editText ||
      mediaUploadKind ||
      imageImport ||
      pdfJob ||
      noteImport ||
      formatting ||
      lineFormatting ||
      contourFormatting ||
      imageCropping ||
      styleTransfer ||
      gridLayout ||
      linkEditing ||
      textReplacing ||
      commandsOpen ||
      agendaEditing ||
      geometryEdit ||
      endpointEditing ||
      scaling ||
      presentation ||
      following ||
      pasting.current ||
      uploadingImage ||
      lockPending.current ||
      drag.current
    )
      return;
    setTextReplacing({
      all: replaceSources(sceneRef.current.elements),
      selected: replaceSources(sceneRef.current.elements, selected),
      scope,
    });
  }
  function applyTextReplace(sources: ReplaceSource[], options: ReplaceOptions) {
    if (!writable || !textReplacing || lockPending.current || drag.current)
      throw new Error(uiText("Bitte zuerst die laufende Bearbeitung abschließen."));
    const changes = replaceTexts(sceneRef.current.elements, sources, options);
    if (changes.length && !commit(changes, false, false))
      throw new Error(uiText("Die Texte konnten noch nicht übernommen werden."));
    setTextReplacing(undefined);
    setPanel("");
    setClipboardMessage(
      changes.length === 1
        ? uiText("Text in einem Element ersetzt.")
        : uiText("Texte in {0} Elementen ersetzt.", changes.length),
    );
  }
  function openCommands() {
    if (
      agendaEditing ||
      editText ||
      mediaUploadKind ||
      imageImport ||
      pdfJob ||
      noteImport ||
      formatting ||
      lineFormatting ||
      contourFormatting ||
      imageCropping ||
      styleTransfer ||
      gridLayout ||
      linkEditing ||
      textReplacing ||
      geometryEdit ||
      endpointEditing ||
      scaling ||
      presentation ||
      following ||
      pasting.current ||
      uploadingImage ||
      lockPending.current ||
      drag.current
    )
      return;
    setCommandsOpen(true);
  }
  function openAgenda(frame: Item) {
    if (
      !writable ||
      !editable(frame) ||
      frame.type !== "frame" ||
      editText ||
      mediaUploadKind ||
      imageImport ||
      pdfJob ||
      noteImport ||
      formatting ||
      lineFormatting ||
      contourFormatting ||
      imageCropping ||
      styleTransfer ||
      gridLayout ||
      linkEditing ||
      textReplacing ||
      commandsOpen ||
      agendaEditing ||
      geometryEdit ||
      endpointEditing ||
      scaling ||
      presentation ||
      following ||
      pasting.current ||
      uploadingImage ||
      lockPending.current ||
      drag.current
    )
      return;
    setAgendaEditing({ ...frame });
  }
  function saveAgenda(input: AgendaInput) {
    if (!writable || !agendaEditing || lockPending.current || drag.current)
      throw new Error(uiText("Bitte zuerst die laufende Bearbeitung abschließen."));
    const changes = agendaChanges(
      sceneRef.current.elements,
      agendaEditing,
      input,
    );
    if (changes.length && !commit(changes, false, false))
      throw new Error(uiText("Die Planung konnte noch nicht gespeichert werden."));
    setAgendaEditing(undefined);
    setClipboardMessage(
      changes.length
        ? uiText("Workshopplanung gespeichert.")
        : uiText("Die Planung ist unverändert."),
    );
  }
  function prepareAgendaTimer(frameId: string) {
    if (
      !workshopWritable ||
      agendaEditing ||
      drag.current ||
      lockPending.current
    )
      return;
    try {
      setTimerPreset(agendaTimerPreset(sceneRef.current.elements, frameId));
      setPanel("timer");
    } catch (error) {
      setError((error as Error).message);
    }
  }
  function currentCommands() {
    return boardCommands({
      writable,
      items: sceneRef.current.elements,
      selected,
      undo: !!history.current.undoStack.length,
      redo: !!history.current.redoStack.length,
    });
  }
  useEffect(() => {
    if (!pendingCommand) return;
    setPendingCommand(undefined);
    const command = currentCommands().find((c) => c.id === pendingCommand);
    if (
      !command ||
      command.disabledReason ||
      drag.current ||
      lockPending.current ||
      pasting.current ||
      uploadingImage ||
      presentation ||
      following
    ) {
      setError(
        command?.disabledReason ||
          uiText("Bitte zuerst die laufende Bearbeitung abschließen."),
      );
      return;
    }
    setPanel("");
    setError("");
    const panels: Record<string, string> = {
      layers: "objects",
      frames: "frames",
      files: "files",
      export: "export",
      people: "people",
      comments: "comments",
      timer: "timer",
      voting: "voting",
    };
    if (panels[pendingCommand]) {
      setPanel(panels[pendingCommand]);
      return;
    }
    if (pendingCommand.startsWith("tool:")) {
      const nextTool = pendingCommand.slice(5);
      setTool(nextTool);
      if (nextTool === "pen" || nextTool === "eraser") setSelected([]);
      return;
    }
    try {
      if (pendingCommand.startsWith("layout:")) {
        arrangeSelection(pendingCommand.slice(7) as LayoutAction);
        return;
      }
      if (pendingCommand.startsWith("stack:")) {
        quickStack(pendingCommand.slice(6) as StackAction);
        return;
      }
      switch (pendingCommand) {
        case "search":
          openNavigator();
          break;
        case "fit":
          fit();
          break;
        case "focus":
          if (active) fit(active);
          break;
        case "present":
          startPresentation();
          break;
        case "undo":
          undo();
          break;
        case "redo":
          undo(true);
          break;
        case "duplicate":
          copySelection();
          break;
        case "insert-slide":
          if (active?.type === "frame") insertSlide(active.id);
          break;
        case "sort-frames":
          sortFrames();
          break;
        case "group":
          commit(group(expandGroups(sceneRef.current.elements, selected)));
          break;
        case "ungroup":
          commit(ungroup(expandGroups(sceneRef.current.elements, selected)));
          break;
        case "grid":
          openGridLayout();
          break;
        case "item-type":
          openItemType();
          break;
        case "replace":
          openTextReplace(selected.length ? "selected" : "all");
          break;
        case "fit-text":
          fitSelectedText();
          break;
        case "text":
          if (active) openText(active);
          break;
        case "link":
          if (active) openItemLink(active);
          break;
        case "element-link":
          if (active) openElementLink(active);
          break;
        case "lock-all":
          transformSelected({ lock: "all" });
          break;
        case "lock-position":
          transformSelected({ lock: "position" });
          break;
        case "unlock":
          transformSelected({ lock: "none" });
          break;
        case "notes":
          setNoteImport({ text: "" });
          break;
      }
    } catch (error) {
      setError((error as Error).message);
    }
  }, [pendingCommand]);
  function applyScale(
    percent: number,
    anchor: ScaleAnchor,
    scaleText: boolean,
  ) {
    if (!writable || !scaling || lockPending.current || drag.current)
      throw new Error(uiText("Bitte zuerst die laufende Bearbeitung abschließen."));
    const items = scaleSelection(
      sceneRef.current.elements,
      scaling,
      percent,
      anchor,
      scaleText,
    );
    if (items.length && !commit(items, true, false))
      throw new Error(uiText("Die Skalierung konnte noch nicht übernommen werden."));
    setScaling(undefined);
    if (items.length)
      fit({
        ...items[0],
        ...bounds(items.map((i) => renderBox(i, sceneRef.current.elements))),
      });
    setClipboardMessage(uiText("Auswahl gemeinsam skaliert."));
  }
  function applyConnection(values: ConnectionValues) {
    if (!writable || !endpointEditing || lockPending.current || drag.current)
      throw new Error(uiText("Bitte zuerst die laufende Bearbeitung abschließen."));
    const items = connectionChanges(
      sceneRef.current.elements,
      endpointEditing,
      values,
    );
    if (items.length && !commit(items, true, false))
      throw new Error(uiText("Die Endpunkte konnten noch nicht übernommen werden."));
    setEndpointEditing(undefined);
    if (items.length) fit(items[0]);
    setClipboardMessage(uiText("Verbindung übernommen."));
  }
  function applyGeometry(patch: Partial<Box>) {
    if (
      !writable ||
      !geometryEdit ||
      endpointEditing ||
      scaling ||
      lockPending.current ||
      drag.current
    )
      throw new Error(uiText("Bitte zuerst die laufende Bearbeitung abschließen."));
    const items = geometryChanges(
      sceneRef.current.elements,
      geometryEdit,
      patch,
    );
    if (items.length && !commit(items, false, false))
      throw new Error(uiText("Die Änderung konnte noch nicht übernommen werden."));
    setGeometryEdit(undefined);
    if (items.length) fit(items.find((i) => i.id === geometryEdit.id));
    setClipboardMessage(uiText("Position und Größe übernommen."));
  }
  function resizeKey(event: React.KeyboardEvent, item: Item, corner: Corner) {
    event.stopPropagation();
    if (
      !event.key.startsWith("Arrow") ||
      !writable ||
      lockPending.current ||
      drag.current ||
      !editable(item)
    )
      return;
    event.preventDefault();
    const step = event.shiftKey ? 10 : 1;
    const delta = {
      x:
        event.key === "ArrowRight"
          ? step
          : event.key === "ArrowLeft"
            ? -step
            : 0,
      y: event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0,
    };
    commit(
      [update(item, resizeBox(item, corner, delta, event.altKey))],
      false,
      false,
    );
  }
  useEffect(() => {
    if (!clipboardMessage) return;
    const timeout = setTimeout(() => setClipboardMessage(""), 4500);
    return () => clearTimeout(timeout);
  }, [clipboardMessage]);
  function undo(redo = false) {
    if (!writable || drag.current || lockPending.current) return;
    const result = history.current.step(sceneRef.current.elements, redo);
    if (result.items.length) {
      const changesLock = result.items.some(
        (i) =>
          (sceneRef.current.elements.find((x) => x.id === i.id)?.lock ??
            "none") !== (i.lock ?? "none"),
      );
      change(result.items);
      if (changesLock) {
        lockPending.current = true;
        clearTimeout(timer.current);
        void flush();
      }
    }
    if (result.conflicts)
      setError(
        uiText("Zwischenzeitlich geänderte Felder wurden beim Rückgängigmachen ausgelassen."),
      );
    setHistoryTick((t) => t + 1);
  }
  function copySelection() {
    const included = withFrameContents(
      sceneRef.current.elements,
      selectedItems,
    );
    if (included.some((i) => !editable(i))) {
      setError(uiText("Gesperrte Elemente können nicht dupliziert werden."));
      return;
    }
    const groupMap = new Map<string, string>();
    const copies = duplicate(included, sceneRef.current.elements).map((i) => ({
      ...i,
      groupPath: (i.groupPath ?? []).map((id) => {
        if (!groupMap.has(id)) groupMap.set(id, crypto.randomUUID());
        return groupMap.get(id)!;
      }),
    }));
    commit(copies);
    setSelected(copies.map((i) => i.id));
  }
  function finishDrag() {
    const d = drag.current;
    if (d && dirty.current && localCopy.current) persistCopy(localCopy.current);
    if (d?.items) {
      let after: Item[] =
        d.kind === "resize"
          ? d.lastResize
            ? [d.lastResize]
            : []
          : sceneRef.current.elements.filter((i) =>
              d.items.some((before: Item) => before.id === i.id),
            );
      const before = after.map((item) => {
        const original = d.items.find((i: Item) => i.id === item.id)!;
        return d.kind === "resize"
          ? {
              ...item,
              x: original.x,
              y: original.y,
              width: original.width,
              height: original.height,
            }
          : { ...item, x: original.x, y: original.y };
      });
      // Dropped into (or out of) a kanban: snap cards into their columns as
      // part of the same undo step.
      if (writable && after.length) {
        const start = new Map(sceneRef.current.elements.map((i) => [i.id, i]));
        for (const item of before) start.set(item.id, item);
        const dropped = new Map(after.map((i) => [i.id, i]));
        const current = new Map(
          sceneRef.current.elements.map((i) => [i.id, i]),
        );
        const startScene = [...start.values()];
        const snapped = arrangeMindmaps(
          startScene,
          arrangeKanbans(startScene, after),
        )
          .filter((i) => dropped.get(i.id) !== i)
          .flatMap((i) => {
            const item = current.get(i.id);
            if (!item || item.isDeleted) return [];
            // Geometry plus structure (mindmap side, line attachment).
            const { version: _v, versionNonce: _n, ...arranged } = i;
            return [update(item, arranged)];
          });
        if (snapped.length) {
          for (const item of snapped)
            if (!dropped.has(item.id)) before.push(current.get(item.id)!);
          const byId = new Map(snapped.map((i) => [i.id, i]));
          after = [
            ...after.map((i) => byId.get(i.id) ?? i),
            ...snapped.filter((i) => !dropped.has(i.id)),
          ];
          change(snapped);
        }
      }
      history.current.record(before, after);
      setHistoryTick((t) => t + 1);
    }
    drag.current = null;
    setErasing([]);
    setEraserPoint(undefined);
    setDraft(undefined);
    setMarquee(undefined);
    setGuides([]);
  }
  function openText(item: Item) {
    if (item.type === "table") {
      setTableEditing(item);
      return;
    }
    setTextEditError("");
    setFitTextOnSave(false);
    setEditText({
      ...item,
      originalText: item.text,
      originalRichText: item.richText,
    });
  }
  function saveText() {
    if (!editText) return;
    try {
      const original = {
        ...editText,
        text: editText.originalText,
        richText: editText.originalRichText,
      };
      const changes =
        fitTextOnSave && canStyleText(editText)
          ? withTextHeightMeasure((measure) =>
              fitTextItems(
                sceneRef.current.elements,
                [original],
                measure,
                editText.text,
                editText.richText,
              ),
            )
          : itemTextChanges(
              sceneRef.current.elements,
              original,
              editText.text,
              editText.richText,
            );
      if (changes.length && !commit(changes, false, false))
        throw new Error(uiText("Der Text konnte noch nicht übernommen werden."));
      setEditText(undefined);
    } catch (error) {
      setTextEditError((error as Error).message);
    }
  }
  function arrange(action: StackAction) {
    if (!writable || drag.current) return;
    setError("");
    setClipboardMessage("");
    try {
      const changes = arrangeStack(sceneRef.current.elements, selected, action);
      if (!changes.length) {
        setClipboardMessage(uiText("Die Auswahl liegt bereits an dieser Stelle."));
        return;
      }
      commit(changes, false, false);
    } catch (error) {
      setError((error as Error).message);
    }
  }
  function fitSelectedText() {
    if (
      !writable ||
      editText ||
      mediaUploadKind ||
      imageImport ||
      pdfJob ||
      noteImport ||
      formatting ||
      lineFormatting ||
      contourFormatting ||
      imageCropping ||
      styleTransfer ||
      gridLayout ||
      linkEditing ||
      textReplacing ||
      commandsOpen ||
      agendaEditing ||
      geometryEdit ||
      endpointEditing ||
      scaling ||
      pasting.current ||
      uploadingImage ||
      lockPending.current ||
      drag.current
    )
      return;
    setError("");
    setClipboardMessage("");
    try {
      const current = sceneRef.current.elements;
      const originals = current.filter(
        (item) =>
          !item.isDeleted && selected.includes(item.id) && canStyleText(item),
      );
      const changes = withTextHeightMeasure((measure) =>
        fitTextItems(current, originals, measure),
      );
      if (changes.length && !commit(changes, false, false)) return;
      setClipboardMessage(
        changes.length
          ? `${changes.length} ${changes.length === 1 ? uiText("Texthöhe angepasst") : uiText("Texthöhen angepasst")}.`
          : uiText("Die Texthöhe passt bereits."),
      );
    } catch (error) {
      setError((error as Error).message);
    }
  }
  useEffect(() => {
    alive.current = true;
    let ws: WebSocket | undefined,
      retry: ReturnType<typeof setTimeout>,
      handshake: ReturnType<typeof setTimeout>;
    const connectionAbort = new AbortController();
    let disposed = false;
    async function connect() {
      try {
        const data = await requestWithDeadline(
          (signal) =>
            api<BoardData>("/boards/" + id, "GET", undefined, { signal }),
          connectionAbort.signal,
        );
        if (disposed) return;
        acceptBoard(data);
        if (recoveryOwner && data.currentAccountId !== recoveryOwner) {
          recoveryIdentityValid.current = false;
          saveBlocked.current = true;
          setLocalCopyFailed(true);
          setLocalCopyStatus(
            uiText("Die Anmeldung wurde geändert. Bitte die Seite mit dem ursprünglichen Konto neu öffnen. Lokale Änderungen werden nicht automatisch übernommen."),
          );
        }
        if (!recoveryChecked.current && recoveryOwner) {
          recoveryChecked.current = true;
          try {
            if (data.currentAccountId !== recoveryOwner)
              throw new Error(uiText("Anmeldung geändert."));
            const copy = readRecovery(sessionStorage, recoveryOwner, id);
            if (copy) {
              recoveryPending.current = true;
              setRecovery(copy);
            }
          } catch {
            setLocalCopyFailed(true);
            setLocalCopyStatus(
              data.currentAccountId !== recoveryOwner
                ? uiText("Die Anmeldung wurde geändert. Bitte mit dem ursprünglichen Konto neu anmelden; die lokale Kopie bleibt erhalten.")
                : uiText("Eine frühere lokale Kopie ist nicht lesbar oder älter als 24 Stunden. Der Serverstand wurde geladen; eine Wiederherstellung ist nicht verfügbar."),
            );
          }
        }
        const { ticket } = await requestWithDeadline(
          (signal) => api("/boards/" + id + "/ticket", "POST", {}, { signal }),
          connectionAbort.signal,
        );
        if (disposed) return;
        ws = new WebSocket(
          `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/live?ticket=${ticket}`,
        );
        const socket = ws;
        let privacyReconnect = false;
        handshake = setTimeout(() => {
          if (socket.readyState === WebSocket.CONNECTING) socket.close();
        }, 20000);
        ws.onopen = async () => {
          clearTimeout(handshake);
          if (disposed) return;
          presence.bind(ws!);
          void workshopTimer.refresh();
          void workshopFlow.refresh();
          void comments.refresh();
          void voting.refresh();
          setVersionTick((n) => n + 1);
          setInviteTick((n) => n + 1);
          setFilesTick((n) => n + 1);
          setConnection("online");
          setConnectionIssue("");
          try {
            const latest = await requestWithDeadline(
              (signal) =>
                api<BoardData>("/boards/" + id, "GET", undefined, { signal }),
              connectionAbort.signal,
            );
            if (!disposed) {
              acceptBoard(latest);
            }
            flush();
          } catch (e) {
            if (!disposed) {
              setConnectionIssue(saveFailure(e, 1).issue);
              socket.close();
            }
          }
        };
        ws.onmessage = (event) => {
          const message = JSON.parse(event.data);
          if (message.type === "privacy") {
            privacyReconnect = true;
            void refreshPrivacy().catch(() => socket.close());
          }
          if (message.type === "scene") {
            confirmScene(serverStamps.current, message.scene);
            apply(merge(sceneRef.current, message.scene));
          }
          presence.receive(message);
          if (message.type === "timer") workshopTimer.receive(message);
          if (message.type === "flow") workshopFlow.receive(message);
          if (message.type === "comments") comments.receive(message.comments);
          if (message.type === "voting") voting.invalidate();
          if (message.type === "versions") setVersionTick((n) => n + 1);
          if (message.type === "invites") setInviteTick((n) => n + 1);
          if (message.type === "files") setFilesTick((n) => n + 1);
          if (message.type === "board-meta")
            setBoard((current) =>
              current && message.metadata_version >= current.metadata_version
                ? {
                    ...current,
                    title: message.title,
                    metadata_version: message.metadata_version,
                  }
                : current,
            );
        };
        ws.onclose = () => {
          clearTimeout(handshake);
          if (!disposed) {
            presence.clear();
            setConnection(privacyReconnect ? "connecting" : "offline");
            retry = setTimeout(connect, privacyReconnect ? 0 : 2500);
          }
        };
      } catch (e) {
        if (!disposed) {
          setConnection("offline");
          setConnectionIssue(saveFailure(e, 1).issue);
          retry = setTimeout(connect, 5000);
        }
      }
    }
    connect();
    const unload = (event: BeforeUnloadEvent) => {
      if (localCopy.current && (dirty.current || saving.current)) {
        try {
          writeRecovery(sessionStorage, localCopy.current);
        } catch {
          /* Keep the normal unload warning. */
        }
      }
      if (recoveryReloadAllowed.current) {
        recoveryReloadAllowed.current = false;
        return;
      }
      if (boardExitBlockers(readExitState()).length) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", unload);
    return () => {
      disposed = true;
      alive.current = false;
      if (localCopy.current && (dirty.current || saving.current)) {
        try {
          writeRecovery(sessionStorage, localCopy.current);
        } catch {
          /* Unmount cannot report a storage error. */
        }
      }
      saveAbort.current?.abort();
      imageUpload.current?.abort();
      clipboardTransfer.current?.abort();
      connectionAbort.abort();
      clearTimeout(handshake);
      clearTimeout(retry);
      clearTimeout(timer.current);
      ws?.close();
      window.removeEventListener("beforeunload", unload);
    };
  }, [id]);
  useEffect(() => {
    const textTarget = (target: EventTarget | null) =>
      target instanceof Element &&
      !!target.closest('input, textarea, select, [contenteditable="true"]');
    const copying = (e: ClipboardEvent) => {
      if (presentation || following) return;
      if (
        mediaUploadKind ||
        imageImport ||
        pdfJob ||
        noteImport ||
        formatting ||
        lineFormatting ||
        contourFormatting ||
        imageCropping ||
        styleTransfer ||
        gridLayout ||
        linkEditing ||
        textReplacing ||
        commandsOpen ||
        agendaEditing ||
        geometryEdit ||
        endpointEditing ||
        scaling ||
        editText ||
        textTarget(e.target) ||
        !selected.length
      )
        return;
      copyToClipboard(e.type === "cut", e);
    };
    const pastingEvent = (e: ClipboardEvent) => {
      if (presentation || following) return;
      if (
        mediaUploadKind ||
        imageImport ||
        pdfJob ||
        noteImport ||
        formatting ||
        lineFormatting ||
        contourFormatting ||
        imageCropping ||
        styleTransfer ||
        gridLayout ||
        linkEditing ||
        textReplacing ||
        commandsOpen ||
        agendaEditing ||
        geometryEdit ||
        endpointEditing ||
        scaling ||
        editText ||
        textTarget(e.target) ||
        !writable ||
        e.defaultPrevented
      )
        return;
      if (
        drag.current ||
        pasting.current ||
        uploadingImage ||
        lockPending.current
      )
        return;
      let files: File[];
      try {
        files = clipboardImages(e.clipboardData);
      } catch (error) {
        e.preventDefault();
        setError((error as Error).message);
        return;
      }
      if (files.length) {
        e.preventDefault();
        if (!filesWritable)
          setError(
            uiText("Zum Einfügen neuer Bilder brauchst du Datei- und Bearbeitungsrechte."),
          );
        else openImageFiles(files);
        return;
      }
      const text = e.clipboardData?.getData("text/plain") || "";
      if (!text.trim()) return;
      e.preventDefault();
      if (isBoardClipboard(text)) void pasteFromClipboard(text);
      else if (/[\r\n\t]/.test(text) || text.length > 5000)
        setNoteImport({ text });
      else {
        try {
          placeNotes(text, "single", 1, colors[0]);
        } catch (error) {
          setError((error as Error).message);
        }
      }
    };
    const key = (e: KeyboardEvent) => {
      if ((e.target as Element)?.closest?.("[data-media-player]")) return;
      if (presentation || following) return;
      if (
        mediaUploadKind ||
        imageImport ||
        pdfJob ||
        noteImport ||
        formatting ||
        lineFormatting ||
        contourFormatting ||
        imageCropping ||
        styleTransfer ||
        gridLayout ||
        linkEditing ||
        textReplacing ||
        commandsOpen ||
        agendaEditing ||
        geometryEdit ||
        endpointEditing ||
        scaling ||
        editText
      )
        return;
      if (
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === "k" &&
        !textTarget(e.target)
      ) {
        e.preventDefault();
        openCommands();
        return;
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "f" &&
        !textTarget(e.target)
      ) {
        e.preventDefault();
        openNavigator();
        return;
      }
      if (
        ["INPUT", "TEXTAREA", "SELECT"].includes(
          (e.target as HTMLElement).tagName,
        )
      )
        return;
      if (drag.current?.kind === "create" || drag.current?.kind === "erase") {
        e.preventDefault();
        if (e.key === "Escape") {
          finishDrag();
          setTool("select");
        } else if (
          drag.current?.kind === "create" &&
          (e.key === "Shift" || e.key === "Alt")
        )
          refreshCreation(e);
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undo(e.shiftKey);
        return;
      }
      if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        undo(true);
        return;
      }
      if (mod && e.key.toLowerCase() === "a") {
        e.preventDefault();
        setSelected(
          sceneRef.current.elements
            .filter((i) => !i.isDeleted)
            .map((i) => i.id),
        );
        return;
      }
      if (mod && e.key.toLowerCase() === "d") {
        e.preventDefault();
        copySelection();
        return;
      }
      if (e.key === "Escape") {
        if (drag.current?.kind === "endpoint") finishDrag();
        setSearchActive(undefined);
        setSelected([]);
        setTool("select");
        setMulti(false);
      }
      if (
        writable &&
        selectedItems.length === 1 &&
        isMindmapNode(selectedItems[0]) &&
        !mod &&
        ((e.key === "Tab" && !e.shiftKey) || (e.key === "Enter" && e.shiftKey))
      ) {
        // Tab: subtopic, Shift+Enter: next topic on the same level.
        e.preventDefault();
        addMindmapTopic(
          selectedItems[0],
          e.key === "Tab" ? "child" : "sibling",
        );
        return;
      }
      if (
        (e.key === "Delete" || e.key === "Backspace") &&
        selectedItems.length &&
        writable
      ) {
        e.preventDefault();
        transformSelected({ isDeleted: true });
        setSelected([]);
      }
      if (e.key.startsWith("Arrow") && selectedItems.length && writable) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        commit(
          selectedItems.map((i) =>
            update(i, {
              x:
                i.x +
                (e.key === "ArrowRight"
                  ? step
                  : e.key === "ArrowLeft"
                    ? -step
                    : 0),
              y:
                i.y +
                (e.key === "ArrowDown"
                  ? step
                  : e.key === "ArrowUp"
                    ? -step
                    : 0),
            }),
          ),
        );
      }
      if (!mod) {
        if (e.key === "v") setTool("select");
        if (e.key === "h") setTool("hand");
        if (e.key === "n" && writable) setTool("note");
        if ((e.key === "p" || e.key === "e") && writable) {
          setTool(e.key === "p" ? "pen" : "eraser");
          setSelected([]);
        }
        if (e.key === "f" && writable) setTool("frame");
        if (e.key === "t" && writable) setTool("text");
      }
    };
    const releaseModifier = (e: KeyboardEvent) => {
      if (
        drag.current?.kind === "create" &&
        (e.key === "Shift" || e.key === "Alt")
      )
        refreshCreation(e);
    };
    const cancelDraft = () => {
      if (
        drag.current?.kind === "create" ||
        drag.current?.kind === "erase" ||
        drag.current?.kind === "endpoint"
      ) {
        finishDrag();
        pointers.current.clear();
        pinch.current = null;
      }
    };
    window.addEventListener("keyup", releaseModifier);
    window.addEventListener("blur", cancelDraft);
    window.addEventListener("keydown", key);
    window.addEventListener("copy", copying);
    window.addEventListener("cut", copying);
    window.addEventListener("paste", pastingEvent);
    return () => {
      window.removeEventListener("keyup", releaseModifier);
      window.removeEventListener("blur", cancelDraft);
      window.removeEventListener("keydown", key);
      window.removeEventListener("copy", copying);
      window.removeEventListener("cut", copying);
      window.removeEventListener("paste", pastingEvent);
    };
  }, [
    selectedItems,
    writable,
    filesWritable,
    historyTick,
    endpointEditing,
    snapping,
    proportionalDrawing,
    smoothPen,
    imageImport,
    pdfJob,
    noteImport,
    formatting,
    lineFormatting,
    contourFormatting,
    imageCropping,
    styleTransfer,
    gridLayout,
    linkEditing,
    textReplacing,
    commandsOpen,
    agendaEditing,
    geometryEdit,
    scaling,
    uploadingImage,
    view,
    editText,
    presentation,
    following,
    panel,
  ]);
  const world = (x: number, y: number) => {
    const rect = svg.current!.getBoundingClientRect();
    return {
      x: (x - rect.left - view.x) / view.z,
      y: (y - rect.top - view.y) / view.z,
    };
  };
  function drawOptions(e: { altKey: boolean; shiftKey: boolean }) {
    return {
      zoom: view.z,
      snapping,
      free: e.altKey,
      proportional: proportionalDrawing || e.shiftKey,
      smooth: smoothPen,
    };
  }
  function refreshCreation(e: { altKey: boolean; shiftKey: boolean }) {
    const d = drag.current;
    if (d?.kind !== "create") return;
    try {
      const result = creationPreview(
        d,
        d.last,
        sceneRef.current.elements,
        drawOptions(e),
      );
      setDraft(result.item);
      setGuides(result.guides);
    } catch {
      setDraft(undefined);
      setGuides([]);
    }
  }
  function down(e: React.PointerEvent<SVGSVGElement>) {
    presence.point(world(e.clientX, e.clientY));
    if (e.button !== 0 && e.button !== 1) return;
    if (lockPending.current) {
      setError(uiText("Die Sperre wird noch gespeichert. Bitte kurz warten."));
      return;
    }
    // Keep clicks/double-clicks on the object while pointer moves still bubble to the canvas.
    const captureTarget =
      tool === "eraser"
        ? svg.current!
        : ((e.target as Element).closest<SVGElement>("[data-item]") ??
          svg.current!);
    captureTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = {
        distance: Math.hypot(a.x - b.x, a.y - b.y),
        view: { ...view },
        center: world((a.x + b.x) / 2, (a.y + b.y) / 2),
      };
      finishDrag();
      return;
    }
    const pos = world(e.clientX, e.clientY),
      itemId = (e.target as Element)
        .closest("[data-item]")
        ?.getAttribute("data-item"),
      item = sceneRef.current.elements.find((i) => i.id === itemId);
    if (tool === "hand" || e.button === 1 || !writable) {
      if (!writable && tool === "select" && commentable && e.button !== 1)
        setSelected(item ? [item.id] : []);
      drag.current = { kind: "pan", x: e.clientX, y: e.clientY, view };
      return;
    }
    if (tool === "eraser") {
      setSelected([]);
      setError("");
      drag.current = {
        kind: "erase",
        last: pos,
        hits: new Map<string, Item>(),
      };
      markErase(pos);
      return;
    }
    if (tool !== "select") {
      drag.current = {
        kind: "create",
        ...beginCreation(tool, pos, tool === "pen" ? penSettings : undefined),
        last: pos,
      };
      setSelected([]);
      refreshCreation(e);
      return;
    }
    if (item?.lock === "all") {
      setSelected([]);
      return;
    }
    const endpoint = (e.target as Element)
      .closest("[data-endpoint]")
      ?.getAttribute("data-endpoint");
    if (item && isConnector(item) && editable(item) && endpoint != null) {
      drag.current = {
        kind: "endpoint",
        item,
        end: Number(endpoint),
        start: pos,
      };
      return;
    }
    if (item) {
      const resizeHandle = (e.target as Element)
        .closest("[data-resize]")
        ?.getAttribute("data-resize") as Corner | null;
      if ((e.shiftKey || multi) && !resizeHandle) {
        setSelected((current) =>
          selectCanvasItem(
            sceneRef.current.elements,
            current,
            item.id,
            "toggle",
          ),
        );
        return;
      }
      const ids = resizeHandle
        ? [item.id]
        : selectCanvasItem(
            sceneRef.current.elements,
            selected,
            item.id,
            "preserve",
          );
      setSelected(ids);
      const resizing = !!resizeHandle,
        chosen = sceneRef.current.elements.filter(
          (i) => ids.includes(i.id) && !i.isDeleted,
        ),
        moving = resizing
          ? chosen
          : withMindmapSubtrees(
              sceneRef.current.elements,
              withFrameContents(sceneRef.current.elements, chosen),
            );
      if (moving.some((i) => !movable(i))) {
        setError(
          uiText("Die Auswahl oder ihr Rahmen enthält vollständig gesperrte Elemente."),
        );
        return;
      }
      // Bound connectors follow their targets; selection alone must not start an empty drag.
      if (
        !resizing &&
        moving.every((i) => isConnector(i) && (i.startBinding || i.endBinding))
      )
        return;
      drag.current = {
        kind: resizing ? "resize" : "move",
        corner: resizeHandle,
        items: moving,
        snapBox: bounds(
          moving.filter(
            (i) => !(isConnector(i) && (i.startBinding || i.endBinding)),
          ),
        ),
        movingIds: new Set(
          (resizing
            ? withFrameContents(sceneRef.current.elements, chosen)
            : moving
          ).map((i) => i.id),
        ),
        item,
        start: pos,
      };
    } else if (e.pointerType === "touch" && !multi) {
      setSelected([]);
      drag.current = { kind: "pan", x: e.clientX, y: e.clientY, view };
    } else {
      drag.current = {
        kind: "marquee",
        start: pos,
        initial: e.shiftKey || multi ? selected : [],
      };
      if (!e.shiftKey && !multi) setSelected([]);
      setMarquee({ ...pos, width: 0, height: 0 });
    }
  }
  function move(e: React.PointerEvent<SVGSVGElement>) {
    presence.point(world(e.clientX, e.clientY));
    if (tool === "eraser") setEraserPoint(world(e.clientX, e.clientY));
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()],
        p = pinch.current,
        z = Math.min(
          3,
          Math.max(
            0.15,
            (p.view.z * Math.hypot(a.x - b.x, a.y - b.y)) / p.distance,
          ),
        ),
        rect = svg.current!.getBoundingClientRect();
      setView({
        z,
        x: (a.x + b.x) / 2 - rect.left - p.center.x * z,
        y: (a.y + b.y) / 2 - rect.top - p.center.y * z,
      });
      return;
    }
    const d = drag.current;
    if (!d) return;
    if (d.kind === "pan") {
      setView({
        ...d.view,
        x: d.view.x + e.clientX - d.x,
        y: d.view.y + e.clientY - d.y,
      });
      return;
    }
    const p = world(e.clientX, e.clientY);
    if (d.kind === "erase") {
      markErase(p);
      return;
    }
    if (d.kind === "endpoint") {
      const current = sceneRef.current.elements.find((i) => i.id === d.item.id);
      if (current && !current.isDeleted && editable(current))
        setDraft({
          ...current,
          ...rewireEndpoint(
            current,
            sceneRef.current.elements,
            d.end,
            p,
            !e.altKey,
          ),
        });
      return;
    }
    if (d.kind === "create") {
      d.last = p;
      if (d.tool === "pen") {
        const samples = (e.nativeEvent.getCoalescedEvents?.() ?? [])
          .slice(-256)
          .map((event) => world(event.clientX, event.clientY));
        d.points = appendPenPoints(d.points, [...samples, p], view.z);
      }
      refreshCreation(e);
      return;
    }
    if (d.kind === "marquee") {
      const box = selectionBox(d.start, p);
      setMarquee(box);
      setSelected(
        expandGroups(sceneRef.current.elements, [
          ...d.initial,
          ...sceneRef.current.elements
            .filter(
              (i) =>
                inBox(renderBox(i, sceneRef.current.elements), box) &&
                movable(i) &&
                !mindmapHidden.has(i.id),
            )
            .map((i) => i.id),
        ]).map((i) => i.id),
      );
      return;
    }
    if (d.kind === "resize") {
      const current = sceneRef.current.elements.find((i) => i.id === d.item.id);
      const expected = d.lastResize ?? d.item;
      if (
        !current ||
        current.isDeleted ||
        !editable(current) ||
        current.type !== d.item.type ||
        current.rotation !== d.item.rotation ||
        boxKeys.some((key) => current[key] !== expected[key])
      ) {
        setError(
          uiText("Das Element wurde inzwischen verändert oder gesperrt. Die Größenänderung wurde angehalten."),
        );
        finishDrag();
        return;
      }
      const delta = { x: p.x - d.start.x, y: p.y - d.start.y };
      if (!d.started && Math.hypot(delta.x, delta.y) * view.z < 3) return;
      d.started = true;
      const result =
        snapping && !e.altKey
          ? snapResize(
              d.item,
              d.corner,
              delta,
              snapTargets(sceneRef.current.elements, d.movingIds),
              view.z,
              e.shiftKey,
            )
          : { box: resizeBox(d.item, d.corner, delta, e.shiftKey), guides: [] };
      setGuides(result.guides);
      if (boxKeys.every((key) => current[key] === result.box[key])) return;
      d.lastResize = update(current, result.box);
      change([d.lastResize]);
      return;
    }
    if (
      d.items.some((before: Item) => {
        const current = sceneRef.current.elements.find(
          (i) => i.id === before.id,
        );
        return !current || current.isDeleted || !movable(current);
      })
    ) {
      setError(
        uiText("Ein Bestandteil wurde inzwischen gesperrt oder gelöscht. Die gemeinsame Bewegung wurde angehalten."),
      );
      finishDrag();
      return;
    }
    let delta = { x: p.x - d.start.x, y: p.y - d.start.y };
    if (d.kind === "move") {
      // A tap or tiny pointer jitter must not move an object onto a guide.
      if (!d.started && Math.hypot(delta.x, delta.y) * view.z < 3) return;
      d.started = true;
      if (snapping && !e.altKey && Number.isFinite(d.snapBox.x)) {
        const snapped = snapMove(
          d.snapBox,
          snapTargets(sceneRef.current.elements, d.movingIds),
          delta,
          view.z,
        );
        delta = snapped.delta;
        setGuides(snapped.guides);
      } else setGuides([]);
    }
    change(
      d.items.map((before: Item) => {
        const current = sceneRef.current.elements.find(
          (i) => i.id === before.id,
        )!;
        if (
          (isConnector(current) &&
            (current.startBinding || current.endBinding)) ||
          !movable(current) ||
          (d.kind === "resize" && !editable(current))
        )
          return current;
        return update(current, {
          x: before.x + delta.x,
          y: before.y + delta.y,
        });
      }),
    );
  }
  function up(e: React.PointerEvent<SVGSVGElement>) {
    const d = drag.current;
    if (
      d?.kind === "erase" &&
      e.type !== "pointercancel" &&
      pointers.current.size === 1
    ) {
      markErase(world(e.clientX, e.clientY));
      if (drag.current === d) {
        try {
          const changes = erasePenItems(sceneRef.current.elements, [
            ...d.hits.values(),
          ]);
          if (changes.length && commit(changes, false, false))
            setClipboardMessage(
              `${changes.length} ${changes.length === 1 ? uiText("Strich radiert") : uiText("Striche radiert")}.`,
            );
        } catch (error) {
          setError((error as Error).message);
        }
      }
    }
    if (
      d?.kind === "endpoint" &&
      e.type !== "pointercancel" &&
      pointers.current.size === 1
    ) {
      const current = sceneRef.current.elements.find((i) => i.id === d.item.id),
        point = world(e.clientX, e.clientY);
      if (
        current &&
        !current.isDeleted &&
        editable(current) &&
        Math.hypot(point.x - d.start.x, point.y - d.start.y) > 1 / view.z
      ) {
        const patch = rewireEndpoint(
          current,
          sceneRef.current.elements,
          d.end,
          point,
          !e.altKey,
        );
        commit([update(current, patch)], true);
      }
    }
    if (
      d?.kind === "create" &&
      e.type !== "pointercancel" &&
      pointers.current.size === 1
    ) {
      try {
        const end = world(e.clientX, e.clientY);
        if (d.tool === "pen")
          d.points = appendPenPoints(d.points, [end], view.z, true);
        const result = creationPreview(
          d,
          end,
          sceneRef.current.elements,
          drawOptions(e),
        );
        const item = prepareCreatedItem(sceneRef.current.elements, result.item);
        if (commit([item])) {
          setSelected(d.tool === "pen" ? [] : [item.id]);
          if (d.tool !== "pen") setTool("select");
          setError("");
        }
      } catch (e) {
        setError((e as Error).message);
      }
    }
    pointers.current.delete(e.pointerId);
    finishDrag();
    pinch.current = null;
  }
  function markErase(point: { x: number; y: number }) {
    const d = drag.current;
    if (d?.kind !== "erase") return;
    try {
      for (const item of eraserHits(
        sceneRef.current.elements,
        d.last,
        point,
        view.z,
      ))
        if (!d.hits.has(item.id)) d.hits.set(item.id, { ...item });
      if (d.hits.size > 200)
        throw new Error(
          uiText("Bitte höchstens 200 Freihandstriche mit einer Geste radieren."),
        );
      d.last = point;
      setErasing([...d.hits.keys()]);
      setEraserPoint(point);
    } catch (error) {
      setError((error as Error).message);
      finishDrag();
    }
  }
  function fit(focus?: Item, remember = true) {
    const items = (focus ? [focus] : scene.elements)
      .filter((e) => !e.isDeleted)
      .map((i) => renderBox(i, scene.elements));
    if (!items.length) {
      jumpView({ x: 80, y: 80, z: 1 }, remember);
      return;
    }
    fitBox(bounds(items), !!focus, remember);
  }
  function fitBox(target: Box, focus: boolean, remember = true) {
    if (!svg.current) return;
    const box = svg.current.getBoundingClientRect(),
      minX = target.x,
      minY = target.y,
      maxX = target.x + target.width,
      maxY = target.y + target.height,
      mobile = box.width <= 700,
      left = mobile ? 24 : 110,
      right = mobile ? 24 : 30,
      top = focus ? 220 : 170,
      availableWidth = Math.max(100, box.width - left - right),
      availableHeight = Math.max(
        100,
        box.height - top - (mobile ? 145 : focus ? 130 : 55),
      ),
      z = Math.max(
        0.15,
        Math.min(
          1.5,
          availableWidth / (maxX - minX),
          availableHeight / (maxY - minY),
        ),
      );
    jumpView(
      {
        z,
        x: left + (availableWidth - (maxX - minX) * z) / 2 - minX * z,
        y: top + (availableHeight - (maxY - minY) * z) / 2 - minY * z,
      },
      remember,
    );
  }
  function openPanel(which: string) {
    setFileReviewRequest(0);
    setPanel(which);
    setError("");
  }
  function placeMedia(asset: MediaAsset, mode: PlayerMode = "window") {
    if (
      !imageUploadRights.current.content ||
      !alive.current ||
      drag.current ||
      lockPending.current
    )
      return false;
    const rect = svg.current!.getBoundingClientRect();
    const center = world(
      rect.left + rect.width / 2,
      rect.top + rect.height / 2,
    );
    const item = mediaItem(asset, center.x, center.y, mode);
    item.x -= item.width / 2;
    item.y -= item.height / 2;
    item.z = Math.max(0, ...sceneRef.current.elements.map((i) => i.z ?? 0)) + 1;
    if (!commit([item])) return false;
    setSelected([item.id]);
    setTool("select");
    setPanel("");
    setFilesTick((n) => n + 1);
    return true;
  }
  function placeImage(
    asset: ImageAsset,
    position?: { x: number; y: number },
    maxSize?: number,
  ) {
    if (
      !imageUploadRights.current.content ||
      !alive.current ||
      drag.current ||
      lockPending.current
    )
      return false;
    const rect = svg.current!.getBoundingClientRect();
    const item = imageItem(
      asset,
      position ?? world(rect.left + rect.width / 2, rect.top + rect.height / 2),
      maxSize ?? Math.min(480, rect.width * 0.6) / view.z,
    );
    item.z = Math.max(0, ...sceneRef.current.elements.map((i) => i.z ?? 0)) + 1;
    if (!commit([item])) return false;
    setSelected([item.id]);
    setTool("select");
    setPanel("");
    return true;
  }
  function placeImages(
    assets: ImageAsset[],
    columns: number,
    position?: { x: number; y: number },
  ) {
    if (
      !writable ||
      !alive.current ||
      drag.current ||
      lockPending.current ||
      pasting.current ||
      uploadingImage
    )
      return false;
    const rect = svg.current!.getBoundingClientRect();
    const items = imagePlacementItems(
      assets,
      columns,
      position ?? world(rect.left + rect.width / 2, rect.top + rect.height / 2),
      sceneRef.current.elements,
    );
    if (!commit(items)) return false;
    setSelected(items.map((item) => item.id));
    setTool("select");
    setPanel("");
    fit({ ...items[0], ...bounds(items) });
    return true;
  }
  async function uploadImage(file?: File, position?: { x: number; y: number }) {
    if (
      !file ||
      !writable ||
      !filesWritable ||
      imageUpload.current ||
      pasting.current
    )
      return;
    if (lockPending.current) {
      setError(uiText("Bitte warten, bis die Sperre gespeichert ist."));
      return;
    }
    const controller = new AbortController();
    imageUpload.current = controller;
    changeFileOperations(true);
    const rect = svg.current!.getBoundingClientRect();
    const target = position
      ? { ...position }
      : world(rect.left + rect.width / 2, rect.top + rect.height / 2);
    const maxSize = Math.min(480, rect.width * 0.6) / view.z;
    setUploadingImage(true);
    setError("");
    try {
      const result = await singleImageUpload(file, {
        signal: controller.signal,
        canUpload: () =>
          alive.current &&
          imageUploadRights.current.content &&
          imageUploadRights.current.files,
        read: readImageData,
        send: (image, data, signal) =>
          api(
            "/boards/" + id + "/images",
            "POST",
            { name: image.name, data },
            { signal },
          ),
      });
      if (!alive.current) return;
      if (result.state === "saved") {
        setError("");
        setFilesTick((n) => n + 1);
        if (!placeImage(result.asset, target, maxSize))
          setError(
            uiText("Das Bild wurde gespeichert, konnte aber nicht auf dem Board platziert werden. Bitte unter „Dateien“ auswählen."),
            true,
          );
      } else if (result.state === "unknown") {
        setFilesTick((n) => n + 1);
        setError(
          uiText("Die Bestätigung des Bildimports ist unklar. Das Bild kann bereits gespeichert sein. Bitte zuerst unter „Dateien“ prüfen, bevor du es erneut hochlädst."),
          true,
        );
      } else setError(result.message);
    } catch (e) {
      if (alive.current) setError((e as Error).message);
    } finally {
      if (imageUpload.current === controller) imageUpload.current = undefined;
      changeFileOperations(false);
      if (alive.current) setUploadingImage(false);
    }
  }
  function openImageFiles(
    files: FileList | File[] | null,
    position?: { x: number; y: number },
  ) {
    if (
      !files?.length ||
      !writable ||
      !filesWritable ||
      uploadingImage ||
      imageUpload.current ||
      pasting.current ||
      mediaUploadKind ||
      imageImport ||
      pdfJob ||
      lockPending.current
    )
      return;
    if (files.length === 1) {
      void uploadImage(files[0], position);
      return;
    }
    try {
      const selection = Array.from(files);
      validateImageBatch(selection);
      setError("");
      setImageImport({
        files: selection,
        position: position ? { ...position } : undefined,
      });
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function openPdf(
    file?: File,
    position?: { x: number; y: number },
    originalId?: string,
  ) {
    if (
      !file ||
      !writable ||
      !filesWritable ||
      pdfJob ||
      mediaUploadKind ||
      imageImport ||
      pasting.current ||
      lockPending.current
    )
      return false;
    if (file.size > 5 * 1024 * 1024) {
      setError(uiText("Maximal 5 MB pro PDF."));
      return false;
    }
    setPdfJob({ file, position, originalId });
    return true;
  }
  function placePdfPages(assets: ImageAsset[]) {
    if (!writable || !alive.current || !pdfJob) return false;
    const rect = svg.current!.getBoundingClientRect(),
      center =
        pdfJob.position ??
        world(rect.left + rect.width / 2, rect.top + rect.height / 2);
    const items = pdfPageItems(
      assets,
      center,
      Math.max(0, ...sceneRef.current.elements.map((i) => i.z ?? 0)),
    );
    if (!commit(items)) return false;
    setSelected(items.map((i) => i.id));
    setTool("select");
    setPanel("");
    fit({ ...items[0], ...bounds(items) });
    return true;
  }
  const textEditorTop = editText
    ? Math.max(
        82,
        Math.min(window.innerHeight - 320, 72 + view.y + editText.y * view.z),
      )
    : 82;
  return (
    <FeatureRecoveryContext.Provider
      value={{ reload: reloadFeature, dismiss: () => setPanel("") }}
    >
      {comments.editing && (
        <Suspense
          fallback={
            <Dialog
              title={uiText("Beitrag bearbeiten")}
              busy={false}
              onClose={comments.closeEdit}
            >
              <p>{uiText("Wird geladen …")}</p>
            </Dialog>
          }
        >
          <CommentEdit
            comments={comments}
            signedIn={!!board?.currentAccountId}
            writable={commentable}
            connected={count > 0}
            onClose={comments.closeEdit}
          />
        </Suspense>
      )}
      {sharingElement && (
        <Suspense
          fallback={
            <Dialog
              title={uiText("Link zu diesem Element")}
              busy={false}
              onClose={closeElementLink}
            >
              <p>{uiText("Wird geladen …")}</p>
            </Dialog>
          }
        >
          <ElementLinkDialog
            boardId={id}
            item={sharingElement}
            available={scene.elements.some(
              (item) => item.id === sharingElement.id && !item.isDeleted,
            )}
            onClose={closeElementLink}
          />
        </Suspense>
      )}
      <div
        className="board-shell"
        inert={
          !!presentation ||
          !!following ||
          !!comments.editing ||
          !!sharingElement
        }
        aria-hidden={
          presentation || following || comments.editing || sharingElement
            ? true
            : undefined
        }
      >
        <input
          ref={pdfInput}
          type="file"
          accept="application/pdf,.pdf"
          className="visually-hidden"
          aria-label={uiText("PDF-Datei auswählen")}
          tabIndex={-1}
          onChange={(e) => {
            openPdf(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {imageImport && (
          <ImageImport
            files={imageImport.files}
            atDropPosition={!!imageImport.position}
            boardId={id}
            writable={filesWritable}
            canPlace={writable}
            onClose={() => setImageImport(undefined)}
            onPlace={(assets, columns) =>
              placeImages(assets, columns, imageImport.position)
            }
            onChanged={() => setFilesTick((n) => n + 1)}
            onBusyChange={changeFileOperations}
          />
        )}
        {pdfJob && (
          <Suspense
            fallback={
              <div className="overlay">
                <div className="dialog" role="status">
                  {uiText("PDF-Import wird geladen …")}
                  <button onClick={() => setPdfJob(undefined)}>
                    {uiText("Abbrechen")}
                  </button>
                </div>
              </div>
            }
          >
            <PdfImport
              file={pdfJob.file}
              originalId={pdfJob.originalId}
              boardId={id}
              onClose={() => setPdfJob(undefined)}
              onPlace={placePdfPages}
              writable={writable && filesWritable}
              canPlace={writable}
              onBusyChange={changeFileOperations}
              onReviewFiles={() => {
                setPdfJob(undefined);
                setFileReviewKind("all");
                setFileLibraryView(reviewFileLibraryView("all"));
                setFileReviewRequest((n) => n + 1);
                setFilesTick((n) => n + 1);
                setPanel("files");
                setError("");
              }}
            />
          </Suspense>
        )}
        {noteImport && (
          <Suspense
            fallback={
              <div className="overlay">
                <div className="dialog" role="status">
                  {uiText("Notizimport wird geladen …")}
                </div>
              </div>
            }
          >
            <NoteImport
              initialText={noteImport.text}
              onClose={() => setNoteImport(undefined)}
              onPlace={placeNotes}
            />
          </Suspense>
        )}
        {formatting && (
          <Suspense
            fallback={
              <div className="overlay">
                <div className="dialog" role="status">
                  {formattingMode === "type"
                    ? uiText("Objekttyp wird geladen …")
                    : uiText("Textgestaltung wird geladen …")}
                </div>
              </div>
            }
          >
            {formattingMode === "type" ? (
              <ItemTypeDialog
                items={formatting}
                onClose={closeItemType}
                onApply={applyItemType}
              />
            ) : (
              <TextFormatDialog
                items={formatting}
                onClose={() => setFormatting(undefined)}
                onApply={applyTextFormat}
              />
            )}
          </Suspense>
        )}
        {lineFormatting && (
          <Suspense
            fallback={
              <div className="overlay">
                <div className="dialog" role="status">
                  {uiText("Liniengestaltung wird geladen …")}
                </div>
              </div>
            }
          >
            <ConnectionFormatDialog
              items={lineFormatting}
              onClose={() => setLineFormatting(undefined)}
              onApply={applyConnectionFormat}
            />
          </Suspense>
        )}
        {tableEditing && (
          <Suspense fallback={null}>
            <TableEditor
              table={tableEditing}
              start={tableStart}
              onClose={() => {
                setTableEditing(undefined);
                setTableStart(undefined);
              }}
              onApply={(change) => {
                applyTable(change);
                setTableStart(undefined);
              }}
            />
          </Suspense>
        )}
        {outlineImport !== undefined && (
          <Suspense fallback={null}>
            <OutlineDialog
              onClose={() => setOutlineImport(undefined)}
              onApply={placeMindmapOutline}
            />
          </Suspense>
        )}
        {timelineEditing && (
          <Suspense fallback={null}>
            <TimelineDialog
              frame={timelineEditing}
              onClose={() => setTimelineEditing(undefined)}
              onApply={applyTimeline}
            />
          </Suspense>
        )}
        {kanbanEditing && (
          <Suspense fallback={null}>
            <KanbanDialog
              frame={kanbanEditing}
              cardCounts={kanbanCards(
                kanbanEditing,
                sceneRef.current.elements,
              ).map((cards) => cards.length)}
              onClose={() => setKanbanEditing(undefined)}
              onApply={applyKanban}
            />
          </Suspense>
        )}
        {agendaEditing && (
          <Suspense
            fallback={
              <div className="overlay">
                <div className="dialog" role="status">
                  {uiText("Workshopplanung wird geladen …")}
                </div>
              </div>
            }
          >
            <AgendaDialog
              frame={agendaEditing}
              onClose={() => setAgendaEditing(undefined)}
              onApply={saveAgenda}
            />
          </Suspense>
        )}
        {commandsOpen && (
          <Suspense
            fallback={
              <div className="overlay">
                <div className="dialog" role="status">
                  {uiText("Schnellaktionen werden geladen …")}
                </div>
              </div>
            }
          >
            <CommandDialog
              commands={currentCommands()}
              onClose={() => setCommandsOpen(false)}
              onChoose={(command) => {
                setCommandsOpen(false);
                setPendingCommand(command);
              }}
            />
          </Suspense>
        )}
        {textReplacing && (
          <Suspense
            fallback={
              <div className="overlay">
                <div className="dialog" role="status">
                  {uiText("Ersetzungsvorschau wird geladen …")}
                </div>
              </div>
            }
          >
            <ReplaceTextDialog
              draft={textReplacing}
              onClose={() => setTextReplacing(undefined)}
              onApply={applyTextReplace}
            />
          </Suspense>
        )}
        {linkEditing && (
          <Suspense
            fallback={
              <div className="overlay">
                <div className="dialog" role="status">
                  {uiText("Link wird geladen …")}
                </div>
              </div>
            }
          >
            <ItemLinkDialog
              item={linkEditing}
              readOnly={!writable || !editable(linkEditing)}
              onClose={() => setLinkEditing(undefined)}
              onApply={applyItemLink}
            />
          </Suspense>
        )}
        {gridLayout && (
          <Suspense
            fallback={
              <div className="overlay">
                <div className="dialog" role="status">
                  {uiText("Rastervorschau wird geladen …")}
                </div>
              </div>
            }
          >
            <GridDialog
              draft={gridLayout}
              onClose={() => setGridLayout(undefined)}
              onApply={applyGridLayout}
            />
          </Suspense>
        )}
        {styleTransfer && (
          <Suspense
            fallback={
              <div className="overlay">
                <div className="dialog" role="status">
                  {uiText("Gestaltung wird geladen …")}
                </div>
              </div>
            }
          >
            <StyleTransferDialog
              items={styleTransfer.items}
              sample={styleTransfer.sample}
              onClose={() => setStyleTransfer(undefined)}
              onApply={applyStyleTransfer}
            />
          </Suspense>
        )}
        {imageCropping && (
          <Suspense
            fallback={
              <div className="overlay">
                <div className="dialog" role="status">
                  {uiText("Bildzuschnitt wird geladen …")}
                </div>
              </div>
            }
          >
            <ImageCropDialog
              item={imageCropping}
              boardId={id}
              onClose={() => setImageCropping(undefined)}
              onApply={applyImageCrop}
            />
          </Suspense>
        )}
        {contourFormatting && (
          <Suspense
            fallback={
              <div className="overlay">
                <div className="dialog" role="status">
                  {uiText("Gestaltung wird geladen …")}
                </div>
              </div>
            }
          >
            <ContourDialog
              items={contourFormatting.items}
              penDefaults={contourFormatting.penDefaults}
              onClose={() => setContourFormatting(undefined)}
              onApply={applyContourFormat}
            />
          </Suspense>
        )}
        {scaling && (
          <Suspense
            fallback={
              <div className="overlay">
                <div className="dialog" role="status">
                  {uiText("Skalierung wird geladen …")}
                </div>
              </div>
            }
          >
            <ScaleDialog
              draft={scaling}
              onClose={() => setScaling(undefined)}
              onApply={applyScale}
            />
          </Suspense>
        )}
        {endpointEditing && (
          <Suspense
            fallback={
              <div className="overlay">
                <div className="dialog" role="status">
                  {uiText("Endpunkte werden geladen …")}
                </div>
              </div>
            }
          >
            <ConnectionDialog
              items={scene.elements}
              draft={endpointEditing}
              onClose={() => setEndpointEditing(undefined)}
              onApply={applyConnection}
            />
          </Suspense>
        )}
        {geometryEdit && (
          <Suspense
            fallback={
              <div className="overlay">
                <div className="dialog" role="status">
                  {uiText("Maße werden geladen …")}
                </div>
              </div>
            }
          >
            <GeometryDialog
              item={geometryEdit}
              onClose={() => setGeometryEdit(undefined)}
              onApply={applyGeometry}
            />
          </Suspense>
        )}
        {mediaUploadKind && (
          <MediaUpload
            boardId={id}
            kind={mediaUploadKind}
            allowed={writable && filesWritable}
            onPlace={placeMedia}
            onClose={() => setMediaUploadKind(undefined)}
            onBusyChange={changeFileOperations}
          />
        )}
        <input
          ref={imageInput}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="visually-hidden"
          aria-label={uiText("Bilddatei auswählen")}
          multiple
          tabIndex={-1}
          onChange={(e) => {
            openImageFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <header className="board-header">
          <button
            className="icon"
            title={uiText("Zur Übersicht")}
            aria-label={uiText("Zur Übersicht")}
            onClick={() => {
              const blocker = boardExitBlockers(readExitState())[0];
              if (blocker) {
                setErrorNotice({
                  message: blocker.message,
                  files: false,
                  navigation: blocker.kind,
                });
                if (blocker.kind === "text")
                  (richTextInput.current ?? textEditorInput.current)?.focus();
                if (blocker.kind === "fileDraft") {
                  setPanel("files");
                  requestAnimationFrame(() =>
                    document
                      .querySelector<HTMLInputElement>(".file-rename input")
                      ?.focus(),
                  );
                }
              } else onBack(board?.team_id);
            }}
          >
            <ArrowLeft size={20} />
          </button>
          <Brand compact />
          <div className="board-title">
            <strong>{board?.title || uiText("Board öffnen …")}</strong>
            <small role="status">
              <span
                className={connection === "online" ? "dot" : "dot offline"}
              />
              {status}
              {count > 0 ? uiText(" · {0} verbunden", count) : ""}
              {board &&
              (Object.keys(rights) as (keyof BoardCapabilities)[]).some(
                (key) => rights[key] !== boardCapabilities(board.role)[key],
              )
                ? uiText(" · Individuelle Rechte")
                : board?.role === "viewer"
                  ? uiText(" · Nur ansehen")
                  : board?.role === "commenter"
                    ? uiText(" · Kommentieren")
                    : ""}
            </small>
          </div>
          <div className="header-actions">
            {board?.privacy && (
              <BoardPrivacy
                boardId={id}
                state={board.privacy}
                frames={scene.elements.filter(
                  (i) => i.type === "frame" && !i.isDeleted,
                )}
                onOpenChange={setPrivacyOpen}
                onChange={refreshPrivacy}
                beforeChange={async () => {
                  if (
                    editText ||
                    saving.current ||
                    drag.current ||
                    uploadingImage ||
                    comments.hasDrafts ||
                    recoveryPending.current
                  )
                    throw new Error(
                      uiText("Bitte offene Bearbeitungen und Speichervorgänge zuerst abschließen."),
                    );
                  if (dirty.current && !(await flush()))
                    throw new Error(
                      uiText("Boardänderungen konnten noch nicht gespeichert werden."),
                    );
                }}
              />
            )}
            {board?.currentAccountId && (
              <NotificationButton key={board.currentAccountId} />
            )}
            {board?.guestProfile && (
              <GuestProfileButton
                boardId={id}
                profile={board.guestProfile}
                onChange={(guestProfile) =>
                  setBoard((current) => current && { ...current, guestProfile })
                }
              />
            )}
            {board?.canUseVersions && (
              <button
                aria-label={uiText("Gespeicherte Stände")}
                title={uiText("Gespeicherte Boardstände")}
                onClick={() => setPanel(panel === "versions" ? "" : "versions")}
              >
                <History size={17} />
              </button>
            )}
            <button
              aria-label={uiText("Workshop-Timer")}
              disabled={board?.privacy.restricted}
              ref={timerTrigger}
              aria-expanded={panel === "timer"}
              title={uiText("Gemeinsamer Workshop-Timer")}
              onClick={(e) => toggleWorkshopPanel("timer", e.detail === 0)}
            >
              <Clock3 size={17} />
            </button>
            <button
              aria-label={uiText("Teilnehmer anzeigen ({0})", count)}
              ref={peopleTrigger}
              aria-expanded={panel === "people"}
              data-participants-button="true"
              title={uiText("Teilnehmer und Live-Cursor")}
              onClick={(e) => toggleWorkshopPanel("people", e.detail === 0)}
            >
              <Users size={17} />
            </button>
            <button
              aria-label={uiText("Rahmen präsentieren")}
              disabled={board?.privacy.restricted}
              title={uiText("Rahmen präsentieren")}
              onClick={() => startPresentation()}
            >
              <Play size={17} />
            </button>
            <button
              disabled={board?.privacy.restricted}
              aria-label={uiText("Dateien")}
              onClick={() => openPanel("files")}
            >
              <Paperclip size={17} />
              <span>{uiText("Dateien")}</span>
            </button>
            <button
              title={uiText("Board exportieren")}
              aria-label={uiText("Board exportieren")}
              disabled={board?.privacy.restricted}
              onClick={() => setPanel(panel === "export" ? "" : "export")}
            >
              <Download size={17} />
            </button>
            {board?.role === "owner" && (
              <button
                aria-label={uiText("Einladen")}
                disabled={board?.privacy.restricted}
                className="primary"
                onClick={() => openPanel("share")}
              >
                <Share2 size={17} />
                <span>{uiText("Einladen")}</span>
              </button>
            )}
          </div>
        </header>
        {board?.privacy.restricted && (
          <div className="privacy-banner" role="status">
            {board.privacy.active
              ? uiText("Private Sammelphase · Eigene Notizen über das Schild oben sammeln.")
              : uiText("Verdeckte Rahmen · Inhalte werden durch die Team-Besitzer aufgedeckt.")}{" "}
            {uiText("Das gemeinsame Board pausiert.")}
          </div>
        )}
        {board && (
          <SaveNotice
            state={saveFeedback}
            connection={connection}
            connectionIssue={connectionIssue}
            onRetry={retrySave}
            localCopyStatus={localCopyStatus}
            localCopyFailed={localCopyFailed}
            onReloadCopy={
              localCopy.current && !localCopyFailed ? reloadWithCopy : undefined
            }
          />
        )}
        {board && recovery && (
          <RecoveryNotice
            copy={recovery}
            issue={recoveryIssue}
            busy={recoveryBusy}
            canRestore={rights.content}
            onRestore={() => void restoreLocalCopy()}
            onDiscard={discardLocalCopy}
          />
        )}
        {!board && connectionIssue && (
          <div className="board-error" role="alert">
            {connectionIssue} {uiText("Der Verbindungsaufbau wird erneut versucht.")}
          </div>
        )}
        {error && (
          <div className="board-error board-error-actionable" role="alert">
            <span>{error}</span>
            {errorNotice.files && (
              <button
                onClick={() => {
                  setFileReviewRequest((n) => n + 1);
                  setFileReviewKind("image");
                  setFileLibraryView(reviewFileLibraryView("image"));
                  setFilesTick((n) => n + 1);
                  setPanel("files");
                  setError("");
                }}
              >
                {uiText("Dateien prüfen")}
              </button>
            )}
            <button onClick={() => setError("")} aria-label={uiText("Meldung schließen")}>
              ×
            </button>
          </div>
        )}
        <main
          className="canvas-area"
          onDragEnter={(e) => {
            if (!e.dataTransfer.types.includes("Files")) return;
            e.preventDefault();
            e.stopPropagation();
            fileDragDepth.current++;
            if (
              writable &&
              filesWritable &&
              !editorModalBusy &&
              !uploadingImage &&
              !clipboardBusy &&
              !lockPending.current &&
              fileOperations.current === 0
            )
              setFileDragOver(true);
          }}
          onDragLeave={(e) => {
            if (!e.dataTransfer.types.includes("Files")) return;
            e.stopPropagation();
            fileDragDepth.current = Math.max(0, fileDragDepth.current - 1);
            if (!fileDragDepth.current) setFileDragOver(false);
          }}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes("Files")) {
              e.preventDefault();
              e.stopPropagation();
              const allowed =
                writable &&
                filesWritable &&
                !editorModalBusy &&
                !uploadingImage &&
                !clipboardBusy &&
                !lockPending.current &&
                fileOperations.current === 0;
              e.dataTransfer.dropEffect = allowed ? "copy" : "none";
              setFileDragOver(allowed);
            }
          }}
          onDrop={(e) => {
            if (!e.dataTransfer.types.includes("Files")) return;
            e.preventDefault();
            e.stopPropagation();
            fileDragDepth.current = 0;
            setFileDragOver(false);
            if (!writable || !filesWritable) {
              setError(
                uiText("Zum Einfügen brauchst du Datei- und Objekterstellungsrechte."),
              );
              return;
            }
            if (
              editorModalBusy ||
              uploadingImage ||
              clipboardBusy ||
              lockPending.current ||
              fileOperations.current > 0
            ) {
              setError(uiText("Bitte zuerst die laufende Bearbeitung abschließen."));
              return;
            }
            try {
              const dropped = boardFileDrop(e.dataTransfer),
                point = world(e.clientX, e.clientY);
              if (dropped.kind === "pdf") openPdf(dropped.file, point);
              else openImageFiles(dropped.files, point);
            } catch (error) {
              setError((error as Error).message);
            }
          }}
        >
          {(clipboardBusy || clipboardMessage) && (
            <div className="image-upload-status" role="status">
              {clipboardBusy
                ? clipboardProgress &&
                  clipboardProgress.completed < clipboardProgress.total
                  ? uiText("Bild {0} von {1} wird kopiert …", clipboardProgress.completed + 1, clipboardProgress.total)
                  : uiText("Auswahl wird eingefügt …")
                : clipboardMessage}
            </div>
          )}
          {fileDragOver && (
            <div className="board-file-drop" aria-hidden="true">
              <strong>{uiText("Bilder hier ablegen")}</strong>
              <span>{uiText("Bis zu 20 Bilder gemeinsam · PDF einzeln")}</span>
            </div>
          )}
          {uploadingImage && (
            <div className="image-upload-status" role="status">
              {uiText("Bild wird hochgeladen …")}
            </div>
          )}
          <svg
            ref={svg}
            tabIndex={-1}
            className={"canvas tool-" + tool}
            aria-label={uiText("Whiteboard. Werkzeuge auswählen und auf die Fläche tippen. Objekte per Doppelklick bearbeiten.")}
            onPointerDown={down}
            onPointerMove={move}
            onPointerLeave={() => {
              presence.point(null);
              setEraserPoint(undefined);
            }}
            onPointerUp={(e) => {
              up(e);
              if (e.pointerType !== "mouse") presence.point(null);
            }}
            onPointerCancel={(e) => {
              up(e);
              presence.point(null);
            }}
            onLostPointerCapture={(e) => {
              if (
                pointers.current.has(e.pointerId) &&
                (drag.current?.kind === "create" ||
                  drag.current?.kind === "erase")
              ) {
                finishDrag();
                pointers.current.delete(e.pointerId);
                pinch.current = null;
              }
            }}
            onWheel={(e) => {
              if (
                drag.current?.kind === "create" ||
                drag.current?.kind === "erase"
              )
                return;
              const p = world(e.clientX, e.clientY),
                z = Math.max(
                  0.15,
                  Math.min(3, view.z * Math.exp(-e.deltaY * 0.001)),
                );
              setView({
                z,
                x: view.x + p.x * (view.z - z),
                y: view.y + p.y * (view.z - z),
              });
            }}
          >
            <defs>
              <pattern
                id="grid"
                width={24 * view.z}
                height={24 * view.z}
                patternUnits="userSpaceOnUse"
                x={view.x}
                y={view.y}
              >
                <circle cx="1" cy="1" r="1" fill="#c9d2cd" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#grid)" />
            <g transform={`translate(${view.x},${view.y}) scale(${view.z})`}>
              {displayElements
                .filter((e) => !e.isDeleted && !mindmapHidden.has(e.id))
                .map((item) => renderBox(item, displayElements))
                .filter(
                  (item) =>
                    !cullView ||
                    selected.includes(item.id) ||
                    item.id === editText?.id ||
                    (visualBox(item).x < cullView.right &&
                      visualBox(item).x + visualBox(item).width >
                        cullView.left &&
                      visualBox(item).y < cullView.bottom &&
                      visualBox(item).y + visualBox(item).height >
                        cullView.top),
                )
                .map((item) => {
                  const isSelected = selected.includes(item.id),
                    media =
                      item.type === "image" ||
                      item.type === "audio" ||
                      item.type === "video";
                  return (
                    <BoardItem
                      key={item.id}
                      item={item}
                      items={isConnector(item) ? displayElements : noItems}
                      boardId={id}
                      selected={isSelected}
                      faded={erasing.includes(item.id)}
                      zoom={media || isSelected ? view.z : 1}
                      allowImageRetry={
                        media && tool === "select" && !editorModalBusy
                      }
                      loadImage={
                        item.type !== "image" ||
                        isSelected ||
                        imageNearViewport(item, view, canvasSize)
                      }
                      actions={itemActions}
                    />
                  );
                })}
              {kanbanCounts.flatMap(({ frame, counts }) => {
                const columns = frame.kanbanColumns || [];
                const width = frame.width / (columns.length || 1);
                return columns.map((column, index) => {
                  const count = counts[index] ?? 0;
                  const over = !!column.limit && count > column.limit;
                  return (
                    <g
                      key={`count-${frame.id}-${column.id}`}
                      pointerEvents="none"
                      aria-hidden="true"
                    >
                      {over && (
                        <rect
                          x={frame.x + index * width + 6}
                          y={frame.y + KANBAN_TITLE + 4}
                          width={Math.max(1, width - 12)}
                          height={KANBAN_HEADER - 8}
                          rx="6"
                          fill="#c2410c"
                          fillOpacity=".12"
                          stroke="#c2410c"
                        />
                      )}
                      <text
                        x={frame.x + (index + 1) * width - 16}
                        y={frame.y + KANBAN_TITLE + 25}
                        textAnchor="end"
                        fontSize="12"
                        fontWeight="700"
                        fill={over ? "#c2410c" : "#5b7369"}
                      >
                        {column.limit ? `${count}/${column.limit}` : count}
                      </text>
                    </g>
                  );
                });
              })}
              {selectedItems.length === 1 &&
                selectedItems[0].type === "table" &&
                writable &&
                tool === "select" &&
                editable(selectedItems[0]) &&
                (() => {
                  const table = selectedItems[0];
                  const fractions = columnFractions(table);
                  let left = table.x;
                  return fractions.slice(0, -1).map((f, index) => {
                    left += f * table.width;
                    return (
                      <rect
                        key={`col-${table.id}-${index}`}
                        className="table-column-handle"
                        x={left - 5 / view.z}
                        y={table.y}
                        width={10 / view.z}
                        height={table.height}
                        aria-hidden="true"
                        onPointerDown={(e) => startColumnDrag(e, table, index)}
                      />
                    );
                  });
                })()}
              {displayElements
                .filter(
                  (item) =>
                    item.mindmapCollapsed &&
                    !item.isDeleted &&
                    !mindmapHidden.has(item.id),
                )
                .map((item) => {
                  const left = item.mindmapSide === "left";
                  const cx = left ? item.x - 14 : item.x + item.width + 14,
                    cy = item.y + item.height / 2;
                  const count = collapsedCount(scene.elements, item.id);
                  return (
                    <g
                      key={`collapsed-${item.id}`}
                      className="mindmap-collapsed"
                      role="button"
                      tabIndex={0}
                      aria-label={uiText("{0} ausgeblendete Themen anzeigen", count)}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => toggleMindmapBranch(item)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          e.stopPropagation();
                          toggleMindmapBranch(item);
                        }
                      }}
                    >
                      <circle cx={cx} cy={cy} r={13} fill="#2f7a64" />
                      <text
                        x={cx}
                        y={cy + 4}
                        textAnchor="middle"
                        fontSize="11"
                        fontWeight="700"
                        fill="#fff"
                      >
                        +{count}
                      </text>
                    </g>
                  );
                })}
              {tool === "select" &&
                displayElements
                  .filter((item) => !item.isDeleted && validItemLink(item.link))
                  .map((item) => {
                    const b = renderBox(item, displayElements);
                    return (
                      <g
                        key={`link-${item.id}`}
                        className="item-link-badge"
                        role="button"
                        tabIndex={0}
                        aria-label={uiText("Link anzeigen: {0}", (item.text || labels[item.type]).slice(0, 80))}
                        transform={`translate(${b.x + b.width - 34 / view.z},${b.y - 38 / view.z}) scale(${1 / view.z})`}
                        onPointerDown={(e) => e.stopPropagation()}
                        onPointerUp={(e) => e.stopPropagation()}
                        onDoubleClick={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          openItemLink(item);
                        }}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            openItemLink(item);
                          }
                        }}
                      >
                        <title>{item.link}</title>
                        <rect
                          width={32}
                          height={32}
                          rx={8}
                          fill="white"
                          stroke="#377863"
                        />
                        <path
                          d="M13 19l6-6m-8 3-2 2a4 4 0 0 0 6 6l3-3m-4-10 3-3a4 4 0 0 1 6 6l-2 2"
                          fill="none"
                          stroke="#236b54"
                          strokeWidth={2}
                          strokeLinecap="round"
                        />
                      </g>
                    );
                  })}
              {active &&
                writable &&
                editable(active) &&
                canRotate(active) &&
                !editorModalBusy &&
                tool === "select" && (
                  <RotationHandle
                    key={active.id}
                    item={active}
                    zoom={view.z}
                    world={world}
                    onPreview={setDraft}
                    onApply={(original, angle) => {
                      try {
                        if (!writable || lockPending.current) return;
                        const changes = rotationChanges(
                          sceneRef.current.elements,
                          original,
                          angle,
                        );
                        if (changes.length) commit(changes, false, false);
                      } catch (e) {
                        setError((e as Error).message);
                      }
                    }}
                  />
                )}
              {active &&
                writable &&
                editable(active) &&
                !isConnector(active) &&
                corners.map((corner) => (
                  <g
                    key={corner}
                    data-item={active.id}
                    data-resize={corner}
                    transform={`translate(${resizeCorner(active, corner).x},${resizeCorner(active, corner).y})`}
                    tabIndex={0}
                    role="button"
                    aria-label={uiText("Größe ändern {0}", cornerLabels[corner])}
                    style={{
                      cursor:
                        corner === "nw" || corner === "se"
                          ? "nwse-resize"
                          : "nesw-resize",
                    }}
                    onKeyDown={(e) => resizeKey(e, active, corner)}
                    onDoubleClick={(e) => e.stopPropagation()}
                  >
                    <title>
                      {uiText("Ziehen: Größe ändern · Umschalt: proportional · Alt: ohne Einrasten · Pfeiltasten: 1, Umschalt: 10 Punkte · Alt + Pfeiltaste: proportional")}
                    </title>
                    <rect
                      x={-18 / view.z}
                      y={-18 / view.z}
                      width={36 / view.z}
                      height={36 / view.z}
                      fill="transparent"
                    />
                    <rect
                      x={-6 / view.z}
                      y={-6 / view.z}
                      width={12 / view.z}
                      height={12 / view.z}
                      fill="white"
                      stroke="#277260"
                      strokeWidth={1 / view.z}
                      pointerEvents="none"
                    />
                  </g>
                ))}
              {active &&
                isConnector(active) &&
                writable &&
                editable(active) &&
                endpoints(
                  draft?.id === active.id ? draft : active,
                  displayElements,
                ).map((p, n) => (
                  <g
                    key={n}
                    data-item={active.id}
                    data-endpoint={n}
                    transform={`translate(${p.x},${p.y})`}
                    role="button"
                    tabIndex={0}
                    aria-label={
                      n === 0
                        ? uiText("Startpunkt verschieben")
                        : uiText("Endpunkt verschieben")
                    }
                    onKeyDown={(e) => {
                      if (!e.key.startsWith("Arrow")) return;
                      e.preventDefault();
                      e.stopPropagation();
                      const step = e.shiftKey ? 10 : 1;
                      const point = {
                        x:
                          p.x +
                          (e.key === "ArrowRight"
                            ? step
                            : e.key === "ArrowLeft"
                              ? -step
                              : 0),
                        y:
                          p.y +
                          (e.key === "ArrowDown"
                            ? step
                            : e.key === "ArrowUp"
                              ? -step
                              : 0),
                      };
                      commit(
                        [
                          update(
                            active,
                            rewireEndpoint(
                              active,
                              sceneRef.current.elements,
                              n as 0 | 1,
                              point,
                              false,
                            ),
                          ),
                        ],
                        true,
                      );
                    }}
                  >
                    <title>
                      {n === 0 ? uiText("Startpunkt") : uiText("Endpunkt")}{uiText(": ziehen zum Verbinden · Alt löst den Anker · Pfeiltasten bewegen frei")}
                    </title>
                    <circle
                      r={18 / view.z}
                      fill="transparent"
                      className="endpoint-hit"
                    />
                    <circle
                      r={6 / view.z}
                      fill="white"
                      stroke="#277260"
                      strokeWidth={2 / view.z}
                      pointerEvents="none"
                    />
                  </g>
                ))}
              {tool === "eraser" && eraserPoint && (
                <circle
                  cx={eraserPoint.x}
                  cy={eraserPoint.y}
                  r={12 / view.z}
                  fill="#ffffff55"
                  stroke="#b84242"
                  strokeWidth={1.5 / view.z}
                  pointerEvents="none"
                />
              )}
              {draft &&
                !scene.elements.some((i) => i.id === draft.id) &&
                (() => {
                  const box = renderBox(draft, scene.elements);
                  return (
                    <g
                      transform={`translate(${box.x},${box.y})`}
                      pointerEvents="none"
                      data-creation-preview="true"
                      opacity=".7"
                    >
                      <Drawing
                        item={box}
                        items={[...scene.elements, draft]}
                        boardId={id}
                      />
                    </g>
                  );
                })()}
              {marquee && (
                <rect
                  {...marquee}
                  fill="#27726018"
                  stroke="#277260"
                  strokeWidth={1 / view.z}
                  pointerEvents="none"
                />
              )}
              <g
                aria-hidden="true"
                pointerEvents="none"
                data-snap-guides="true"
              >
                {guides.map((guide) => (
                  <line
                    key={guide.axis}
                    x1={guide.axis === "x" ? guide.at : guide.from}
                    x2={guide.axis === "x" ? guide.at : guide.to}
                    y1={guide.axis === "y" ? guide.at : guide.from}
                    y2={guide.axis === "y" ? guide.at : guide.to}
                    stroke="#8853bb"
                    strokeWidth={1 / view.z}
                    strokeDasharray={`${4 / view.z} ${3 / view.z}`}
                  />
                ))}
              </g>
              <PresenceOverlay
                peers={presence.hideCursors ? [] : presence.peers}
                self={presence.self}
                items={scene.elements}
                zoom={view.z}
              />
              {searchBox && (
                <rect
                  x={searchBox.x - 6 / view.z}
                  y={searchBox.y - 6 / view.z}
                  width={searchBox.width + 12 / view.z}
                  height={searchBox.height + 12 / view.z}
                  fill="none"
                  stroke="#734ba1"
                  strokeWidth={3 / view.z}
                  strokeDasharray={`${7 / view.z} ${4 / view.z}`}
                  pointerEvents="none"
                  aria-hidden="true"
                  data-search-highlight={searchBox.id}
                />
              )}
              <CommentPins
                threads={comments.state.threads}
                items={displayElements}
                zoom={view.z}
                onOpen={(threadId) => {
                  comments.focus(threadId);
                  setPanel("comments");
                }}
              />
            </g>
          </svg>
          <MediaLayer
            items={displayElements
              .filter(
                (e) =>
                  isMediaItem(e) && !e.isDeleted && !mindmapHidden.has(e.id),
              )
              .map((e) => renderBox(e, displayElements))}
            boardId={id}
            view={view}
            interactive={tool === "select" && !editorModalBusy}
            selected={selected}
          />
          <div
            className="tools"
            role="toolbar"
            aria-label={uiText("Whiteboard-Werkzeuge")}
          >
            {writable && (
              <ActionMenu
                label={uiText("Importieren")}
                icon={<Upload size={21} />}
                className="insert-menu import-menu"
              >
                <button
                  aria-label={uiText("Bild einfügen")}
                  disabled={!filesWritable || uploadingImage}
                  title={uiText("Bild einfügen (PNG, JPEG, WebP)")}
                  onClick={() => imageInput.current?.click()}
                >
                  <ImagePlus size={22} /> {uiText("Bild")}
                </button>
                <button
                  aria-label={uiText("PDF einfügen")}
                  disabled={!filesWritable}
                  title={uiText("PDF-Seiten einfügen")}
                  onClick={() => pdfInput.current?.click()}
                >
                  <FileText size={22} /> PDF
                </button>
                <button
                  aria-label={uiText("Notizen aus Text")}
                  title={uiText("Text, Tabellenzellen oder CSV/TSV als Notizen einfügen")}
                  disabled={uploadingImage || clipboardBusy}
                  onClick={() => {
                    if (
                      editText ||
                      mediaUploadKind ||
                      imageImport ||
                      pdfJob ||
                      drag.current ||
                      lockPending.current
                    )
                      return;
                    setNoteImport({ text: "" });
                  }}
                >
                  <ClipboardPaste size={22} /> {uiText("Notizen aus Text / Tabelle")}
                </button>
                <button
                  title={uiText("Eingerückte Liste (z. B. aus Word oder einer Notiz) als Mindmap einfügen")}
                  disabled={clipboardBusy}
                  onClick={() => setOutlineImport("")}
                >
                  <ListTree size={22} /> {uiText("Mindmap aus Gliederung")}
                </button>
                <button
                  aria-label={uiText("Video einfügen")}
                  disabled={!filesWritable || uploadingImage || clipboardBusy}
                  onClick={() => setMediaUploadKind("video")}
                >
                  <Film size={22} /> Video
                </button>
                <button
                  aria-label={uiText("Audio einfügen")}
                  disabled={!filesWritable || uploadingImage || clipboardBusy}
                  onClick={() => setMediaUploadKind("audio")}
                >
                  <Music2 size={22} /> {uiText("Audio")}
                </button>
              </ActionMenu>
            )}
            {[
              [MousePointer2, "select", uiText("Auswahl (V)")],
              [Hand, "hand", uiText("Verschieben (H)")],
              ...(writable
                ? [
                    [StickyNote, "note", uiText("Notizzettel (N)")],
                    [Type, "text", uiText("Textfeld (T)")],
                    [Circle, "shape", uiText("Ellipse")],
                    [Square, "box", uiText("Rechteck")],
                    [Diamond, "diamond", uiText("Raute")],
                    [Pencil, "pen", uiText("Freihand (P)")],
                    [Eraser, "eraser", uiText("Strichradierer (E)")],
                    [LineIcon, "line", uiText("Linie")],
                    [ArrowUpRight, "arrow", uiText("Pfeil")],
                    [Frame, "frame", uiText("Rahmen (F)")],
                  ]
                : []),
            ].map(([Icon, value, label]: any) => (
              <button
                key={value}
                className={tool === value ? "active" : ""}
                title={label}
                aria-label={label}
                aria-pressed={tool === value}
                onClick={() => {
                  if (drag.current) finishDrag();
                  setTool(value);
                  if (value === "pen" || value === "eraser") setSelected([]);
                }}
              >
                <Icon size={22} />
              </button>
            ))}
            {writable && (
              <ActionMenu
                label={uiText("Besondere Inhalte")}
                icon={<Plus size={22} />}
                className="insert-menu special-menu"
              >
                <button
                  title={uiText("Kanban-Board mit Spalten; Notizen ordnen sich ein")}
                  disabled={clipboardBusy}
                  onClick={insertKanban}
                >
                  <Columns3 size={22} /> Kanban
                </button>
                <button
                  title={uiText("Tabelle mit Zeilen und Spalten; Bereiche aus Excel lassen sich einfügen")}
                  disabled={clipboardBusy}
                  onClick={insertTable}
                >
                  <Table2 size={22} /> {uiText("Tabelle")}
                </button>
                <button
                  title={uiText("Mindmap mit zentralem Thema; Tab fügt Unterthemen hinzu")}
                  disabled={clipboardBusy}
                  onClick={insertMindmap}
                >
                  <Network size={22} /> Mindmap
                </button>
                <button
                  title={uiText("Zeitleiste mit Tagen, Wochen oder Monaten; Notizen ordnen sich nach Datum ein")}
                  disabled={clipboardBusy}
                  onClick={insertTimeline}
                >
                  <CalendarRange size={22} /> {uiText("Zeitleiste")}
                </button>
              </ActionMenu>
            )}
          </div>
          {writable && (
            <div
              className="history-tools"
              role="toolbar"
              aria-label={uiText("Verlauf und Auswahl")}
            >
              <button
                aria-label={uiText("Rückgängig (Strg+Z)")}
                title={uiText("Rückgängig (Strg+Z)")}
                disabled={!history.current.undoStack.length}
                onClick={() => undo()}
              >
                <Undo2 size={19} />
              </button>
              <button
                aria-label={uiText("Wiederholen (Strg+Umschalt+Z)")}
                title={uiText("Wiederholen (Strg+Umschalt+Z)")}
                disabled={!history.current.redoStack.length}
                onClick={() => undo(true)}
              >
                <Redo2 size={19} />
              </button>
              <button
                ref={layersTrigger}
                aria-label={uiText("Ebenen und Objekte")}
                title={uiText("Ebenen und Objekte")}
                onClick={() => setPanel(panel === "objects" ? "" : "objects")}
              >
                <List size={19} />
              </button>
              <ActionMenu
                label={uiText("Werkzeugoptionen")}
                icon={<Settings2 size={19} />}
                className="toolbar-options"
              >
                {" "}
                <button
                  aria-label={uiText("Mehrfachauswahl")}
                  title={uiText("Mehrfachauswahl: Objekte antippen oder Auswahlrahmen ziehen")}
                  aria-pressed={multi}
                  onClick={() => {
                    setMulti(!multi);
                    setTool("select");
                  }}
                >
                  <Copy size={18} />
                </button>
                <button
                  aria-label={uiText("Magnetisch ausrichten")}
                  aria-pressed={snapping}
                  title={uiText("An Kanten und Mitten einrasten · Alt: ohne Einrasten oder Anker")}
                  onClick={() => {
                    setSnapping(!snapping);
                    setGuides([]);
                  }}
                >
                  <Magnet size={19} />
                </button>
                {constrainedTools.includes(tool) && (
                  <button
                    aria-label={
                      tool === "line" || tool === "arrow"
                        ? uiText("Winkel in 45°-Schritten")
                        : uiText("Quadratisch zeichnen")
                    }
                    title={
                      tool === "line" || tool === "arrow"
                        ? uiText("45°-Winkel ohne Anker · alternativ Umschalt halten")
                        : uiText("Quadrate und Kreise · alternativ Umschalt halten")
                    }
                    aria-pressed={proportionalDrawing}
                    onClick={() => setProportionalDrawing((value) => !value)}
                  >
                    {tool === "line" || tool === "arrow" ? "45°" : "1:1"}
                  </button>
                )}
                <button
                  aria-label={uiText("WiBo-Auswahl einfügen")}
                  title={uiText("Letzte in WiBo kopierte Auswahl einfügen")}
                  disabled={clipboardBusy}
                  onClick={() => {
                    const text = rememberedClipboard();
                    if (text) void pasteFromClipboard(text);
                    else
                      setError(
                        uiText("Zuerst Objekte in WiBo kopieren. Für die Systemzwischenablage Strg/Cmd+V verwenden."),
                      );
                  }}
                >
                  <ClipboardPaste size={19} />
                </button>
                {tool === "pen" && (
                  <button onClick={() => openContourFormat(true)}>
                    {uiText("Stift einstellen")}
                  </button>
                )}
                {tool === "pen" && (
                  <button
                    aria-label={uiText("Freihand glätten")}
                    aria-pressed={smoothPen}
                    title={uiText("Neue Freihandstriche glätten")}
                    onClick={() => setSmoothPen((value) => !value)}
                  >
                    {uiText("Glätten")}
                  </button>
                )}
              </ActionMenu>
            </div>
          )}
          <button
            className="voting-nav"
            disabled={board?.privacy.restricted}
            aria-label={uiText("Punktabstimmung")}
            onClick={() => setPanel(panel === "voting" ? "" : "voting")}
          >
            <Vote size={18} />
            <span>
              {voting.state.round?.status === "open"
                ? uiText("Abstimmung läuft")
                : uiText("Abstimmen")}
            </span>
          </button>
          <button
            className="comments-nav"
            disabled={board?.privacy.restricted}
            aria-label={uiText("Kommentare ({0} offen)", comments.state.threads.filter((t) => !t.resolved).length)}
            title={uiText("Kommentare")}
            onClick={() => setPanel(panel === "comments" ? "" : "comments")}
          >
            <MessageSquare size={18} />
          </button>
          <button
            className="frame-nav"
            aria-label={uiText("Rahmenübersicht")}
            disabled={board?.privacy.restricted}
            title={uiText("Rahmenübersicht")}
            onClick={() => setPanel(panel === "frames" ? "" : "frames")}
          >
            <Frame size={18} />
          </button>
          {!!selectedItems.length && writable && (
            <div
              className="properties selection-toolbar"
              role="group"
              aria-label={uiText("Auswahl bearbeiten")}
              key={selectedItems
                .map((item) => item.id)
                .sort()
                .join(":")}
            >
              {(selectedItems.some(canStyleText) ||
                (active && editable(active) && active.type !== "pen")) && (
                <ActionMenu
                  label={uiText("Text")}
                  icon={<Type size={19} />}
                  iconOnly
                  keepOpen
                  panelClassName={"selection-popover text-popover"}
                >
                  {selectedItems.some(canStyleText) && (
                    <QuickTextTools
                      items={selectedItems.filter(canStyleText)}
                      onApply={quickTextFormat}
                    />
                  )}
                  <div className="quick-text-row selection-text-actions">
                    {selectedItems.some(canStyleText) && (
                      <button
                        data-menu-close
                        disabled={selectedItems
                          .filter(canStyleText)
                          .some((item) => !editable(item))}
                        aria-label={uiText("Höhe an Text anpassen")}
                        title={uiText("Höhe an Text anpassen")}
                        onClick={fitSelectedText}
                      >
                        <AlignVerticalSpaceAround size={18} />
                      </button>
                    )}
                    {selectedItems.some(canStyleText) && (
                      <button
                        aria-label={uiText("Weitere Textoptionen")}
                        title={uiText("Weitere Textoptionen")}
                        data-menu-close
                        disabled={selectedItems
                          .filter(canStyleText)
                          .some((i) => !editable(i))}
                        onClick={() => {
                          if (
                            editText ||
                            mediaUploadKind ||
                            imageImport ||
                            pdfJob ||
                            noteImport ||
                            formatting ||
                            lineFormatting ||
                            contourFormatting ||
                            imageCropping ||
                            styleTransfer ||
                            gridLayout ||
                            linkEditing ||
                            textReplacing ||
                            commandsOpen ||
                            agendaEditing ||
                            geometryEdit ||
                            endpointEditing ||
                            scaling ||
                            pasting.current ||
                            uploadingImage ||
                            lockPending.current ||
                            drag.current
                          )
                            return;
                          setFormattingMode("text");
                          setFormatting(
                            selectedItems
                              .filter(canStyleText)
                              .map((i) => ({ ...i })),
                          );
                        }}
                      >
                        <Settings2 size={18} />
                      </button>
                    )}
                    {active && editable(active) && active.type !== "pen" && (
                      <button
                        data-menu-close
                        aria-label={
                          isConnector(active)
                            ? uiText("Beschriftung bearbeiten")
                            : active.type === "image"
                              ? uiText("Bildbeschreibung")
                              : active.type === "frame"
                                ? uiText("Rahmen benennen")
                                : uiText("Text bearbeiten")
                        }
                        title={uiText("Text bearbeiten")}
                        onClick={() => openText(active)}
                      >
                        <Pencil size={18} />
                      </button>
                    )}
                  </div>
                </ActionMenu>
              )}
              {active && isMedia(active) && selectedItems.length === 1 && (
                <ActionMenu
                  label={uiText("Playerdarstellung")}
                  icon={<PanelTop size={19} />}
                  iconOnly
                >
                  {playerModes().map(([mode, label]) => (
                    <button
                      key={mode}
                      aria-pressed={(active.playerMode || "window") === mode}
                      disabled={!editable(active)}
                      onClick={() =>
                        commit([
                          update(active, {
                            playerMode: mode,
                            ...playerSize(mode),
                          }),
                        ])
                      }
                    >
                      {mode === "bar" ? (
                        <RectangleHorizontal size={18} />
                      ) : mode === "window" ? (
                        <PanelTop size={18} />
                      ) : (
                        <MediaExpand size={18} />
                      )}
                      {label}
                    </button>
                  ))}
                </ActionMenu>
              )}
              {active?.type === "image" && selectedItems.length === 1 && (
                <button
                  aria-label={uiText("Bild zuschneiden")}
                  title={uiText("Bild zuschneiden")}
                  disabled={!editable(active)}
                  onClick={openImageCrop}
                >
                  <Crop size={19} />
                </button>
              )}
              {!selectedItems.every(isMedia) && (
                <ActionMenu
                  label={uiText("Farben und Gestaltung")}
                  icon={
                    <span className="selection-color-icon">
                      <Palette size={19} />
                      <i
                        style={{
                          background: selectionColor,
                        }}
                      />
                    </span>
                  }
                  iconOnly
                  keepOpen
                  panelClassName="selection-popover"
                >
                  <QuickAppearanceTools
                    items={selectedItems}
                    onColor={quickObjectColor}
                    onContour={quickContourFormat}
                  />
                  <div className="quick-text-row selection-text-actions">
                    {active &&
                      (canStyleText(active) || canStyleStroke(active)) && (
                        <button
                          data-menu-close
                          title={uiText("Gestaltung kopieren")}
                          aria-label={uiText("Gestaltung kopieren")}
                          onClick={copySelectionStyle}
                        >
                          <Copy size={18} />
                        </button>
                      )}
                    {copiedStyle && (
                      <button
                        data-menu-close
                        title={uiText("Gestaltung übertragen")}
                        aria-label={uiText("Gestaltung übertragen")}
                        onClick={openStyleTransfer}
                      >
                        <ClipboardPaste size={18} />
                      </button>
                    )}
                    {selectedItems.some(canStyleStroke) && (
                      <button
                        disabled={
                          !selectedItems.filter(canStyleStroke).every(editable)
                        }
                        data-menu-close
                        title={uiText("Weitere Konturoptionen")}
                        aria-label={uiText("Weitere Konturoptionen")}
                        onClick={() => openContourFormat()}
                      >
                        <Settings2 size={18} />
                      </button>
                    )}
                  </div>
                </ActionMenu>
              )}
              {
                <ActionMenu
                  label={uiText("Anordnen")}
                  icon={<AlignStartVertical size={19} />}
                  iconOnly
                  keepOpen
                  panelClassName={"selection-popover arrange-popover"}
                >
                  <QuickArrangeTools
                    items={scene.elements}
                    selected={selected}
                    stackDisabled={
                      selectedItems.some((item) => !editable(item)) ||
                      lockPending.current
                    }
                    onLayout={arrangeSelection}
                    onStack={quickStack}
                  />
                  <div className="quick-text-row selection-text-actions">
                    {selectedItems.length > 1 && (
                      <button
                        data-menu-close
                        title={uiText("Auswahl aufräumen")}
                        aria-label={uiText("Auswahl aufräumen")}
                        onClick={openGridLayout}
                      >
                        <LayoutGrid size={18} />
                      </button>
                    )}
                    {active && !isConnector(active) && (
                      <button
                        data-menu-close
                        title={uiText("Position und Größe")}
                        aria-label={uiText("Position und Größe")}
                        disabled={active.lock === "all"}
                        onClick={() => {
                          try {
                            assertQuickFormatting();
                            setGeometryEdit({ ...active });
                          } catch (e) {
                            setError((e as Error).message);
                          }
                        }}
                      >
                        <Settings2 size={18} />
                      </button>
                    )}
                    {(selectedItems.length > 1 ||
                      active?.type === "frame" ||
                      !!active?.groupPath?.length) && (
                      <button
                        data-menu-close
                        title={uiText("Auswahl skalieren")}
                        aria-label={uiText("Auswahl skalieren")}
                        onClick={() => {
                          try {
                            assertQuickFormatting();
                            setScaling(
                              scaleDraft(
                                sceneRef.current.elements,
                                selectedItems.map((i) => i.id),
                              ),
                            );
                          } catch (e) {
                            setError((e as Error).message);
                          }
                        }}
                      >
                        <Scaling size={18} />
                      </button>
                    )}
                  </div>
                </ActionMenu>
              }
              {selectedItems.some(isConnector) && (
                <ActionMenu
                  label={uiText("Verbindungen")}
                  icon={<ArrowUpRight size={19} />}
                  iconOnly
                  keepOpen
                  panelClassName="selection-popover"
                >
                  <QuickConnectionTools
                    items={selectedItems.filter(isConnector)}
                    onStyle={quickConnectionStyle}
                    onAction={quickConnectionAction}
                  />
                  <div className="quick-text-row selection-text-actions">
                    {active && isConnector(active) && (
                      <button
                        data-menu-close
                        title={uiText("Endpunkte bearbeiten")}
                        aria-label={uiText("Endpunkte bearbeiten")}
                        disabled={!editable(active)}
                        onClick={() => {
                          try {
                            assertQuickFormatting();
                            setEndpointEditing(
                              connectionDraft(
                                sceneRef.current.elements,
                                active,
                              ),
                            );
                          } catch (e) {
                            setError((e as Error).message);
                          }
                        }}
                      >
                        <Pencil size={18} />
                      </button>
                    )}
                    <button
                      data-menu-close
                      title={uiText("Weitere Linienoptionen")}
                      aria-label={uiText("Weitere Linienoptionen")}
                      disabled={
                        !selectedItems.filter(isConnector).every(editable)
                      }
                      onClick={() => {
                        try {
                          assertQuickFormatting();
                          setLineFormatting(
                            selectedItems
                              .filter(isConnector)
                              .map((item) => ({ ...item })),
                          );
                        } catch (e) {
                          setError((e as Error).message);
                        }
                      }}
                    >
                      <Settings2 size={18} />
                    </button>
                  </div>
                </ActionMenu>
              )}

              {selectedItems.length > 1 && (
                <button
                  aria-label={uiText("Gruppieren")}
                  title={uiText("Gruppieren")}
                  disabled={
                    selectedItems.length < 2 ||
                    selectedItems.some((i) => !editable(i))
                  }
                  onClick={() => {
                    const items = expandGroups(
                      sceneRef.current.elements,
                      selected,
                    );
                    if (items.some((i) => (i.groupPath?.length ?? 0) >= 16)) {
                      setError(uiText("Maximal 16 verschachtelte Gruppen."));
                      return;
                    }
                    commit(group(items));
                  }}
                >
                  <Group size={19} />
                </button>
              )}
              {selectedItems.some((item) => item.groupPath?.length) && (
                <button
                  aria-label={uiText("Gruppe auflösen")}
                  title={uiText("Gruppe auflösen")}
                  disabled={
                    !selectedItems.some((i) => i.groupPath?.length) ||
                    selectedItems.some((i) => !editable(i))
                  }
                  onClick={() =>
                    commit(
                      ungroup(
                        expandGroups(sceneRef.current.elements, selected),
                      ),
                    )
                  }
                >
                  <Ungroup size={19} />
                </button>
              )}
              <ActionMenu
                label={uiText("Sperre für Auswahl")}
                icon={
                  selectedItems.some(
                    (item) => item.lock && item.lock !== "none",
                  ) ? (
                    <LockKeyhole size={19} />
                  ) : (
                    <Unlock size={19} />
                  )
                }
                iconOnly
                panelClassName="selection-popover"
              >
                <LockOptions
                  items={selectedItems}
                  busy={lockPending.current}
                  onChange={(lock) => transformSelected({ lock })}
                />
              </ActionMenu>
              <span className="selection-divider" aria-hidden="true" />
              {selectedItems.length === 1 &&
                selectedItems[0].type === "frame" && (
                  <button
                    aria-label={uiText("Folie danach einfügen")}
                    title={uiText("Neue Folie rechts daneben; die übrigen Folien der Zeile rücken nach")}
                    onClick={() => insertSlide(selectedItems[0].id)}
                  >
                    <SquarePlus size={17} />
                  </button>
                )}
              <button
                aria-label={uiText("Duplizieren")}
                title={uiText("Duplizieren (Strg+D)")}
                onClick={copySelection}
              >
                <CopyPlus size={17} />
              </button>
              <button
                aria-label={uiText("Löschen")}
                title={uiText("Auswahl löschen")}
                disabled={selectedItems.some((item) => !editable(item))}
                onClick={() => {
                  transformSelected({ isDeleted: true });
                  setSelected([]);
                }}
              >
                <Trash2 size={17} />
              </button>
              {
                <ActionMenu
                  label={uiText("Mehr")}
                  icon={<Ellipsis size={19} />}
                  iconOnly
                  panelClassName="selection-popover"
                >
                  {" "}
                  <button
                    onClick={() => openTextReplace("selected")}
                    disabled={
                      !selectedItems.some((item) => item.type !== "pen")
                    }
                  >
                    {uiText("Suchen und Ersetzen")}
                  </button>{" "}
                  <button
                    aria-label={uiText("Auswahl kopieren")}
                    title={uiText("In WiBo kopieren · Strg/Cmd+C für Systemzwischenablage")}
                    disabled={clipboardBusy}
                    onClick={() => copyToClipboard()}
                  >
                    <Copy size={17} />
                  </button>
                  <button
                    aria-label={uiText("Auswahl ausschneiden")}
                    title={uiText("In WiBo ausschneiden · Strg/Cmd+X für Systemzwischenablage")}
                    disabled={clipboardBusy}
                    onClick={() => copyToClipboard(true)}
                  >
                    <Scissors size={17} />
                  </button>
                  {active && (
                    <button onClick={() => openElementLink(active)}>
                      {uiText("Link zu diesem Element")}
                    </button>
                  )}
                  {active?.type === "frame" && (
                    <button
                      disabled={!editable(active)}
                      onClick={() => openAgenda(active)}
                    >
                      {uiText("Ablauf planen")}
                    </button>
                  )}
                  {active && isMindmapNode(active) && writable && (
                    <button onClick={() => addMindmapTopic(active, "child")}>
                      {uiText("Unterthema hinzufügen (Tab)")}
                    </button>
                  )}
                  {active &&
                    isMindmapNode(active) &&
                    writable &&
                    sceneRef.current.elements.some(
                      (i) => !i.isDeleted && i.mindmapParent === active.id,
                    ) && (
                      <button onClick={() => toggleMindmapBranch(active)}>
                        {active.mindmapCollapsed
                          ? uiText("Ast ausklappen")
                          : uiText("Ast einklappen")}
                      </button>
                    )}
                  {active && isMindmapNode(active) && (
                    <button
                      onClick={() => {
                        const text = mindmapOutline(
                          sceneRef.current.elements,
                          active.id,
                        );
                        void navigator.clipboard
                          ?.writeText(text)
                          .then(() =>
                            setClipboardMessage(
                              uiText("Gliederung in die Zwischenablage kopiert."),
                            ),
                          )
                          .catch(() =>
                            setError(uiText("Die Zwischenablage ist nicht verfügbar.")),
                          );
                      }}
                    >
                      {uiText("Gliederung kopieren")}
                    </button>
                  )}
                  {active && active.mindmapParent && writable && (
                    <button onClick={() => addMindmapTopic(active, "sibling")}>
                      {uiText("Nachbarthema hinzufügen (Umschalt+Enter)")}
                    </button>
                  )}
                  {active?.type === "frame" && writable && !active.timeline && (
                    <button
                      disabled={!editable(active)}
                      onClick={() => setKanbanEditing(active)}
                    >
                      {isKanban(active)
                        ? uiText("Kanban-Spalten bearbeiten")
                        : uiText("Als Kanban nutzen")}
                    </button>
                  )}
                  {active?.type === "frame" &&
                    writable &&
                    !active.kanbanColumns && (
                      <button
                        disabled={!editable(active)}
                        onClick={() => setTimelineEditing(active)}
                      >
                        {active.timeline
                          ? uiText("Zeitleiste einstellen")
                          : uiText("Als Zeitleiste nutzen")}
                      </button>
                    )}
                  {active && (
                    <button
                      onClick={() => {
                        comments.begin(active.id);
                        setPanel("comments");
                      }}
                    >
                      {uiText("Kommentieren")}
                    </button>
                  )}
                  <button
                    title={uiText("Neuen Rahmen um die Auswahl legen")}
                    onClick={() => {
                      const items = withFrameContents(
                        sceneRef.current.elements,
                        expandGroups(sceneRef.current.elements, selected),
                      );
                      const frame = frameAround(
                        items,
                        sceneRef.current.elements,
                      );
                      commit([frame]);
                      setSelected([frame.id]);
                    }}
                  >
                    {uiText("Rahmen um Auswahl")}
                  </button>
                  {active?.type === "frame" && (
                    <button onClick={() => fit(active)}>{uiText("Rahmen anzeigen")}</button>
                  )}
                  {selectedItems.every(canChangeType) && (
                    <button
                      disabled={
                        selectedItems.length > 200 ||
                        selectedItems.some((item) => !editable(item))
                      }
                      onClick={openItemType}
                    >
                      {uiText("Objekttyp ändern")}
                    </button>
                  )}
                  {active && (
                    <button
                      disabled={!editable(active)}
                      onClick={() => openItemLink(active)}
                    >
                      {active.link ? uiText("Link bearbeiten") : uiText("Link hinzufügen")}
                    </button>
                  )}
                </ActionMenu>
              }
            </div>
          )}
          <FlowBar
            flow={workshopFlow}
            frames={flowFrames}
            description={
              scene.elements.find(
                (i) => i.id === workshopFlow.flow.frameId && !i.isDeleted,
              )?.frameDescription
            }
            canControl={workshopWritable}
            follow={flowFollow}
            onFollow={setFlowFollow}
            onLocate={(frameId) => {
              const frame = sceneRef.current.elements.find(
                (i) => i.id === frameId && !i.isDeleted,
              );
              if (frame) fit(frame);
            }}
            now={flowNow}
          />
          {!scene.elements.some((e) => !e.isDeleted) && (
            <div className="canvas-hint">
              <span className="eyebrow">{uiText("RAUM FÜR EURE IDEEN")}</span>
              <h2>{uiText("Hier beginnt etwas Gutes.")}</h2>
              <p>
                {writable
                  ? uiText("Wähle einen Notizzettel und tippe auf das Board.")
                  : uiText("Dieses Board ist noch leer.")}
              </p>
            </div>
          )}
          <div className="canvas-footer">
            <span>
              {constrainedTools.includes(tool)
                ? tool === "line" || tool === "arrow"
                  ? uiText("Ziehen: Linie · Umschalt: 45° ohne Anker · Alt: frei · Esc: abbrechen")
                  : uiText("Ziehen: Form · Umschalt: quadratisch · Alt: ohne Einrasten · Esc: abbrechen")
                : tool === "pen"
                  ? uiText("Ziehen: Freihand · P: Stift · V: Auswahl · Esc: abbrechen")
                  : tool === "eraser"
                    ? uiText("Ganze Freihandstriche radieren · Loslassen: übernehmen · Esc: abbrechen")
                    : uiText("Ziehen: Auswahl · H: Verschieben · Umschalt: Mehrfachauswahl")}
            </span>
            <div className="zoom">
              {cameraBackCount > 0 && (
                <button
                  aria-label={uiText("Zur vorherigen Ansicht")}
                  title={uiText("Zur vorherigen Ansicht")}
                  disabled={editorModalBusy}
                  onClick={previousView}
                >
                  <CornerUpLeft size={17} />
                </button>
              )}
              <button
                aria-label={uiText("Schnellaktionen")}
                title={uiText("Schnellaktionen (Strg/Cmd+K)")}
                onClick={openCommands}
              >
                <Command size={17} />
              </button>
              <button
                ref={searchTrigger}
                aria-label={uiText("Board durchsuchen")}
                title={uiText("Board durchsuchen und Übersichtskarte (Strg+F)")}
                aria-expanded={panel === "navigate"}
                onClick={() =>
                  panel === "navigate" ? closeNavigator() : openNavigator()
                }
              >
                <Search size={17} />
              </button>
              <button
                aria-label={uiText("Verkleinern")}
                onClick={() =>
                  setView(zoomCamera(view, canvasSize, view.z / 1.2))
                }
              >
                <Minus size={16} />
              </button>
              <span>{Math.round(view.z * 100)} %</span>
              <button
                aria-label={uiText("Vergrößern")}
                onClick={() =>
                  setView(zoomCamera(view, canvasSize, view.z * 1.2))
                }
              >
                <Plus size={16} />
              </button>
              <button aria-label={uiText("Alle Objekte anzeigen")} onClick={() => fit()}>
                <Maximize size={17} />
              </button>
            </div>
          </div>
          {searchItem && !panel && (
            <ResultControls
              index={searchIndex}
              total={searchResults.length}
              onStep={stepResult}
              onOpen={openNavigator}
              onClose={() => {
                setSearchActive(undefined);
                searchTrigger.current?.focus();
              }}
            />
          )}
        </main>
        {cellEdit &&
          (() => {
            const table = scene.elements.find(
              (i) => i.id === cellEdit.id && !i.isDeleted,
            );
            const rect = svg.current?.getBoundingClientRect();
            if (!table || !rect) return null;
            const fractions = columnFractions(table);
            const rows = table.tableCells?.length || 1;
            const left =
              table.x +
              fractions
                .slice(0, cellEdit.column)
                .reduce((sum, f) => sum + f * table.width, 0);
            const h = table.height / rows;
            const columns = fractions.length;
            return (
              <textarea
                className="table-cell-editor"
                autoFocus
                aria-label={uiText("Zeile {0}, Spalte {1}", cellEdit.row + 1, cellEdit.column + 1)}
                maxLength={1000}
                value={cellEdit.value}
                style={{
                  left: rect.left + view.x + left * view.z,
                  top:
                    rect.top + view.y + (table.y + cellEdit.row * h) * view.z,
                  width: Math.max(
                    60,
                    fractions[cellEdit.column] * table.width * view.z,
                  ),
                  height: Math.max(30, h * view.z),
                  fontSize: Math.max(12, 14 * view.z),
                }}
                onChange={(e) =>
                  setCellEdit({ ...cellEdit, value: e.target.value })
                }
                onBlur={() => commitCell()}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  const { row, column } = cellEdit;
                  if (e.key === "Escape") {
                    e.preventDefault();
                    setCellEdit(undefined);
                  } else if (e.key === "Tab") {
                    e.preventDefault();
                    const index =
                      row * columns + column + (e.shiftKey ? -1 : 1);
                    commitCell(
                      index >= 0 && index < rows * columns
                        ? {
                            row: Math.floor(index / columns),
                            column: index % columns,
                          }
                        : undefined,
                    );
                  } else if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    commitCell({ row: row + 1, column });
                  }
                }}
              />
            );
          })()}
        {editText && (
          <div
            className="inline-edit"
            style={{
              left: Math.max(
                8,
                Math.min(window.innerWidth - 300, view.x + editText.x * view.z),
              ),
              top: textEditorTop,
              maxHeight: `calc(100dvh - ${textEditorTop + 12}px)`,
            }}
            role="dialog"
            aria-modal="false"
            aria-label={
              isConnector(editText)
                ? uiText("Beschriftung bearbeiten")
                : uiText("Text bearbeiten")
            }
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Escape") setEditText(undefined);
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") saveText();
            }}
          >
            {canRichText(editText) ? (
              <RichTextEditor
                key={editText.id}
                item={editText}
                inputRef={richTextInput}
                onChange={(text, richText) => {
                  setEditText((current) =>
                    current ? { ...current, text, richText } : current,
                  );
                  setTextEditError("");
                }}
              />
            ) : (
              <label>
                {uiText("Text")}
                <textarea
                  ref={textEditorInput}
                  autoFocus
                  maxLength={5000}
                  rows={5}
                  value={editText.text}
                  onChange={(e) => {
                    setEditText({ ...editText, text: e.target.value });
                    setTextEditError("");
                  }}
                />
              </label>
            )}
            {isConnector(editText) && (
              <small>
                {uiText("Auf der Linie: bis zu drei Zeilen, längere Texte mit … . Der vollständige Text bleibt hier erhalten.")}
              </small>
            )}
            {canStyleText(editText) && (
              <>
                <label className="text-fit-option">
                  <input
                    type="checkbox"
                    checked={fitTextOnSave}
                    onChange={(e) => {
                      setFitTextOnSave(e.target.checked);
                      setTextEditError("");
                    }}
                  />
                  {uiText("Höhe an Text anpassen")}
                </label>
                {fitTextOnSave && (
                  <small>
                    {uiText("Breite und obere Kante bleiben erhalten. Die Höhe wird beim Übernehmen einmalig angepasst.")}
                  </small>
                )}
              </>
            )}
            {textEditError && (
              <p role="alert" className="error">
                {textEditError}
              </p>
            )}
            <small>{uiText("Strg+Enter: übernehmen · Esc: abbrechen")}</small>
            <div className="actions">
              <button onClick={() => setEditText(undefined)}>{uiText("Abbrechen")}</button>
              <button className="primary" onClick={saveText}>
                {uiText("Übernehmen")}
              </button>
            </div>
          </div>
        )}
        {panel &&
          (!board?.privacy.restricted ||
            ["people", "navigate", "objects"].includes(panel)) && (
            <aside
              ref={workshopDrawer}
              className="drawer"
              onKeyDown={(e) => {
                if (panel === "navigate") {
                  e.stopPropagation();
                  if (e.key === "Escape") closeNavigator();
                } else if (panel === "people" || panel === "timer") {
                  // Panel controls must not move/delete board objects behind them.
                  e.stopPropagation();
                  if (
                    e.key === "Escape" &&
                    !e.defaultPrevented &&
                    !(e.target as HTMLElement).closest('[role="dialog"]')
                  ) {
                    e.preventDefault();
                    closeWorkshopPanel();
                  }
                }
              }}
              onCopy={(e) => {
                if (panel === "people" || panel === "timer")
                  e.stopPropagation();
              }}
              onCut={(e) => {
                if (panel === "people" || panel === "timer")
                  e.stopPropagation();
              }}
              onPaste={(e) => {
                if (panel === "people" || panel === "timer")
                  e.stopPropagation();
              }}
              aria-label={
                panel === "versions"
                  ? uiText("Gespeicherte Stände")
                  : panel === "navigate"
                    ? uiText("Board durchsuchen")
                    : panel === "voting"
                      ? uiText("Punktabstimmung")
                      : panel === "comments"
                        ? uiText("Kommentare")
                        : panel === "timer"
                          ? uiText("Workshop-Timer")
                          : panel === "people"
                            ? uiText("Teilnehmer")
                            : panel === "export"
                              ? "Export"
                              : panel === "frames"
                                ? uiText("Rahmenübersicht")
                                : panel === "objects"
                                  ? uiText("Objektliste")
                                  : panel === "files"
                                    ? uiText("Dateien")
                                    : uiText("Einladungen")
              }
            >
              <div className="section-heading">
                <h2>
                  {panel === "versions"
                    ? uiText("Gespeicherte Stände")
                    : panel === "navigate"
                      ? uiText("Board durchsuchen")
                      : panel === "voting"
                        ? uiText("Punktabstimmung")
                        : panel === "comments"
                          ? uiText("Kommentare")
                          : panel === "timer"
                            ? uiText("Workshop-Timer")
                            : panel === "people"
                              ? uiText("Teilnehmer")
                              : panel === "export"
                                ? "Export"
                                : panel === "frames"
                                  ? uiText("Rahmenübersicht")
                                  : panel === "objects"
                                    ? uiText("Objektliste")
                                    : panel === "files"
                                      ? uiText("Dateien")
                                      : uiText("Freigaben und Rechte")}
                </h2>
                <button
                  aria-label={uiText("Schließen")}
                  title={
                    ["navigate", "people", "timer"].includes(panel)
                      ? uiText("Schließen (Esc)")
                      : uiText("Schließen")
                  }
                  onClick={() =>
                    panel === "navigate"
                      ? closeNavigator()
                      : panel === "people" || panel === "timer"
                        ? closeWorkshopPanel()
                        : setPanel("")
                  }
                >
                  ×
                </button>
              </div>
              {panel === "versions" ? (
                <Suspense
                  fallback={
                    <p role="status">{uiText("Gespeicherte Stände werden geladen …")}</p>
                  }
                >
                  <BoardVersions
                    boardId={id}
                    boardTitle={board?.title || "Board"}
                    writable={writable}
                    owner={board?.role === "owner"}
                    canCopy={writable && !!board?.canCreateBoards}
                    reloadToken={versionTick}
                    beforeSave={async () => {
                      if (
                        editText ||
                        mediaUploadKind ||
                        imageImport ||
                        pdfJob ||
                        noteImport ||
                        formatting ||
                        lineFormatting ||
                        contourFormatting ||
                        imageCropping ||
                        styleTransfer ||
                        gridLayout ||
                        linkEditing ||
                        textReplacing ||
                        commandsOpen ||
                        agendaEditing ||
                        geometryEdit ||
                        endpointEditing ||
                        scaling ||
                        drag.current ||
                        pasting.current ||
                        uploadingImage ||
                        saving.current ||
                        lockPending.current
                      )
                        throw new Error(
                          uiText("Bitte zuerst die laufende Bearbeitung und Speicherung abschließen."),
                        );
                      if (dirty.current) {
                        const ok = await flush();
                        if (!ok || dirty.current)
                          throw new Error(
                            uiText("Die Änderungen sind noch nicht vollständig gespeichert. Bitte den Speicherstatus prüfen."),
                          );
                      }
                    }}
                    onOpen={async (next) => {
                      const blocker = boardExitBlockers(readExitState())[0];
                      if (blocker) throw new Error(blocker.message);
                      if (
                        dirty.current ||
                        saving.current ||
                        editText ||
                        mediaUploadKind ||
                        imageImport ||
                        pdfJob ||
                        noteImport ||
                        formatting ||
                        lineFormatting ||
                        contourFormatting ||
                        imageCropping ||
                        styleTransfer ||
                        gridLayout ||
                        linkEditing ||
                        textReplacing ||
                        commandsOpen ||
                        agendaEditing ||
                        geometryEdit ||
                        endpointEditing ||
                        scaling ||
                        pasting.current ||
                        uploadingImage ||
                        comments.busy ||
                        comments.hasDrafts
                      )
                        throw new Error(
                          uiText("Bitte offene Bearbeitungen und Kommentarentwürfe zuerst abschließen."),
                        );
                      onOpen(next);
                    }}
                  />
                </Suspense>
              ) : panel === "navigate" ? (
                <>
                  {writable && (
                    <button
                      className="replace-text-trigger"
                      onClick={() => openTextReplace("all")}
                    >
                      {uiText("Suchen und Ersetzen")}
                    </button>
                  )}
                  <BoardNavigator
                    items={scene.elements}
                    results={searchResults}
                    query={searchQuery}
                    kind={searchKind}
                    activeId={searchActive}
                    view={view}
                    size={canvasSize}
                    onQuery={setSearchQuery}
                    onKind={setSearchKind}
                    onLocate={locateResult}
                    onStep={stepResult}
                    onCenter={(point) =>
                      jumpView(centerCamera(point, viewRef.current, canvasSize))
                    }
                    onFit={() => {
                      fit();
                      closeNavigator();
                    }}
                    onClose={closeNavigator}
                  />
                </>
              ) : panel === "voting" ? (
                <Suspense
                  fallback={
                    <p role="status">{uiText("Punktabstimmung wird geöffnet …")}</p>
                  }
                >
                  <VotingPanel
                    boardTitle={board?.title || "Board"}
                    voting={voting}
                    items={scene.elements}
                    selected={selectedItems}
                    writable={workshopWritable}
                    connected={count > 0}
                    onLocate={(item) => {
                      setSelected([item.id]);
                      fit(item);
                      setPanel("");
                    }}
                  />
                </Suspense>
              ) : panel === "comments" ? (
                <CommentPanel
                  signedIn={!!board?.currentAccountId}
                  title={board?.title || "Board"}
                  comments={comments}
                  items={scene.elements}
                  selected={active}
                  writable={commentable}
                  canResolve={workshopWritable}
                  connected={count > 0}
                  onLocate={(item) => {
                    setSelected([item.id]);
                    fit(item);
                    setPanel("");
                  }}
                />
              ) : panel === "timer" ? (
                <TimerPanel
                  timer={workshopTimer}
                  writable={workshopWritable}
                  connected={count > 0}
                  preset={timerPreset}
                  onClearPreset={() => setTimerPreset(undefined)}
                />
              ) : panel === "people" ? (
                <>
                  {sharingControls}
                  <Participants
                    view={participantView}
                    onView={setParticipantView}
                    peers={presence.peers}
                    self={presence.self}
                    onFollow={beginFollowing}
                    hideCursors={presence.hideCursors}
                    onHideCursors={presence.setHideCursors}
                    onLocate={(peerId) => {
                      const point = participantPoint(
                        presence.peers.find((peer) => peer.id === peerId),
                      );
                      if (!point || !canvasSize.width || !canvasSize.height)
                        return false;
                      jumpView(
                        centerCamera(point, viewRef.current, canvasSize),
                      );
                      setPanel("");
                      peopleTrigger.current?.focus();
                      return true;
                    }}
                  />
                </>
              ) : panel === "export" ? (
                <Suspense fallback={<p role="status">{uiText("Export wird geladen …")}</p>}>
                  <BoardExport
                    scene={scene}
                    selected={selected}
                    boardId={id}
                    title={board?.title || "Board"}
                    connected={count > 0}
                    canArchive={!!board?.currentAccountId && rights.files}
                  />
                </Suspense>
              ) : panel === "frames" ? (
                <AgendaPanel
                  items={scene.elements}
                  title={board?.title || "Board"}
                  startTime={workshopFlow.flow.startTime ?? ""}
                  startDate={workshopFlow.flow.startDate ?? ""}
                  onSchedule={(date, time) =>
                    void workshopFlow.command({
                      action: "schedule",
                      startDate: time && date ? date : null,
                      startTime: time || null,
                    })
                  }
                  flow={workshopFlow}
                  writable={writable}
                  canControl={workshopWritable}
                  busy={lockPending.current}
                  onLocate={(frame) => {
                    fit(frame);
                    setSelected([frame.id]);
                    setPanel("");
                  }}
                  onOrder={reorderFrame}
                  onSortByPosition={sortFrames}
                  onEdit={openAgenda}
                  onTimer={prepareAgendaTimer}
                  onPresent={startPresentation}
                />
              ) : panel === "objects" ? (
                <Layers
                  items={scene.elements}
                  selected={selected}
                  multiple={multi}
                  onMultipleChange={setMulti}
                  writable={writable}
                  orderingDisabled={lockPending.current}
                  onArrange={arrange}
                  onClose={() => {
                    setPanel("");
                    layersTrigger.current?.focus();
                  }}
                  onLock={(item, lock) => alter(item, { lock })}
                  onLink={openElementLink}
                  onSelect={(ids, additive) => {
                    setTool("select");
                    setSelected((current) =>
                      selectLayers(
                        sceneRef.current.elements,
                        current,
                        ids,
                        additive,
                      ),
                    );
                  }}
                  onFocus={(item) => {
                    setTool("select");
                    setSelected([item.id]);
                    setPanel("");
                    fit(item);
                    requestAnimationFrame(() =>
                      svg.current
                        ?.querySelector<SVGGElement>(
                          `[data-item="${CSS.escape(item.id)}"]`,
                        )
                        ?.focus(),
                    );
                  }}
                />
              ) : panel === "files" ? (
                <FilePanel
                  boardId={id}
                  items={scene.elements}
                  writable={filesWritable}
                  canPlace={writable}
                  reloadToken={filesTick}
                  reviewRequest={fileReviewRequest}
                  reviewKind={fileReviewKind}
                  view={fileLibraryView}
                  onViewChange={setFileLibraryView}
                  renameDraft={fileRenameDraft}
                  onRenameDraftChange={setFileRenameDraft}
                  onPlaceMedia={placeMedia}
                  onPlace={placeImage}
                  onPlaceMany={placeImages}
                  onLocate={(assetId) => {
                    const objects = fileObjects(
                      sceneRef.current.elements,
                      assetId,
                    );
                    if (!objects.length) {
                      setError(
                        uiText("Dieses Bild wird nicht mehr auf dem Board verwendet."),
                      );
                      return;
                    }
                    setTool("select");
                    setSelected(objects.map((item) => item.id));
                    setSearchActive(undefined);
                    setPanel("");
                    fit({ ...objects[0], ...bounds(objects) });
                    requestAnimationFrame(() =>
                      svg.current
                        ?.querySelector<SVGGElement>(
                          `[data-item="${CSS.escape(objects[0].id)}"]`,
                        )
                        ?.focus(),
                    );
                  }}
                  onPdf={(file, originalId) =>
                    openPdf(file, undefined, originalId)
                  }
                  onBusyChange={changeFileOperations}
                />
              ) : board?.role === "owner" ? (
                <Suspense
                  fallback={<p role="status">{uiText("Gastfreigaben werden geladen …")}</p>}
                >
                  <GuestLinks boardId={id} reloadToken={inviteTick} />
                </Suspense>
              ) : (
                <p>{uiText("Gastlinks können nur von Team-Besitzern verwaltet werden.")}</p>
              )}
            </aside>
          )}
        {!following && !presentation && (
          <div className="board-timer-display">{timerDisplay}</div>
        )}
        {!following && !presentation && (
          <div className="board-reactions">{reactionControls}</div>
        )}
        {sharing && !following && !presentation && (
          <div className="sharing-indicator" role="status">
            <span>{uiText("Deine Ansicht wird geteilt")}</span>
            <button onClick={() => setSharing(false)}>{uiText("Teilen beenden")}</button>
          </div>
        )}
        {autoFollow && !following && !presentation && (
          <div className="follow-invitation" role="status">
            <span>
              {uiText("Du folgst automatisch, sobald die Präsentation geteilt wird.")}
            </span>
            <button
              aria-label={uiText("Automatisches Folgen abbrechen")}
              onClick={() => {
                setAutoFollow(false);
                window.history.replaceState(
                  window.history.state,
                  "",
                  withoutFollowParam(location.href),
                );
              }}
            >
              {uiText("Abbrechen")}
            </button>
          </div>
        )}
        {invitation && !following && !presentation && (
          <div className="follow-invitation" role="status">
            <span>
              <strong>{invitation.name}</strong> {uiText("lädt dich ein, der Ansicht zu folgen.")}
            </span>
            <button
              className="primary"
              onClick={() => beginFollowing(invitation.id)}
            >
              {uiText("Ansicht folgen")}
            </button>
            <button
              aria-label={uiText("Einladung zur Ansicht schließen")}
              onClick={() =>
                setDismissedInvites((ids) => [
                  ...ids.slice(-49),
                  invitation.invitation!.id,
                ])
              }
            >
              {uiText("Später")}
            </button>
          </div>
        )}
      </div>
      {following && (
        <FollowView
          peer={presence.peers.find((p) => p.id === following)}
          scene={scene}
          boardId={id}
          onClose={finishFollowing}
          timerDisplay={timerDisplay}
          reactionControls={reactionControls}
        />
      )}
      {presentation && (
        <Presenter
          scene={scene}
          boardId={id}
          startId={presentation}
          startTime={workshopFlow.flow.startTime ?? ""}
          onFrameChange={setPresentation}
          onStageChange={setStageShare}
          sharingControls={sharingControls}
          sharing={sharing}
          onShare={setSharing}
          canShare={workshopWritable}
          canCreateGuestLink={board?.role === "owner"}
          timer={workshopTimer}
          timerWritable={workshopWritable}
          connected={count > 0}
          reactionControls={reactionControls}
          onClose={finishPresentation}
        />
      )}
    </FeatureRecoveryContext.Provider>
  );
}
