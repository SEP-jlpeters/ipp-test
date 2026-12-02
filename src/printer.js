'use strict';

const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const PORT = process.env.PORT || 8631;
const ippUri = `ipp://localhost:${PORT}/ipp/print`;

// must stay stable across runs: the installed Windows queue is bound to this UUID
const UUID_FILE = path.join(__dirname, '..', 'printer-uuid.txt');

function loadOrCreateUuid() {
  if (fs.existsSync(UUID_FILE)) {
    const saved = fs.readFileSync(UUID_FILE, 'utf8').trim();
    if (saved) return saved;
  }
  const uuid = `urn:uuid:${randomUUID()}`;
  fs.writeFileSync(UUID_FILE, uuid + '\n');
  return uuid;
}

const PRINTER_UUID = loadOrCreateUuid();

module.exports = {
  'printer-name': 'IPP POC Printer',
  'printer-dns-sd-name': 'IPP POC Printer',
  'printer-info': 'Saves printed documents to ./documents',
  'printer-location': 'localhost',
  'printer-make-and-model': 'IPP POC',
  'printer-state': 'idle',
  'printer-state-reasons': 'none',
  'printer-is-accepting-jobs': true,
  'printer-uri-supported': [ippUri],
  'printer-more-info': `http://localhost:${PORT}/ipp/print`,
  // IEEE 1284 format; Windows derives the device's hardware IDs from MFG/MDL
  'printer-device-id': 'MFG:IPP POC;MDL:IPP POC Printer;CMD:PDF;CLS:PRINTER;DES:IPP POC Printer;',
  'printer-uuid': PRINTER_UUID,
  'uri-authentication-supported': ['none'],
  'uri-security-supported': ['none'],
  'media-supported': ['na_letter_8.5x11in', 'iso_a4_210x297mm'],
  'media-type-supported': ['stationery'],
  'queued-job-count': 0,
  'color-supported': false,
  'operations-supported': [
    'Print-Job',
    'Validate-Job',
    'Cancel-Job',
    'Get-Job-Attributes',
    'Get-Jobs',
    'Get-Printer-Attributes'
  ],
  'charset-configured': 'utf-8',
  'charset-supported': ['utf-8'],
  'natural-language-configured': 'en-us',
  'generated-natural-language-supported': ['en-us'],
  'document-format-default': 'application/pdf',
  'document-format-preferred': 'application/pdf',
  'document-format-supported': ['application/pdf'],
  'ipp-versions-supported': ['1.1', '2.0']
};
