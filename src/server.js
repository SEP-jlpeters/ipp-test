'use strict';

const http = require('node:http');
const fs   = require('node:fs');
const path = require('node:path');
const { handleRequest } = require('./ipp-handler');

const PORT     = process.env.PORT || 8631;
const LOG_FILE = path.join(process.cwd(), 'server.log');
const DOCS_DIR = path.join(process.cwd(), 'documents');

// clear log on startup, then tee every console call to the file
fs.writeFileSync(LOG_FILE, '');
const logStream = fs.createWriteStream(LOG_FILE, { flags: 'a' });

const _origLog  = console.log.bind(console);
const _origErr  = console.error.bind(console);
const _origWarn = console.warn.bind(console);
function writeLog(...args) { logStream.write(args.join(' ') + '\n'); }
console.log   = (...a) => { _origLog(...a);  writeLog(...a); };
console.error = (...a) => { _origErr(...a);  writeLog(...a); };
console.warn  = (...a) => { _origWarn(...a); writeLog(...a); };

function logDivider(label) {
  console.log(`\n${'='.repeat(60)}\n  ${label}\n${'='.repeat(60)}`);
}

async function respond(req, res, body) {
  console.log('[http] body bytes:', body.length);

  if (req.method !== 'POST') {
    console.log(`[http] ignoring ${req.method} — not a POST`);
    res.writeHead(405);
    res.end();
    return;
  }

  let responseBuffer;
  try {
    responseBuffer = await handleRequest(body);
  } catch (err) {
    console.error('[server] unhandled error:', err);
    res.writeHead(500);
    res.end();
    return;
  }

  logDivider('OUTGOING RESPONSE');
  console.log('[http] status: 200  Content-Type: application/ipp  bytes:', responseBuffer.length);
  res.writeHead(200, { 'Content-Type': 'application/ipp', 'Content-Length': responseBuffer.length });
  res.end(responseBuffer);
}

function collectAndRespond(req, res) {
  const chunks = [];
  req.on('data', chunk => chunks.push(chunk));
  req.on('end', () => respond(req, res, Buffer.concat(chunks)));
  req.on('error', err => {
    console.error('[server] request error:', err);
    res.writeHead(500);
    res.end();
  });
}

const server = http.createServer({ insecureHTTPParser: true }, (req, res) => {
  logDivider(`INCOMING  ${req.method} ${req.url}`);
  console.log('[http] headers:', JSON.stringify(req.headers, null, 2));
  collectAndRespond(req, res);
});

// some IPP clients send Expect: 100-continue before the document body
server.on('checkContinue', (req, res) => {
  logDivider(`INCOMING (100-continue)  ${req.method} ${req.url}`);
  console.log('[http] headers:', JSON.stringify(req.headers, null, 2));
  res.writeContinue();
  collectAndRespond(req, res);
});

// '::' accepts both IPv6 and IPv4; Windows tries ::1 first
server.listen(PORT, '::', () => {
  console.log(`IPP server listening on http://localhost:${PORT}/ipp/print`);
  console.log('Documents will be saved to: ' + DOCS_DIR);
  if (Number(PORT) < 1024) {
    console.log('Note: port < 1024 requires running as Administrator on Windows.');
  }
});

server.on('error', err => {
  if (err.code === 'EACCES') {
    console.error(`Error: cannot bind port ${PORT} — run as Administrator, or set PORT=8631 to use a high port.`);
  } else {
    console.error('[server] error:', err);
  }
  process.exit(1);
});
