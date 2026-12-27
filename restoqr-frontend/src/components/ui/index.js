// The UI kit (docs/03 §7). Import from 'components/ui' so every screen shares the same states.
export { cx } from './cx.js';
export { default as Button } from './Button.jsx';
export { buttonClass } from './buttonClass.js';
export { Input, Textarea, Select, FieldShell } from './Field.jsx';
export { default as Card } from './Card.jsx';
export { default as StatusChip } from './StatusChip.jsx';
export { default as Tabs, TabPanel } from './Tabs.jsx';
export { tabId, panelId } from './tabIds.js';
export { default as Switch } from './Switch.jsx';
export { default as Stepper } from './Stepper.jsx';
export { default as Sheet, ConfirmDialog } from './Sheet.jsx';
export { ToastViewport } from './Toast.jsx';
export { toast, useToastStore } from './toastStore.js';
export { default as Banner } from './Banner.jsx';
export { default as Skeleton, SkeletonList, LoadingStatus } from './Skeleton.jsx';
export { default as EmptyState } from './EmptyState.jsx';
export { default as DataTable } from './DataTable.jsx';
export { default as Money } from './Money.jsx';
export { default as Spinner } from './Spinner.jsx';
export { default as ThemeToggle } from './ThemeToggle.jsx';

// Visual-refresh primitives (03 §7.15). Each one is its own module, so a screen that does not import it does not ship it.
export { default as Badge } from './Badge.jsx';
export { default as IconTile } from './IconTile.jsx';
export { default as StatCard } from './StatCard.jsx';
export { default as SectionHeader } from './SectionHeader.jsx';
export { default as Chip, ChipRow } from './Chip.jsx';
export { default as Avatar, Initials } from './Avatar.jsx';
export { initialsOf } from './initials.js';
export { default as PriceTag } from './PriceTag.jsx';
export { default as WhatsAppIcon } from './WhatsAppIcon.jsx';
export { default as Illustration } from './Illustration.jsx';
export { default as Icon3D } from './Icon3D.jsx';
export { TONES, TONE_NAMES } from './tones.js';
