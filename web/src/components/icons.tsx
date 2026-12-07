import type { ReactNode } from "react";

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export const UndoIcon = () => (
  <Icon><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></Icon>
);
export const RedoIcon = () => (
  <Icon><path d="m15 14 5-5-5-5" /><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" /></Icon>
);
export const TrashIcon = () => (
  <Icon><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" /></Icon>
);
export const EraserIcon = () => (
  <Icon><path d="m7 21-4.3-4.3a1 1 0 0 1 0-1.4l10-10a1 1 0 0 1 1.4 0l5.6 5.6a1 1 0 0 1 0 1.4L11 21" /><path d="M22 21H7" /><path d="m5 11 9 9" /></Icon>
);
export const PagesIcon = () => (
  <Icon><rect x="8" y="3" width="13" height="16" rx="2" /><path d="M16 21H5a2 2 0 0 1-2-2V7" /></Icon>
);
export const SettingsIcon = () => (
  <Icon><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></Icon>
);
export const PlusIcon = () => (
  <Icon><path d="M12 5v14M5 12h14" /></Icon>
);
export const CloseIcon = () => (
  <Icon><path d="M18 6 6 18M6 6l12 12" /></Icon>
);
export const CopyIcon = () => (
  <Icon><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></Icon>
);
export const DownloadIcon = () => (
  <Icon><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" /></Icon>
);
export const RefreshIcon = () => (
  <Icon><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></Icon>
);
export const CheckIcon = () => (
  <Icon><path d="m5 12 5 5 9-10" /></Icon>
);
export const ExpandIcon = () => (
  <Icon><path d="m7 10 5 5 5-5" /></Icon>
);
export const SparkleIcon = () => (
  <Icon><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" /><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" /></Icon>
);
export const ArticleIcon = () => (
  <Icon><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" /></Icon>
);
export const BallpointIcon = () => (
  <Icon><path d="M15.5 3.5a2.1 2.1 0 0 1 3 3L8 17l-4 1 1-4z" /><path d="M13.5 5.5l3 3" /></Icon>
);
export const HighlighterIcon = () => (
  <Icon><path d="m9 11 6-6 4 4-6 6" /><path d="M9 11 6 14l1.5 1.5L5 18h4l1.5-1.5L12 18l3-3" /><path d="M3 21h18" /></Icon>
);
export const FountainPenIcon = () => (
  <Icon><path d="M15 3l6 6-3 3-6-6z" /><path d="M12 6 5.5 9.5 3 21l11.5-2.5L18 12" /><path d="M3 21l6.3-6.3" /><circle cx="11" cy="13" r="1.6" /></Icon>
);
export const ImagesIcon = () => (
  <Icon><rect x="3" y="5" width="14" height="14" rx="2" /><path d="M7 3h12a2 2 0 0 1 2 2v12" /><path d="m3 16 4-4 4 4 2-2 4 4" /><circle cx="12.5" cy="9.5" r="1.3" /></Icon>
);
export const AddPhotoIcon = () => (
  <Icon><path d="M12 5v14M5 12h14" /></Icon>
);
export const DeleteIcon = () => (
  <Icon><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6M14 11v6" /></Icon>
);
export const EditIcon = () => (
  <Icon><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="m13.5 6.5 4 4" /></Icon>
);
export const CutIcon = () => (
  <Icon><circle cx="6" cy="18" r="3" /><circle cx="18" cy="18" r="3" /><path d="M8.1 16.1 16 4M15.9 16.1 8 4" /></Icon>
);
export const DuplicateIcon = () => (
  <Icon><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M4 16V6a2 2 0 0 1 2-2h10" /><path d="M14 11v6M11 14h6" /></Icon>
);
export const StockIcon = () => (
  <Icon><path d="M6 3h12v18l-6-4-6 4z" /><path d="M12 7v6M9 10h6" /></Icon>
);
export const PasteIcon = () => (
  <Icon><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4V3h6v1" /><path d="M9 11h6M9 15h4" /></Icon>
);
export const HandwritingIcon = () => (
  <Icon><path d="M3 17c3-6 5-9 6-8s-2 7 0 7 3-5 5-5 1 4 3 4 2-2 4-3" /><path d="M3 21h18" /></Icon>
);
export const FitIcon = () => (
  <Icon><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></Icon>
);
export const LassoIcon = () => (
  <Icon><path d="M7 17.5C4.6 16.3 3 14.3 3 12c0-4.4 4-8 9-8s9 3.6 9 8-4 8-9 8c-1 0-2-.1-2.9-.4" strokeDasharray="3 2.5" /><circle cx="8" cy="19" r="2" /><path d="M8 21v2" /></Icon>
);
export const HistoryIcon = () => (
  <Icon><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /><path d="M12 7v5l3 2" /></Icon>
);
export const ShareIcon = () => (
  <Icon><path d="M12 3v12" /><path d="m8 7 4-4 4 4" /><path d="M6 11H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-1" /></Icon>
);
export const InstructionsIcon = () => (
  <Icon><path d="M4 5h16" /><path d="M4 10h10" /><path d="M4 15h7" /><path d="m14 19 6-6 2 2-6 6h-2z" /></Icon>
);
export const CropIcon = () => (
  <Icon><path d="M6 2v14a2 2 0 0 0 2 2h14" /><path d="M18 22V8a2 2 0 0 0-2-2H2" /></Icon>
);
export const PromptIcon = () => (
  <Icon><path d="M4 4h16v12H8l-4 4z" /><path d="M8 9h8" /><path d="M8 12h5" /></Icon>
);
