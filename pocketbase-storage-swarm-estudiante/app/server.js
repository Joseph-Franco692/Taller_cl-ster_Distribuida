'use strict';

const express = require('express');
const multer = require('multer');
const axios = require('axios');
const FormData = require('form-data');
const os = require('os');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const POCKETBASE_URL = (process.env.POCKETBASE_URL || 'http://127.0.0.1:8090').replace(/\/$/, '');
const COLLECTION = process.env.POCKETBASE_COLLECTION || 'resources';
const MAX_FILE_SIZE_MB = Number(process.env.MAX_FILE_SIZE_MB || 10);
const instanceName = os.hostname();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_MB * 1024 * 1024 }
});

app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

function pbRecordsUrl() {
  return `${POCKETBASE_URL}/api/collections/${COLLECTION}/records`;
}

function normalizeError(error) {
  if (error.response) {
    return {
      status: error.response.status,
      message: error.response.data?.message || 'PocketBase devolvió un error.',
      details: error.response.data?.data || error.response.data || null
    };
  }
  return {
    status: 503,
    message: 'No fue posible comunicarse con PocketBase.',
    details: error.message
  };
}

app.get('/api/health', async (_req, res) => {
  let pocketbase = 'unavailable';
  try {
    await axios.get(`${POCKETBASE_URL}/api/health`, { timeout: 2500 });
    pocketbase = 'available';
  } catch (_) {
    pocketbase = 'unavailable';
  }
  res.json({
    status: 'ok',
    instance: instanceName,
    pocketbase,
    pocketbaseUrl: POCKETBASE_URL,
    collection: COLLECTION,
    timestamp: new Date().toISOString()
  });
});

app.get('/api/instance', (_req, res) => {
  // Se fuerza el cierre de la conexión para facilitar la demostración del balanceo
  // entre réplicas al presionar repetidamente el botón de la interfaz.
  res.setHeader('Connection', 'close');
  res.setHeader('Cache-Control', 'no-store');
  res.json({ instance: instanceName, timestamp: new Date().toISOString() });
});

app.get('/api/resources', async (_req, res) => {
  try {
    const response = await axios.get(pbRecordsUrl(), {
      params: { page: 1, perPage: 100, sort: '-created' },
      timeout: 10000
    });
    const items = response.data.items.map((record) => ({
      ...record,
      fileUrl: record.file
        ? `/api/files/${encodeURIComponent(record.id)}/${encodeURIComponent(record.file)}`
        : null
    }));
    res.json({ ...response.data, items, servedBy: instanceName });
  } catch (error) {
    const normalized = normalizeError(error);
    res.status(normalized.status).json({ ...normalized, servedBy: instanceName });
  }
});

app.post('/api/resources', upload.single('file'), async (req, res) => {
  try {
    const title = String(req.body.title || '').trim();
    const category = String(req.body.category || 'other').trim();
    const description = String(req.body.description || '').trim();
    const uploadedBy = String(req.body.uploaded_by || '').trim();
    const metadataRaw = String(req.body.metadata || '{}').trim() || '{}';

    if (!title) {
      return res.status(400).json({ message: 'El título es obligatorio.', servedBy: instanceName });
    }

    let metadata;
    try {
      metadata = JSON.parse(metadataRaw);
    } catch (_) {
      return res.status(400).json({
        message: 'Los metadatos deben contener un JSON válido.',
        servedBy: instanceName
      });
    }

    const form = new FormData();
    form.append('title', title);
    form.append('category', category);
    form.append('description', description);
    form.append('uploaded_by', uploadedBy);
    form.append('metadata', JSON.stringify(metadata));
    form.append('mime_type', req.file?.mimetype || 'application/json');
    form.append('size_bytes', String(req.file?.size || Buffer.byteLength(JSON.stringify(metadata))));

    if (req.file) {
      form.append('file', req.file.buffer, {
        filename: req.file.originalname,
        contentType: req.file.mimetype,
        knownLength: req.file.size
      });
    }

    const response = await axios.post(pbRecordsUrl(), form, {
      headers: form.getHeaders(),
      maxBodyLength: Infinity,
      timeout: 30000
    });

    res.status(201).json({ record: response.data, servedBy: instanceName });
  } catch (error) {
    const normalized = normalizeError(error);
    res.status(normalized.status).json({ ...normalized, servedBy: instanceName });
  }
});

app.delete('/api/resources/:id', async (req, res) => {
  try {
    await axios.delete(`${pbRecordsUrl()}/${encodeURIComponent(req.params.id)}`, {
      timeout: 10000
    });
    res.status(200).json({ message: 'Recurso eliminado.', servedBy: instanceName });
  } catch (error) {
    const normalized = normalizeError(error);
    res.status(normalized.status).json({ ...normalized, servedBy: instanceName });
  }
});

app.get('/api/files/:recordId/:filename', async (req, res) => {
  const { recordId, filename } = req.params;
  try {
    const fileResponse = await axios.get(
      `${POCKETBASE_URL}/api/files/${COLLECTION}/${encodeURIComponent(recordId)}/${encodeURIComponent(filename)}`,
      { responseType: 'stream', timeout: 30000 }
    );
    if (fileResponse.headers['content-type']) {
      res.setHeader('Content-Type', fileResponse.headers['content-type']);
    }
    if (fileResponse.headers['content-length']) {
      res.setHeader('Content-Length', fileResponse.headers['content-length']);
    }
    res.setHeader('Content-Disposition', `inline; filename="${filename.replace(/"/g, '')}"`);
    fileResponse.data.pipe(res);
  } catch (error) {
    const normalized = normalizeError(error);
    res.status(normalized.status).json({ ...normalized, servedBy: instanceName });
  }
});

app.use((error, _req, res, _next) => {
  if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({
      message: `El archivo supera el máximo permitido de ${MAX_FILE_SIZE_MB} MB.`,
      servedBy: instanceName
    });
  }
  console.error(error);
  return res.status(500).json({ message: 'Error interno no controlado.', servedBy: instanceName });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[${instanceName}] Aplicación disponible en el puerto ${PORT}`);
  console.log(`[${instanceName}] PocketBase: ${POCKETBASE_URL}`);
});
