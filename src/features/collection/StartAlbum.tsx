import { AlbumOnboarding } from "./AlbumOnboarding";
import type { Selection } from "./types";
export function StartAlbum(props: {
  selection?: Selection;
  projectId?: string;
}) {
  return <AlbumOnboarding {...props} />;
}
