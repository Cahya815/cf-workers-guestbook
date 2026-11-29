const form = document.getElementById('note-form');
const authorInput = document.getElementById('author');
const messageInput = document.getElementById('message');
const charCountEl = document.getElementById('char-count');
const feedbackEl = document.getElementById('form-feedback');
const submitBtn = document.getElementById('submit-btn');
const notesListEl = document.getElementById('notes-list');
const refreshBtn = document.getElementById('refresh-btn');
const edgeStatusEl = document.getElementById('edge-status');
const storageModeEl = document.getElementById('storage-mode');

function formatDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function renderNotes(notes) {
  notesListEl.replaceChildren();

  if (!Array.isArray(notes) || notes.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty-msg';
    empty.textContent = 'Belum ada pesan. Jadilah yang pertama menulis!';
    notesListEl.appendChild(empty);
    return;
  }

  for (const item of notes) {
    const card = document.createElement('article');
    card.className = 'note-card';

    const meta = document.createElement('div');
    meta.className = 'note-meta';

    const author = document.createElement('span');
    author.className = 'note-author';
    author.textContent = item.author;

    const info = document.createElement('span');
    info.className = 'mono';
    info.textContent = `${formatDate(item.createdAt)} · ${item.colo || 'EDGE'}`;

    const body = document.createElement('p');
    body.className = 'note-body';
    // Use textContent so user-submitted input is never interpreted as HTML.
    body.textContent = item.message;

    meta.append(author, info);
    card.append(meta, body);
    notesListEl.appendChild(card);
  }
}

function updateStatus(data) {
  if (!data || typeof data !== 'object') return;
  if (data.edgeColo) {
    edgeStatusEl.textContent = `Worker Node: ${data.edgeColo}`;
  }
  const modeLabel =
    data.persistence === 'cloudflare-kv'
      ? 'cloudflare-kv (permanen)'
      : data.persistence === 'isolate-memory'
        ? 'isolate-memory (sementara)'
        : data.persistence || 'unknown';
  storageModeEl.textContent = `storage: ${modeLabel}`;
}

async function parseJsonSafe(res) {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

async function loadNotes() {
  try {
    const res = await fetch('/api/notes');
    const data = await parseJsonSafe(res);
    if (!res.ok) throw new Error(data.error || 'Gagal memuat pesan.');

    renderNotes(data.notes);
    updateStatus(data);
  } catch (err) {
    edgeStatusEl.textContent = 'Worker offline';
    notesListEl.replaceChildren();
    const errEl = document.createElement('p');
    errEl.className = 'empty-msg';
    errEl.textContent = err.message || 'Gagal memuat catatan.';
    notesListEl.appendChild(errEl);
  }
}

messageInput.addEventListener('input', () => {
  charCountEl.textContent = `${messageInput.value.length} / 280`;
});

refreshBtn.addEventListener('click', () => {
  loadNotes();
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  feedbackEl.textContent = '';
  feedbackEl.className = 'feedback';
  submitBtn.disabled = true;
  submitBtn.textContent = 'Mengirim...';

  try {
    const res = await fetch('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        author: authorInput.value,
        message: messageInput.value,
      }),
    });

    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw new Error(data.error || 'Gagal mengirim pesan.');
    }

    messageInput.value = '';
    charCountEl.textContent = '0 / 280';
    feedbackEl.textContent =
      data.persistence === 'cloudflare-kv'
        ? 'Pesan berhasil disimpan ke Cloudflare KV!'
        : 'Pesan berhasil diproses oleh Worker!';
    feedbackEl.className = 'feedback ok';

    if (Array.isArray(data.notes)) {
      renderNotes(data.notes);
      updateStatus(data);
    } else {
      await loadNotes();
    }
  } catch (err) {
    feedbackEl.textContent = err.message;
    feedbackEl.className = 'feedback err';
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Kirim Pesan';
  }
});

loadNotes();
