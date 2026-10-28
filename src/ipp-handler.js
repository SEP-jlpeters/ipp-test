'use strict';

const ipp = require('@sealsystems/ipp');
const printerAttrs = require('./printer');
const jobManager = require('./job-manager');

// Build a minimal IPP response envelope
function baseResponse(req, statusCode) {
  return {
    version: '2.0',
    statusCode,
    id: req.id,
    'operation-attributes-tag': {
      'attributes-charset': 'utf-8',
      'attributes-natural-language': 'en'
    }
  };
}

function jobAttrsFrom(job) {
  return {
    'job-id': job.id,
    'job-uri': job.uri,
    'job-state': job.state,
    'job-state-reasons': job.state === 'completed' ? 'job-completed-successfully' : 'none',
    'job-name': job.name
  };
}

function handleGetPrinterAttributes(req) {
  const resp = baseResponse(req, 'successful-ok');
  resp['printer-attributes-tag'] = Object.assign({}, printerAttrs);
  return resp;
}

function handleValidateJob(req) {
  return baseResponse(req, 'successful-ok');
}

async function handlePrintJob(req, bodyBuffer) {
  const opAttrs = req['operation-attributes-tag'] || {};
  const job = jobManager.createJob(opAttrs);

  const mimeType = opAttrs['document-format'] || 'application/octet-stream';

  // document data follows the IPP attributes in the body
  const docData = req.data || Buffer.alloc(0);
  const filePath = await jobManager.saveDocument(job, mimeType, docData);
  console.log(`[job ${job.id}] saved → ${filePath}`);

  const pendingJob = { ...job, state: 'pending' };
  const resp = baseResponse(req, 'successful-ok');
  resp['job-attributes-tag'] = {
    'job-id': pendingJob.id,
    'job-uri': pendingJob.uri,
    'job-name': pendingJob.name,
    'job-state': 'pending',
    'job-state-reasons': 'none'
  };
  return resp;
}

function handleGetJobs(req) {
  const opAttrs = req['operation-attributes-tag'] || {};
  const jobs = jobManager.listJobs({ whichJobs: opAttrs['which-jobs'] });
  const resp = baseResponse(req, 'successful-ok');
  resp['job-attributes-tag'] = jobs.map(jobAttrsFrom);
  return resp;
}

function handleGetJobAttributes(req) {
  const opAttrs = req['operation-attributes-tag'] || {};
  const jobId = opAttrs['job-id'];
  const job = jobManager.getJob(jobId);
  if (!job) {
    return baseResponse(req, 'client-error-not-found');
  }
  const resp = baseResponse(req, 'successful-ok');
  resp['job-attributes-tag'] = jobAttrsFrom(job);
  return resp;
}

function handleCancelJob(req) {
  const opAttrs = req['operation-attributes-tag'] || {};
  const jobId = opAttrs['job-id'];
  const found = jobManager.cancelJob(jobId);
  return baseResponse(req, found ? 'successful-ok' : 'client-error-not-found');
}

// Main entry point — called once the full HTTP body is buffered
async function handleRequest(bodyBuffer) {
  let req;
  try {
    req = ipp.parse(bodyBuffer);
  } catch (err) {
    console.error('[ipp] PARSE FAILED:', err.message);
    console.error('[ipp] raw hex (first 128 bytes):', bodyBuffer.slice(0, 128).toString('hex'));
    const errResp = {
      version: '2.0',
      statusCode: 'client-error-bad-request',
      id: 0,
      'operation-attributes-tag': { 'attributes-charset': 'utf-8', 'attributes-natural-language': 'en' }
    };
    const buf = ipp.serialize(errResp);
    console.log('[ipp] → sending client-error-bad-request');
    return buf;
  }

  console.log('[ipp] REQUEST parsed:');
  console.log(JSON.stringify({
    version: req.version,
    operation: req.operation,
    id: req.id,
    dataLength: req.data ? req.data.length : 0,
    'operation-attributes-tag': req['operation-attributes-tag'],
    'job-attributes-tag': req['job-attributes-tag']
  }, null, 2));

  let respObj;
  try {
    switch (req.operation) {
      case 'Get-Printer-Attributes':
        respObj = handleGetPrinterAttributes(req);
        break;
      case 'Validate-Job':
        respObj = handleValidateJob(req);
        break;
      case 'Print-Job':
        respObj = await handlePrintJob(req, bodyBuffer);
        break;
      case 'Get-Jobs':
        respObj = handleGetJobs(req);
        break;
      case 'Get-Job-Attributes':
        respObj = handleGetJobAttributes(req);
        break;
      case 'Cancel-Job':
        respObj = handleCancelJob(req);
        break;
      default:
        console.warn(`[ipp] UNHANDLED operation: ${req.operation} (id=${req.id}) — returning server-error-operation-not-supported`);
        respObj = baseResponse(req, 'server-error-operation-not-supported');
    }
  } catch (err) {
    console.error(`[ipp] ERROR handling ${req.operation}:`, err);
    respObj = baseResponse(req, 'server-error-internal-error');
  }

  console.log('[ipp] RESPONSE:');
  console.log(JSON.stringify(respObj, null, 2));

  return ipp.serialize(respObj);
}

module.exports = { handleRequest };
