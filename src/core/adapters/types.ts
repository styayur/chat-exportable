import type { Role } from "../types";

export interface ParsedMessage {
  role: Role;
  roleLabel?: string;
  blocks: Block[];
}

import type { Block } from "../types";
