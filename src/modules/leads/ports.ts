// Module leads — PORTS.
// Lead chỉ được tạo ở server (API landing, Admin SDK bypass rules);
// client dashboard chỉ list/subscribe + update pipeline (gán GV, lịch thử, trạng thái).

import type { Lead } from "./domain";

export interface ILeadRepository {
  list(): Promise<Lead[]>;
  update(id: string, patch: Partial<Omit<Lead, "id">>): Promise<void>;
  /** Realtime pipeline — lead mới từ landing hiện < 5s. */
  subscribe(cb: (list: Lead[]) => void): () => void;
}

export type { Lead };
