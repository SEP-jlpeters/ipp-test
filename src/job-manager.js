'use strict';

const fs = require('node:fs');
const path = require('node:path');
const stream = require('node:stream');

const DOCS_DIR = path.join(process.cwd(), 'documents');

// ext lookup by MIME type
const EXT_MAP = {
  'application/pdf': 'pdf',
  'application/postscript': 'ps',
  'application/oxps': 'oxps',
  'application/vnd.ms-xpsdocument': 'xps'
};

let nextJobId = 1;
// jobId -> { id, state, name, uri, createdAt, filePath }
const jobs = new Map();

function createJob(attrs) {
  const id = nextJobId++;
  const PORT = process.env.PORT || 8631;
  const job = {
    id,
    state: 'pending',
    name: (attrs && attrs['job-name']) || `job-${id}`,
    uri: `http://localhost:${PORT}/ipp/jobs/${id}`,
    createdAt: new Date(),
    filePath: null
  };
  jobs.set(id, job);
  return job;
}

function getJob(id) {
  return jobs.get(id) || null;
}

function cancelJob(id) {
  const job = jobs.get(id);
  if (!job) return false;
  if (job.state === 'processing' || job.state === 'pending') {
    job.state = 'canceled';
  }
  return true;
}

function listJobs({ whichJobs } = {}) {
  const all = Array.from(jobs.values());
  if (whichJobs === 'completed') return all.filter(j => j.state === 'completed' || j.state === 'canceled');
  if (whichJobs === 'not-completed') return all.filter(j => j.state === 'pending' || j.state === 'processing');
  return all;
}

// Saves document data buffer to ./documents and marks job completed.
async function saveDocument(job, mimeType, dataBuffer) {
  if (!fs.existsSync(DOCS_DIR)) {
    fs.mkdirSync(DOCS_DIR, { recursive: true });
  }

  const ext = EXT_MAP[mimeType] || 'bin';
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `${ts}_job${job.id}.${ext}`;
  const filePath = path.join(DOCS_DIR, filename);

  job.state = 'processing';
  await fs.promises.writeFile(filePath, dataBuffer);
  job.filePath = filePath;
  job.state = 'completed';

  return filePath;
}

module.exports = { createJob, getJob, cancelJob, listJobs, saveDocument };
