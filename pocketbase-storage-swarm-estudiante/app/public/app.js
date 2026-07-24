const form = document.getElementById('resourceForm');
const resourcesContainer = document.getElementById('resources');
const emptyState = document.getElementById('emptyState');
const message = document.getElementById('message');
const submitButton = document.getElementById('submitButton');
const refreshButton = document.getElementById('refreshButton');
const instanceButton = document.getElementById('instanceButton');
const instanceName = document.getElementById('instanceName');
const serviceStatus = document.getElementById('serviceStatus');

function showMessage(text, type = 'success') {
  message.textContent = text;
  message.className = `message ${type}`;
}

function formatBytes(bytes) {
  const value = Number(bytes || 0);
  if (value < 1024) return `${value} B`;
  if (value < 1024 ** 2) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / 1024 ** 2).toFixed(1)} MB`;
}

function iconFor(category) {
  return ({ image: '🖼️', document: '📄', object: '🧩', other: '📦' })[category] || '📦';
}

async function checkHealth() {
  try {
    const response = await fetch('/api/health', { cache: 'no-store' });
    const data = await response.json();
    instanceName.textContent = data.instance;
    if (data.pocketbase === 'available') {
      serviceStatus.textContent = 'PocketBase disponible';
      serviceStatus.className = 'status ok';
    } else {
      serviceStatus.textContent = 'PocketBase no disponible';
      serviceStatus.className = 'status error';
    }
  } catch (_) {
    serviceStatus.textContent = 'Aplicación no disponible';
    serviceStatus.className = 'status error';
  }
}

async function queryInstance() {
  try {
    instanceName.textContent = 'Consultando...';
    const response = await fetch(`/api/instance?t=${Date.now()}`, { cache: 'no-store' });
    const data = await response.json();
    instanceName.textContent = data.instance;
  } catch (_) {
    instanceName.textContent = 'Error de conexión';
  }
}

async function loadResources() {
  refreshButton.disabled = true;
  try {
    const response = await fetch(`/api/resources?t=${Date.now()}`, { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'No se pudieron cargar los recursos.');
    instanceName.textContent = data.servedBy || instanceName.textContent;
    renderResources(data.items || []);
  } catch (error) {
    resourcesContainer.innerHTML = '';
    emptyState.textContent = error.message;
    emptyState.classList.remove('hidden');
  } finally {
    refreshButton.disabled = false;
  }
}

function renderResources(items) {
  resourcesContainer.innerHTML = '';
  emptyState.classList.toggle('hidden', items.length > 0);
  if (!items.length) return;

  for (const item of items) {
    const card = document.createElement('article');
    card.className = 'resource-card';
    const isImage = item.fileUrl && String(item.mime_type || '').startsWith('image/');
    const preview = isImage
      ? `<div class="preview"><img src="${item.fileUrl}" alt="${escapeHtml(item.title)}" /></div>`
      : `<div class="preview">${iconFor(item.category)}</div>`;
    const metadata = item.metadata ? JSON.stringify(item.metadata) : '{}';
    card.innerHTML = `
      ${preview}
      <div class="resource-body">
        <span class="badge">${escapeHtml(item.category || 'other')}</span>
        <h3>${escapeHtml(item.title)}</h3>
        <p>${escapeHtml(item.description || 'Sin descripción')}</p>
        <p><strong>Responsable:</strong> ${escapeHtml(item.uploaded_by || 'No indicado')}</p>
        <p><strong>Tamaño:</strong> ${formatBytes(item.size_bytes)}</p>
        <p><strong>Metadatos:</strong> ${escapeHtml(metadata.slice(0, 120))}</p>
        <div class="resource-actions">
          ${item.fileUrl ? `<a href="${item.fileUrl}" target="_blank" rel="noopener">Abrir</a>` : ''}
          <button type="button" data-delete="${item.id}">Eliminar</button>
        </div>
      </div>`;
    resourcesContainer.appendChild(card);
  }

  document.querySelectorAll('[data-delete]').forEach((button) => {
    button.addEventListener('click', () => deleteResource(button.dataset.delete));
  });
}

async function deleteResource(id) {
  if (!confirm('¿Desea eliminar este recurso y su archivo asociado?')) return;
  try {
    const response = await fetch(`/api/resources/${encodeURIComponent(id)}`, { method: 'DELETE' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'No se pudo eliminar el recurso.');
    showMessage(`Recurso eliminado. Solicitud atendida por ${data.servedBy}.`);
    await loadResources();
  } catch (error) {
    showMessage(error.message, 'error');
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  submitButton.disabled = true;
  submitButton.textContent = 'Guardando...';
  message.classList.add('hidden');
  try {
    JSON.parse(document.getElementById('metadata').value || '{}');
    
    
    const data = new FormData(form);
    
    
    const response = await fetch('/api/resources', { method: 'POST', body: data });
    const result = await response.json();
    if (!response.ok) {
      const details = result.details
        ? JSON.stringify(result.details, null, 2)
        : '';

      throw new Error(
        details
          ? `${result.message}\n${details}`
          : result.message || 'No se pudo guardar el recurso.'
      );
    } showMessage(`Recurso almacenado correctamente. Solicitud atendida por ${result.servedBy}.`);
    form.reset();
    document.getElementById('metadata').value = '{\n  "curso": "Aplicaciones Distribuidas",\n  "etiquetas": ["storage", "cluster"]\n}';
    await loadResources();
  } catch (error) {
    showMessage(error.message, 'error');
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = 'Guardar en PocketBase';
  }
});

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

refreshButton.addEventListener('click', loadResources);
instanceButton.addEventListener('click', queryInstance);
checkHealth();
loadResources();
