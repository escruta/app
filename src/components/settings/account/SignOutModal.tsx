import { ConfirmDialog } from "@/components/ui";

interface SignOutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function SignOutModal({ isOpen, onClose, onConfirm }: SignOutModalProps) {
  return (
    <ConfirmDialog
      isOpen={isOpen}
      onClose={onClose}
      onConfirm={onConfirm}
      title="Sign out"
      description="Are you sure you want to sign out? You will need to sign in again to access your notebooks."
      confirmLabel="Sign out"
    />
  );
}
