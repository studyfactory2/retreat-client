import { useEffect, useId, useRef, useState, type ComponentType } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../../shared/ui/Button/Button';
import '../styles/guide-pdf-viewer.css';

type Props = {
  filename: string;
  blob: Blob | null;
  error: string | null;
  returnFocus: HTMLElement | null;
  onClose: () => void;
  onRetry: () => void;
};

export function GuidePdfViewer({
  filename,
  blob,
  error,
  returnFocus,
  onClose,
  onRetry,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [Reader, setReader] = useState<ComponentType<{ blob: Blob }> | null>(
    null,
  );
  const [readerError, setReaderError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let disposed = false;
    void import('./GuidePdfReader')
      .then((module) => {
        if (!disposed) setReader(() => module.GuidePdfReader);
      })
      .catch(() => {
        if (!disposed) setReaderError(true);
      });
    return () => {
      disposed = true;
    };
  }, [attempt]);
  useEffect(() => {
    const element = dialog.current;
    const overflow = document.body.style.overflow;
    element?.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      element?.close();
      document.body.style.overflow = overflow;
      // Wait for the opener's loading/disabled state to be cleared on close.
      requestAnimationFrame(() => {
        if (
          returnFocus?.isConnected &&
          !document.querySelector('.guide-pdf-viewer[open]')
        ) {
          returnFocus.focus({ preventScroll: true });
        }
      });
    };
  }, [returnFocus]);

  return createPortal(
    <dialog
      ref={dialog}
      className="guide-pdf-viewer"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      onKeyDown={(event) => {
        // React portal events otherwise reach the admin's underlying preview.
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
        if (event.key === 'Tab') {
          const controls = [
            ...event.currentTarget.querySelectorAll<HTMLElement>(
              'button:not(:disabled), [href], [tabindex="0"]',
            ),
          ].filter((element) => element.getClientRects().length > 0);
          const first = controls[0];
          const last = controls.at(-1);
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
          }
        }
      }}
    >
      <header className="guide-pdf-viewer__header">
        <div>
          <h2 id={titleId}>PDF 보기</h2>
          <p title={filename}>{filename}</p>
        </div>
        <Button className="admin-button-secondary" onClick={onClose} autoFocus>
          닫기
        </Button>
      </header>
      {error || readerError ? (
        <div className="guide-pdf-viewer__feedback">
          <p role="alert">
            {error ??
              'PDF 뷰어를 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.'}
          </p>
          <Button
            onClick={() => {
              if (readerError) {
                setReaderError(false);
                setAttempt((value) => value + 1);
              }
              if (error) onRetry();
            }}
          >
            다시 시도
          </Button>
        </div>
      ) : blob && Reader ? (
        <Reader blob={blob} />
      ) : (
        <p className="guide-pdf-viewer__feedback" role="status">
          PDF를 불러오고 있습니다…
        </p>
      )}
    </dialog>,
    document.body,
  );
}
