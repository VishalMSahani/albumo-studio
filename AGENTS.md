# Albumo Studio

Read the relevant installed Next.js documentation before changing routing or configuration. This app uses Next.js 16 and React 19.

Use `@albumo/tokens/theme.css`, DM Sans, and the adapted React Aria Button for actions; Next Link for navigation. Preserve reduced motion and keyboard access. Read `../frontend_album/UNTITLED_UI.md` before adding controls.

The existing sibling backend owns auth, storage, catalogue and commerce. Never place secrets in NEXT_PUBLIC variables. Do not show sample workspace data as a saved customer album. The current workspace is a preview, with no uploads or persistence.

Run npm run lint, npm run typecheck, npm test and npm run build for foundation changes. See README for environment and local startup.
