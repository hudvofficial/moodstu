export interface ProofItem {
  id: string;
  name: string;
  drive: string | null;
  thumb: string | null;
  notes: string[];
}

export interface GalleryProof {
  items: ProofItem[];
  revision: number;
  count?: number;
  limit: number;
  deadline: string | null;
  outside?: string[];
  batch?: string;
  edition?: number;
  sent?: string;
  requested?: boolean;
  assigned?: boolean;
}

export type ProofCommand =
  | { action: "review" }
  | { action: "select"; image:string;selected:boolean;revision:number }
  | { action: "note"; image:string;content:string;author:string;client:string;revision:number }
  | { action: "submit"; draft: GalleryProof; request: string }
  | { action: "request_change"; batch: string }
  | { action: "swap"; revision:number; out: string; in: string };
