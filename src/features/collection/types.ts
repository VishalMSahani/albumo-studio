export type Selection = {
  productId: string;
  choices: Record<string, string>;
  quantity: number;
  personalText: string;
};
export type Configuration = {
  productId?: string;
  productName: string;
  pageCount: number;
  minimumPhotos: number;
  recommendedPhotos: number;
  quantity: number;
  personalText: string;
  options: {
    kind: string;
    label: string;
    value: string;
    width?: number;
    height?: number;
    unit?: string;
  }[];
};
export type Photo = {
  usedInDesign?: boolean;
  exclusionBlocked?: string | null;
  id: string;
  filename: string;
  status: string;
  selected: boolean;
  contributor: string;
  isGuest?: boolean;
  similarTo?: { filename: string; previewUrl: string } | null;
  previewUrl: string | null;
  errorCode: string | null;
  canRetry?: boolean;
  width: number | null;
  height: number | null;
};
export type Collection = {
  ready: number;
  processing: number;
  minimumPhotos: number;
  recommendedPhotos: number;
  canDesign: boolean;
  nextCursor: string | null;
  items: Photo[];
};
