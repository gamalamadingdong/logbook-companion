import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button } from './Button';
import { Modal } from './Modal';

interface EditorDialogProps {
  title: string;
  children: ReactNode;
  onCancel: () => void;
  onSave: () => void | Promise<void>;
  submitLabel: string;
  disabled?: boolean;
  saving?: boolean;
  size?: 'md' | 'lg' | 'full';
  variant?: 'primary' | 'coaching';
  /** Editors with independent controls or nested submit actions manage Enter themselves. */
  standaloneControls?: boolean;
  trackButtonEdits?: boolean;
  summary?: ReactNode;
  dirty?: boolean;
  saved?: boolean;
}

export function EditorDialog({
  title, children, onCancel, onSave, submitLabel, disabled, saving, size,
  variant = 'coaching', standaloneControls, trackButtonEdits, summary, dirty, saved,
}: EditorDialogProps) {
  const id = useId();
  const changed = useRef(false);
  const [pending, setPending] = useState(false);
  const busy = pending || saving;
  useEffect(() => {
    if (saved) changed.current = false;
  }, [saved]);
  const dismiss = () => {
    if (busy) return;
    if ((dirty || changed.current) && !window.confirm('Discard unsaved changes?')) return;
    onCancel();
  };
  const submit = async () => {
    if (busy || disabled) return;
    setPending(true);
    try {
      await onSave();
    } finally {
      setPending(false);
    }
  };

  const fields = (
    <fieldset data-editor-dialog disabled={busy} className="min-w-0 space-y-4"
      onChangeCapture={() => { changed.current = true; }}
      onClickCapture={event => {
        if (trackButtonEdits && event.target instanceof Element && event.target.closest('button')) changed.current = true;
      }}>
      {children}
    </fieldset>
  );
  return (
    <Modal open title={title} size={size} onClose={dismiss} placement="mobile-sheet" className="!bg-surface-page"
      fitVisualViewport closeOnBackdrop={false} bodyClassName="overscroll-contain"
      footer={
        <div className="w-full space-y-2">
          {summary}
          <div className="flex justify-end gap-3">
            <Button variant="secondary" type="button" className="min-h-11" disabled={busy} onClick={dismiss}>Cancel</Button>
            <Button variant={variant} className="min-h-11" loading={busy} disabled={disabled}
              type={standaloneControls ? 'button' : 'submit'}
              form={standaloneControls ? undefined : id}
              onClick={standaloneControls ? submit : undefined}>
              {submitLabel}
            </Button>
          </div>
        </div>
      }>
      {standaloneControls ? fields : (
        <form id={id} onSubmit={event => { event.preventDefault(); void submit(); }}>{fields}</form>
      )}
    </Modal>
  );
}
