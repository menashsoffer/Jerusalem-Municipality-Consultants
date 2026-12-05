import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { TOOL_COVERS } from '../_shared/assistant/coverage.ts';
import { TOOLS } from '../_shared/assistant/tools.ts';

describe('assistant tool coverage', () => {
  const names = TOOLS.map((tool) => tool.name);

  it('declares every tool', () => {
    for (const name of names) assert.ok(TOOL_COVERS[name], `${name} has no coverage declaration`);
  });

  it('has no declaration for a tool that does not exist', () => {
    for (const name of Object.keys(TOOL_COVERS)) assert.ok(names.includes(name), name);
  });

  it('names calls in lower snake case or route form', () => {
    for (const cover of Object.values(TOOL_COVERS)) {
      for (const rpc of cover.rpc) assert.match(rpc, /^[a-z][a-z0-9_]*$/u);
      for (const api of cover.api) assert.match(api, /^[a-z][a-z0-9_-]*(\/[a-z][a-z0-9_-]*)+$/u);
    }
  });

  it('keeps declarations out of what is sent to the model', () => {
    for (const tool of TOOLS) {
      assert.deepEqual(Object.keys(tool).sort(), ['description', 'input_schema', 'name']);
    }
  });
});
