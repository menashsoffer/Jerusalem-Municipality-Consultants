// The site data module and the admin RPC helpers, against a stubbed fetch.
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';

import { DataError } from '../src/data/client.ts';
import * as rpc from '../src/data/rpc.ts';
import * as site from '../src/data/site.ts';
import { fetchDetail } from '../src/data/supplier-api.ts';
import { z } from '../src/data/zod.ts';
import { RULE_MESSAGES } from '../src/lib/rules/messages.ts';
import { access, requestBody, requestUrl, response, SUPPLIER, TOKEN } from './catalog-fixture.ts';

type Reply = (url: string, init?: RequestInit) => Response;

function stubFetch(reply: Reply) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetcher: typeof fetch = (input, init) => {
    const url = requestUrl(input);
    calls.push({ url, init });
    return Promise.resolve(reply(url, init));
  };
  mock.method(globalThis, 'fetch', fetcher);
  return calls;
}

function snapshotOr(reply: Reply, overrides: Record<string, unknown> = {}): Reply {
  return (url, init) =>
    url.endsWith('/api/catalog/snapshot') ? Response.json(response(overrides)) : reply(url, init);
}

function signIn(): void {
  rpc.setAdminSession({ token: TOKEN, exp: Date.now() + 60_000, refresh: null });
}

afterEach(async () => {
  mock.restoreAll();
  rpc.setAdminSession(null);
  await site.clearCatalog();
});

describe('sign-in requests', () => {
  it('exchanges a PKCE code and asks for a magic link that may create the account', async () => {
    const calls = stubFetch(() => new Response(null, { status: 200 }));
    await site.exchangeCode('code', 'verifier');
    await site.sendLink('a@x.test', 'https://site.test/a b');
    assert.match(calls[0]?.url ?? '', /\/auth\/v1\/token\?grant_type=pkce$/);
    assert.deepEqual(requestBody(calls[0]?.init), { auth_code: 'code', code_verifier: 'verifier' });
    assert.match(
      calls[1]?.url ?? '',
      /\/auth\/v1\/otp\?redirect_to=https%3A%2F%2Fsite\.test%2Fa%20b$/,
    );
    assert.deepEqual(requestBody(calls[1]?.init), { email: 'a@x.test', create_user: true });
  });

  it('asks for a password grant with the address and password', async () => {
    const calls = stubFetch(() => new Response(null, { status: 200 }));
    await site.passwordGrant('a@x.test', 'secret');
    assert.match(calls[0]?.url ?? '', /\/auth\/v1\/token\?grant_type=password$/);
    assert.deepEqual(requestBody(calls[0]?.init), { email: 'a@x.test', password: 'secret' });
  });
});

describe('session renewal requests', () => {
  it('renews with the refresh token and signs out on the server', async () => {
    const calls = stubFetch(() => new Response(null, { status: 200 }));
    await site.refreshGrant('r1');
    await site.logout('tok');
    assert.match(calls[0]?.url ?? '', /\/auth\/v1\/token\?grant_type=refresh_token$/);
    assert.deepEqual(requestBody(calls[0]?.init), { refresh_token: 'r1' });
    assert.match(calls[1]?.url ?? '', /\/auth\/v1\/logout\?scope=local$/);
    const headers = calls[1]?.init?.headers as Record<string, string>;
    assert.equal(headers.Authorization, 'Bearer tok');
  });

  it('hands a 401 for the catalog token to the installed handler', async () => {
    signIn();
    stubFetch(snapshotOr(() => new Response(null, { status: 401 })));
    await site.loadSnapshot(TOKEN);
    const seen: string[] = [];
    site.setUnauthorizedHandler((token) => {
      seen.push(token);
      return Promise.resolve();
    });
    try {
      await assert.rejects(site.data(TOKEN).rpc('error_summary', {}));
    } finally {
      site.setUnauthorizedHandler(() => site.clearCatalog());
    }
    assert.deepEqual(seen, [TOKEN]);
    assert.notEqual(site.getAccess(), null);
  });
});

describe('request builders', () => {
  it('builds the monitoring and usage requests with the token', () => {
    const usage = site.eventRpcRequest('record_usage_events', 'tok', []);
    assert.match(usage.url, /\/rpc\/record_usage_events$/);
    assert.equal((usage.init.headers as Record<string, string>).Authorization, 'Bearer tok');
    const telemetry = site.eventRpcRequest('record_web_telemetry', 'tok', []);
    assert.match(telemetry.url, /\/rpc\/record_web_telemetry$/);
    assert.deepEqual(requestBody(telemetry.init), { events: [] });
  });
});

describe('supplier page', () => {
  it('asks the api function for the page rows', async () => {
    signIn();
    const calls = stubFetch(() => Response.json({ identifiers: [] }));
    assert.deepEqual(await fetchDetail(SUPPLIER), { identifiers: [] });
    assert.match(calls[0]?.url ?? '', /\/functions\/v1\/api\/suppliers\/detail$/u);
    assert.deepEqual(requestBody(calls[0]?.init), { supplier: SUPPLIER });
  });
});

describe('supplier writes', () => {
  it('sends a membership to the api function and answers the supplier id', async () => {
    signIn();
    const calls = stubFetch(() => Response.json({ supplier: 'id' }, { status: 201 }));
    assert.equal(await site.saveMembership({ a: '1' }), 'id');
    assert.match(calls[0]?.url ?? '', /\/functions\/v1\/api\/suppliers\/save-membership$/u);
    assert.deepEqual(requestBody(calls[0]?.init), { a: '1' });
  });

  it('turns a refused content rule into its Hebrew message', async () => {
    signIn();
    stubFetch(() =>
      Response.json({ code: '22023', message: 'invalid:bad_phone' }, { status: 400 }),
    );
    await assert.rejects(site.saveMembership({ supplier_id: 's' }), {
      message: RULE_MESSAGES.bad_phone,
    });
    stubFetch(() => Response.json({ message: 'something else' }, { status: 400 }));
    await assert.rejects(site.saveMembership({ supplier_id: 's' }), {
      kind: 'system',
    });
  });
});

describe('catalog state', () => {
  it('cannot add a supplier before the catalog loads or without a writable pool', async () => {
    assert.equal(site.canAddSupplier(), false);
    stubFetch(snapshotOr(() => Response.json([])));
    assert.equal((await site.catalog(TOKEN)).length, 1);
    assert.equal(site.canAddSupplier(), false);
  });

  it('lets an editor add a supplier and loads the write context', async () => {
    const editor = access({ editor: true, grants: [{ role: 'editor', unitId: 'u1' }] });
    const calls = stubFetch(snapshotOr(() => Response.json([]), { access: editor }));
    await site.loadSnapshot(TOKEN);
    assert.equal(site.canAddSupplier(), true);
    const context = await site.writeContext(TOKEN);
    assert.deepEqual(context.identifiers, []);
    assert.ok(calls.some(({ url }) => url.includes('/supplier_identifiers?')));
  });

  it('refuses a card for a token that is no longer the current one', async () => {
    stubFetch(snapshotOr(() => Response.json([])));
    await site.loadSnapshot(TOKEN);
    await assert.rejects(site.detail('other-token', SUPPLIER), /יש להתחבר מחדש/);
  });
});

describe('admin RPC helpers', () => {
  it('requires a live session for every call', async () => {
    assert.throws(() => rpc.sessionToken(), DataError);
    rpc.setAdminSession({ token: TOKEN, exp: Date.now() - 1, refresh: null }, 'expired');
    assert.equal(rpc.getBootMessage(), 'expired');
    assert.throws(() => rpc.sessionToken(), /פג תוקף/);
    await assert.rejects(rpc.identity(), DataError);
  });

  it('reads identity from the snapshot and checks roles', async () => {
    signIn();
    stubFetch(snapshotOr(() => Response.json([])));
    const who = await rpc.identity();
    assert.equal(who.access.member, true);
    assert.equal(rpc.getAdminSession()?.token, TOKEN);
    await assert.rejects(rpc.requireRoles(['admin']), (e: unknown) => {
      return e instanceof DataError && e.status === 403;
    });
    assert.equal((await rpc.requireRoles(['viewer'])).userId, who.userId);
  });

  // error-details-spec-he.md section 7: the supplier-links screen failed on first open.
  it('lets two role checks that start together both pass with one catalog request', async () => {
    signIn();
    const calls = stubFetch(snapshotOr(() => Response.json([])));
    const [first, second] = await Promise.all([
      rpc.requireRoles(['viewer']),
      rpc.requireRoles(['viewer']),
    ]);
    assert.equal(first.userId, second.userId);
    assert.equal(calls.filter(({ url }) => url.endsWith('/api/catalog/snapshot')).length, 1);
    await rpc.identity();
    assert.equal(calls.filter(({ url }) => url.endsWith('/api/catalog/snapshot')).length, 2);
  });

  it('lets an admin through any role check, but never an inactive user', () => {
    assert.equal(rpc.permitted(access({ admin: true, grants: [] }), ['editor']), true);
    assert.equal(rpc.permitted(access({ state: 'blocked', admin: true }), ['viewer']), false);
  });

  it('validates RPC and table answers with the given schema', async () => {
    signIn();
    stubFetch((url) => (url.includes('/rpc/') ? Response.json(3) : Response.json([{ id: 'a' }])));
    assert.equal(await rpc.rpc('error_summary', {}, z.number()), 3);
    const rows = await rpc.rows('org_units', {}, z.array(z.object({ id: z.string() })));
    assert.deepEqual(rows, [{ id: 'a' }]);
    await assert.rejects(rpc.rpc('error_summary', {}, z.string()));
  });

  it('forgets the session and the catalog when the server says it expired', async () => {
    signIn();
    stubFetch(snapshotOr(() => new Response(null, { status: 401 })));
    await site.loadSnapshot(TOKEN);
    await assert.rejects(rpc.rpc('error_summary', {}, z.unknown()), /פג תוקף/);
    assert.equal(site.getAccess(), null);
    assert.throws(() => rpc.sessionToken(), DataError);
  });

  it('rejects a snapshot whose access does not match the schema', async () => {
    signIn();
    stubFetch(snapshotOr(() => Response.json([]), { access: { state: 'odd' } }));
    await assert.rejects(rpc.identity());
  });
});
