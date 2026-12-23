import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import handler from '../../api/mcp';
import metadataHandler from '../../api/well-known/oauth-protected-resource';

let server: http.Server;
let baseUrl: string;

beforeAll(async () => {
    server = http.createServer((req, res) => {
        const route = req.url === '/.well-known/oauth-protected-resource' ? metadataHandler : handler;
        void route(req as never, res as never);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
});

afterEach(() => vi.unstubAllEnvs());

afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
    });
});

function request(path: string, host: string) {
    return new Promise<{ status: number | undefined; headers: http.IncomingHttpHeaders; body: string }>((resolve, reject) => {
        http.get(baseUrl + path, { headers: { host, 'x-forwarded-host': 'untrusted.example' } }, (response) => {
            response.setEncoding('utf8');
            let body = '';
            response.on('data', (chunk) => { body += chunk; });
            response.on('error', reject);
            response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body }));
        }).on('error', reject);
    });
}

describe('MCP transport', () => {
    beforeEach(() => {
        vi.stubEnv('SUPABASE_URL', 'https://example.supabase.co');
        vi.stubEnv('SUPABASE_ANON_KEY', 'test-anon-key');
        vi.stubEnv('MCP_OAUTH_ISSUER', undefined);
        vi.stubEnv('MCP_SITE_URL', 'https://preview.example');
        vi.stubEnv('MCP_RESOURCE_URL', 'https://preview.example/api/mcp');
        vi.stubEnv('MCP_DISABLE_AUTH', 'false');
    });

    it.each([
        ['training.readyall.org', 'https://training.readyall.org'],
        ['logbook.readyall.org', 'https://logbook.readyall.org'],
        ['untrusted.example', 'https://preview.example'],
    ])('agrees on the OAuth resource in the challenge and metadata for %s', async (host, origin) => {
        const challenge = await request('/api/mcp', host);
        expect(challenge.status).toBe(401);
        expect(challenge.headers['www-authenticate']).toBe(
            'Bearer resource_metadata="' + origin + '/.well-known/oauth-protected-resource"',
        );

        const metadata = await request('/.well-known/oauth-protected-resource', host);
        expect(metadata.status).toBe(200);
        expect(JSON.parse(metadata.body)).toMatchObject({
            resource: origin + '/api/mcp',
            authorization_servers: ['https://example.supabase.co/auth/v1'],
        });
    });

    it('accepts the authenticated GET SSE discovery probe', async () => {
        vi.stubEnv('MCP_DISABLE_AUTH', 'true');
        await new Promise<void>((resolve, reject) => {
            const request = http.get(`${baseUrl}/api/mcp`, {
                headers: {
                    accept: 'text/event-stream',
                    'mcp-protocol-version': '2025-06-18',
                },
            }, (response) => {
                try {
                    expect(response.statusCode).toBe(200);
                    expect(response.headers['content-type']).toContain('text/event-stream');
                    response.destroy();
                    resolve();
                } catch (error) {
                    response.destroy();
                    reject(error);
                }
            });
            request.on('error', reject);
        });
    });
});
