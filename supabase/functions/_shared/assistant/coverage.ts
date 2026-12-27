// Which rpc names and api routes each assistant tool covers. The maps live next to the tools
// and are never part of ToolDefinition, because TOOLS is sent to the model as it is.
import { GUIDE_COVERS } from './guide.ts';
import { PROPOSAL_COVERS } from './proposals.ts';
import { THRESHOLD_COVERS } from './thresholds.ts';
import { BASE_COVERS } from './tools.ts';
import { READ_COVERS } from './tools-read.ts';
import { WAITING_COVERS } from './waiting.ts';

export interface Cover {
  readonly rpc: readonly string[];
  readonly api: readonly string[];
}

export type Covers = Readonly<Record<string, Cover>>;

export const TOOL_COVERS: Covers = {
  ...BASE_COVERS,
  ...READ_COVERS,
  ...GUIDE_COVERS,
  ...WAITING_COVERS,
  ...THRESHOLD_COVERS,
  ...PROPOSAL_COVERS,
};
