import { useEffect, useRef, useState } from 'react';
import {
  AnnotationMode,
  getDocument,
  GlobalWorkerOptions,
  TextLayer,
  version,
} from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';
import { Button } from '../../../shared/ui/Button/Button';

const assets = `${import.meta.env.BASE_URL}assets/pdfjs-${version}/`;
GlobalWorkerOptions.workerSrc = `${assets}pdf.worker.min.js`;
const MAX_CANVAS_PIXELS = 4_000_000;

export function GuidePdfReader({ blob }: { blob: Blob }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(0);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [rendering, setRendering] = useState(true);
  const scroll = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = scroll.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setWidth(Math.max(1, element.clientWidth - 32)),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let disposed = false;
    let task: ReturnType<typeof getDocument> | undefined;
    void (async () => {
      try {
        const data = new Uint8Array(await blob.arrayBuffer());
        if (disposed) return;
        // Only already-authorized bytes enter PDF.js; it never receives a token
        // or document URL. Only static page/annotation appearances are drawn;
        // no interactive annotation layer, attachments or scripts are mounted.
        task = getDocument({
          data,
          cMapUrl: `${assets}cmaps/`,
          standardFontDataUrl: `${assets}standard_fonts/`,
          wasmUrl: `${assets}wasm/`,
          iccUrl: `${assets}iccs/`,
          enableXfa: false,
          canvasMaxAreaInBytes: MAX_CANVAS_PIXELS * 4,
          verbosity: 0,
        });
        task.onPassword = () => {
          if (!disposed)
            setError(
              '암호가 설정된 PDF는 미리 볼 수 없습니다. 암호를 해제한 파일을 등록해 주세요.',
            );
          void task?.destroy().catch(() => undefined);
        };
        const document = await task.promise;
        if (disposed) return;
        if (document.numPages < 1 || document.numPages > 200) {
          setError('PDF는 1~200페이지까지 미리 볼 수 있습니다.');
          await task.destroy();
          return;
        }
        setPdf(document);
      } catch {
        if (!disposed) {
          setError(
            (current) =>
              current ??
              'PDF를 표시하지 못했습니다. 다시 시도하거나 파일을 다운로드해 확인해 주세요.',
          );
          setRendering(false);
        }
      }
    })();
    return () => {
      disposed = true;
      void task?.destroy().catch(() => undefined);
    };
  }, [blob, retry]);

  useEffect(() => {
    const host = surface.current;
    if (!pdf || !width || !host) return;
    let disposed = false;
    let render: RenderTask | undefined;
    let text: TextLayer | undefined;
    let pdfPage: PDFPageProxy | undefined;
    const container = document.createElement('div');
    container.className = 'guide-pdf-reader__page';
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    const textContainer = document.createElement('div');
    textContainer.className = 'guide-pdf-reader__text';
    container.append(canvas, textContainer);
    host.replaceChildren(container);
    scroll.current?.scrollTo({ top: 0, left: 0 });
    void (async () => {
      try {
        pdfPage = await pdf.getPage(page);
        if (disposed) return;
        setRendering(true);
        setError(null);
        const base = pdfPage.getViewport({ scale: 1 });
        const viewport = pdfPage.getViewport({
          scale: Math.min(width / base.width, 1.6) * zoom,
        });
        const density = Math.min(
          window.devicePixelRatio || 1,
          2,
          Math.sqrt(MAX_CANVAS_PIXELS / (viewport.width * viewport.height)),
          4096 / Math.max(viewport.width, viewport.height),
        );
        canvas.width = Math.max(1, Math.floor(viewport.width * density));
        canvas.height = Math.max(1, Math.floor(viewport.height * density));
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        container.style.width = `${viewport.width}px`;
        container.style.height = `${viewport.height}px`;
        textContainer.style.setProperty(
          '--total-scale-factor',
          String(viewport.scale * viewport.userUnit),
        );
        textContainer.style.setProperty('--scale-round-x', '1px');
        textContainer.style.setProperty('--scale-round-y', '1px');
        render = pdfPage.render({
          canvas,
          viewport,
          transform: [density, 0, 0, density, 0, 0],
          annotationMode: AnnotationMode.ENABLE,
        });
        text = new TextLayer({
          container: textContainer,
          viewport,
          textContentSource: pdfPage.streamTextContent(),
        });
        await Promise.all([render.promise, text.render()]);
        if (!disposed) setRendering(false);
      } catch {
        if (!disposed) {
          setError('이 페이지를 표시하지 못했습니다. 다시 시도해 주세요.');
          setRendering(false);
        }
      }
    })();
    return () => {
      disposed = true;
      render?.cancel();
      text?.cancel();
      canvas.width = canvas.height = 0;
      container.remove();
      // Page changes release the preceding render instead of accumulating canvases.
      // Document.destroy() releases worker/font resources when the reader closes.
      void render?.promise
        .catch(() => undefined)
        .then(() => pdfPage?.cleanup());
    };
  }, [pdf, page, zoom, width]);

  return (
    <div className="guide-pdf-reader">
      <nav
        className="guide-pdf-reader__toolbar"
        aria-label="PDF 페이지 및 확대 설정"
      >
        <div className="guide-pdf-reader__pages">
          <Button
            aria-label="이전 페이지"
            disabled={!pdf || page <= 1}
            onClick={() => setPage((value) => value - 1)}
          >
            ‹
          </Button>
          <span role="status" aria-live="polite">
            {pdf ? `${page} / ${pdf.numPages}` : '준비 중'}
          </span>
          <Button
            aria-label="다음 페이지"
            disabled={!pdf || page >= pdf.numPages}
            onClick={() => setPage((value) => value + 1)}
          >
            ›
          </Button>
        </div>
        <div className="guide-pdf-reader__zoom">
          <Button
            aria-label="축소"
            disabled={!pdf || zoom <= 0.75}
            onClick={() => setZoom((value) => Math.max(0.75, value - 0.25))}
          >
            −
          </Button>
          <Button disabled={!pdf} onClick={() => setZoom(1)}>
            화면 맞춤
          </Button>
          <Button
            aria-label="확대"
            disabled={!pdf || zoom >= 3}
            onClick={() => setZoom((value) => Math.min(3, value + 0.25))}
          >
            +
          </Button>
        </div>
      </nav>
      <div
        ref={scroll}
        className="guide-pdf-reader__scroll"
        tabIndex={0}
        aria-label="PDF 문서"
      >
        {error ? (
          <div className="guide-pdf-viewer__feedback">
            <p role="alert">{error}</p>
            <Button
              onClick={() => {
                setPdf(null);
                setPage(1);
                setZoom(1);
                setError(null);
                setRendering(true);
                setRetry((value) => value + 1);
              }}
            >
              다시 시도
            </Button>
          </div>
        ) : (
          rendering && (
            <p className="guide-pdf-reader__loading" role="status">
              페이지를 준비하고 있습니다…
            </p>
          )
        )}
        <div
          ref={surface}
          className="guide-pdf-reader__surface"
          aria-busy={rendering}
          hidden={!!error}
        />
      </div>
    </div>
  );
}
