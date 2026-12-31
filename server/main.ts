#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { allTools, runTool } from '../src/tools/registry.ts';
import { createApp } from './app.ts';
import { readConfig } from './config.ts';
import { davState } from './dav/dav.ts';
import { mcpServer, type CallTool } from './mcp.ts';

const HELP = `2D Animation Studio

  node server/main.ts                         Serve the studio at http://localhost:5178, with MCP at /mcp
  node server/main.ts --film my.2dfilm        The same, but MCP clients work on this file, with no browser
  node server/main.ts --stdio [--film FILE]   Speak MCP over stdin and stdout, for clients that start their servers
  node server/main.ts render FILE OUT.mp4 [HEIGHT]   Render a film to video (needs ffmpeg)
  node server/main.ts deliver FILE DIR --to WHO [--height N] [--without stems,textless,captions,cut,papers]
                                              Make everything WHO asks for: the master, stems, captions, slate and papers.
                                              WHO is tv-america, tv-europe, streaming, editing or social (needs ffmpeg)
  node server/main.ts review FILE [--out DIR] [--look quick|normal|thorough] [--brief TEXT]
                                              Review a finished video or a film: every frame is measured, and with
                                              --look the model in LLM_BASE_URL looks at pictures from it
  node server/main.ts after-effects FILE.2dfilm DIR   Write a script for After Effects for every physics layer: each thing
                                              becomes a shape layer with keys
  node server/main.ts details FILE.2dfilm     Name what is painted in the film's pictures and spoken of, with the model in
                                              LLM_BASE_URL, so that a camera that cuts can show it

Environment: HOST, PORT, STUDIO_ALLOWED_HOSTS, MM_GATEWAY_URL, MM_GATEWAY_KEY, LLM_BASE_URL, LLM_API_KEY, LLM_MODEL, STUDIO_MCP_SERVERS,
             STUDIO_HOUSE (a folder: accounts and shared films for several people), STUDIO_URL, STUDIO_PROXY, STUDIO_SECOND_STEP,
             STUDIO_IDLE_HOURS, STUDIO_PASSWORDS, STUDIO_OIDC_ISSUER, STUDIO_OIDC_CLIENT, STUDIO_OIDC_SECRET, STUDIO_OIDC_NAME,
             STUDIO_OIDC_DOMAINS, STUDIO_OIDC_JOIN,
             STUDIO_FILES, STUDIO_DAV (on, read, off), STUDIO_DAV_USER, STUDIO_DAV_PASSWORD,
             STUDIO_WEBDAV_URL, STUDIO_WEBDAV_USER, STUDIO_WEBDAV_PASSWORD, STUDIO_WEBDAV_TOKEN, STUDIO_WEBDAV_HOSTS`;

async function main() {
  const args = process.argv.slice(2), config = readConfig(), at = args.indexOf('--film'), film = at >= 0 ? args[at + 1] : undefined;
  if (args.includes('--help') || args.includes('-h')) { console.log(HELP); return; }
  if (at >= 0 && !film) throw new Error('--film needs a file.');
  if (args[0] === 'render') {
    const [, input, output, height] = args;
    if (!input || !output) throw new Error('Usage: render FILE OUT.mp4 [HEIGHT]');
    if (!existsSync(input)) throw new Error(`There is no file ${input}.`);
    const { Headless } = await import('./headless.ts'), h = await Headless.open(input);
    await h.render(output, height ? Number(height) : undefined, (n, total) => { if (n % 24 === 0 || n === total) process.stderr.write(`\r${n}/${total} frames`); });
    process.stderr.write(`\nSaved ${output}\n`); return;
  }
  if (args[0] === 'deliver') { const { deliverCommand } = await import('./deliver-command.ts'); process.exitCode = await deliverCommand(args.slice(1)); return; }
  if (args[0] === 'after-effects') { const { afterCommand } = await import('./after-command.ts'); await afterCommand(args.slice(1)); return; }
  if (args[0] === 'details') { const { detailsCommand } = await import('./details-command.ts'); await detailsCommand(args.slice(1), config); return; }
  if (args[0] === 'review') { const { reviewCommand } = await import('./review-command.ts'); process.exitCode = await reviewCommand(args.slice(1), config); return; }

  let call: CallTool | undefined, open: import('./headless.ts').Headless | null = null;
  if (film) {
    const { Headless } = await import('./headless.ts'), h = await Headless.open(film, { url: config.gatewayUrl, key: config.gatewayKey }); open = h;
    call = async (name, input, signal) => { const r = await runTool(allTools, name, input, Object.assign(Object.create(h), { signal })); await h.flush(); return r; };
  }
  const stdio = args.includes('--stdio'), say = stdio ? console.error : console.log;
  if (stdio && call) { const own = call; serveStdio(() => mcpServer(allTools, own)); return; }

  const dist = join(fileURLToPath(new URL('..', import.meta.url)), 'dist');
  if (!existsSync(join(dist, 'index.html'))) throw new Error('The studio is not built yet. Run: npm run build');
  let house: import('./house/house.ts').House | null = null, setup: string | null = null; if (config.house) { const { House } = await import('./house/house.ts'); house = new House(config.house); setup = (await house.open()).setup; }
  const app = createApp({ config, dist, call, film: open, house }), server = createServer((req, res) => void app.handler(req, res));
  const url = `http://localhost:${config.port}`;
  server.on('error', async (error: NodeJS.ErrnoException) => {
    if (error.code === 'EADDRINUSE' && stdio) { serveStdio(await through(`${url}/mcp`)); return; }
    console.error(error.code === 'EADDRINUSE' ? `Port ${config.port} is in use. Is the studio already running at ${url}? Set PORT to use another.` : error.message); process.exit(1);
  });
  server.listen(config.port, config.host, () => { say(`2D Animation Studio: ${url}\nMCP endpoint:        ${url}/mcp${film ? ` (working on ${film})` : ' (works on the film open in the browser)'}\nAsset folder:        ${davState(config).on ? `${url}/dav/ (WebDAV, files in ${config.files})` : davState(config).why}\nmm-gateway:          ${config.gatewayUrl || 'none'}`); if (house) say(`People and films:    ${config.house!.dir}${setup ? `\n\nNobody has an account yet. Open this address once to make the first one:\n${config.house!.url || url}/#setup=${setup}` : ''}`); if (stdio) serveStdio(() => mcpServer(allTools, app.bridge.call.bind(app.bridge))); });
}

/** Another studio server already runs here: pass calls on to it. */
async function through(url: string) {
  const { Client, StreamableHTTPClientTransport } = await import('@modelcontextprotocol/client');
  const client = new Client({ name: '2d-animation-stdio', version: '0.1.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(url)));
  const call: CallTool = async (name, args) => {
    const r = await client.callTool({ name, arguments: args as Record<string, unknown> }, { timeout: 30 * 60_000 }) as { content: any[]; isError?: boolean };
    return { text: r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n'), images: r.content.filter((c) => c.type === 'image').map((c) => ({ data: c.data, mimeType: c.mimeType })), isError: r.isError };
  };
  return () => mcpServer(allTools, call);
}
main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exit(1); });
