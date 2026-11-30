# In-app PDF guide reader

`GuidePdfDocument` is shared by guest QR/stay guides, the admin file field and
the admin guide preview. **PDF 보기** now opens an in-page modal reader instead
of navigating a new tab to a Blob URL. **다운로드** remains the only action that
creates a download link. Existing PDF files and private API endpoints are reused;
there is no database migration or backend/storage change.

## Access and rendering

- Each open/download performs the existing authorized request and validates the
  response MIME, signature and 10 MB size limit. Tokens are never PDF URLs.
- Closing during fetch aborts it; stale responses cannot reopen the reader.
  Changing the document key unmounts the reader and cancels its current request.
- The PDF Blob stays in memory for that viewing session. PDF.js receives bytes,
  not an API URL or credential. The existing no-store API/PWA behavior remains.
- PDF.js 6.5.438 is loaded on demand. The legacy build includes compatibility
  support; one page/canvas is rendered at a time with capped pixel density.
- Pages support fit width, zoom, previous/next and selectable text. Rotation and
  PDF user units are reflected in the text layer. Static annotation appearances
  are drawn; no interactive forms, embedded scripts or annotation links run.
- A native dialog provides modal semantics. Keyboard Tab wraps within the reader;
  Escape closes only the reader, including inside an admin preview. Closing
  restores focus to the opener. Loading/render/network failures offer feedback
  and explicit retry, with no automatic download fallback.

## Build assets

Run the existing Yarn install/build commands. `deployment/pdf-assets.ts` emits
the matching worker, CMaps, standard fonts, image decoders and ICC profiles under
`/assets/pdfjs-<version>/`, and serves the same paths during Vite development.
The worker retains its ES module contents but is emitted as `pdf.worker.min.js`
so the existing Nginx JavaScript MIME mapping works with `nosniff`. Support files
remain on the application's origin. No third-party PDF viewer receives documents.

When updating PDF.js, review the TextLayer layout API and rerun the browser probes
and device checks. The worker and support assets must use the same package version.

## Release acceptance

Local fixture checks do not establish acceptance on the customer's phone. Before
closing the customer issue, verify the deployed release on their Android browser
and in the Kakao in-app browser, plus iPhone/Safari where available:

1. Open a published guide through both shared QR and a personal stay link.
2. Tap PDF 보기: the guide appears in the same page without a Downloads
   notification or empty tab. Check Korean text, photos, multiple pages and zoom.
3. Close and reopen; verify back/close navigation and explicit 다운로드.
4. Verify admin saved-file and unsaved local-file previews, and the 10 MB limit.
5. Verify revoked/expired access and unavailable files show the existing safe
   access/error flow rather than a cached replacement or automatic download.

The frontend must be rebuilt and deployed for the reader to reach customers.
