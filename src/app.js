const $ = id => document.getElementById(id);
const make = (tag, text, cls) => {
  const el = document.createElement(tag);
  el.textContent = text;
  if (cls) el.className = cls;
  return el;
};

async function request(path, body) {
  const response = await fetch(path, body === undefined ? {} : {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error || 'İşlem tamamlanamadı.'),{status:response.status});
  return data;
}

function status(id, text = '', type = '') {
  $(id).textContent = text;
  $(id).className = 'status ' + type;
}

let films = [];
let genres = [];
let selected = '';
let parent = null;
let boardOpen = false;
let boardVersion = '';
const filmForm = $('film-form');

function clearReply() {
  parent = null;
  $('genre').disabled = false;
  $('reply-banner').hidden = true;
}

function replyTo(film) {
  parent = film.id;
  $('reply-label').textContent = film.title + ' için benzer film önerisi';
  $('reply-banner').hidden = false;
  $('genre').value = film.genre;
  $('genre').disabled = true;
  status('form-status');
  filmForm.elements.director.focus();
}

function renderFilms() {
  $('filters').querySelectorAll('button').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.genre===selected)));
  const list = films.filter(film=>!selected || film.genre===selected);
  $('count').textContent = list.length + ' film';
  $('films').replaceChildren(...list.map(film=>renderFilm(film)));
  if (!list.length) $('films').append(make('p', selected ? 'Bu türde henüz öneri yok.' : 'İlk filmi sen ekle.', 'sub'));
}

function renderFilm(film, admin = false) {
  const card = make('article','','film');
  const icon = make('span','▣','film-icon');
  icon.setAttribute('aria-hidden','true');
  const details = document.createElement('div');
  details.append(make('strong',film.title),make('p',film.director+' · '+film.genre,'sub'));
  if (film.parent_title) details.append(make('small',film.parent_title+' için önerildi'));
  if (admin && film.hidden) details.append(make('small','Panoda gizli'));
  const button = make('button', admin ? (film.hidden ? 'Yeniden göster' : 'Gizle') : 'Benzer film öner','quiet');
  button.type = 'button';
  if (admin) button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      await request('/api/admin/film',{id:film.id,hidden:!film.hidden});
      await loadAdmin();
    } catch(error) {
      status('admin-status',error.message,'error');
    } finally {
      button.disabled = false;
    }
  });
  else button.addEventListener('click',()=>replyTo(film));
  card.append(icon, details);
  if (admin || boardOpen) card.append(button);
  return card;
}

async function loadBoard() {
  const data = await request('/api/board');
  const version = JSON.stringify(data);
  if (version === boardVersion) return;
  boardVersion = version;
  boardOpen = data.open;
  films = data.films;
  if (genres.length === 0) {
    genres = data.genres;
    for (const genre of genres) $('genre').add(new Option(genre,genre));
    for (const genre of ['',...genres]) {
      const btn = make('button',genre || 'Tümü','tag');
      btn.type = 'button';
      btn.dataset.genre = genre;
      btn.addEventListener('click',()=>{selected=genre;renderFilms();});
      $('filters').append(btn);
    }
  }
  filmForm.querySelector('[type=submit]').disabled = !boardOpen;
  if (!boardOpen) {
    clearReply();
    status('form-status','Pano yeni önerilere kapalı.');
  } else if ($('form-status').textContent === 'Pano yeni önerilere kapalı.') {
    status('form-status');
  }
  renderFilms();
}

async function loadAdmin() {
  try {
    const data = await request('/api/admin/board');
    $('login').hidden = true;
    $('admin-controls').hidden = false;
    $('toggle-board').textContent = data.open ? 'Öneri alımını kapat' : 'Öneri alımını aç';
    $('toggle-board').dataset.open = data.open;
    $('admin-count').textContent = (data.open ? 'Öneri alımı açık' : 'Öneri alımı kapalı') + ' · ' + data.films.length + ' kayıt';
    $('admin-items').replaceChildren(...data.films.map(film=>renderFilm(film,true)));
    if (!data.films.length) $('admin-items').append(make('p','Henüz film eklenmedi.','sub'));
    status('admin-status');
  } catch (error) {
    if (error.status !== 401) throw error;
    $('login').hidden = false;
    $('admin-controls').hidden = true;
  }
}

$('cancel-reply').addEventListener('click',clearReply);
filmForm.addEventListener('submit',async event=>{
  event.preventDefault();
  const button = event.submitter;
  const data = Object.fromEntries(new FormData(filmForm));
  data.genre = $('genre').value;
  data.parent = parent;
  button.disabled = true;
  try {
    await request('/api/films',data);
    filmForm.reset();
    clearReply();
    selected = data.genre;
    await loadBoard().catch(()=>{});
    renderFilms();
    status('form-status','Film önerin panoya eklendi.','ok');
  } catch (error) {
    status('form-status',error.message,'error');
  } finally {
    button.disabled = !boardOpen;
  }
});

$('login').addEventListener('submit',async event=>{
  event.preventDefault();
  const button = event.submitter;
  button.disabled = true;
  try {
    await request('/api/admin/login',Object.fromEntries(new FormData(event.target)));
    event.target.reset();
    await loadAdmin();
  } catch(error) {
    status('admin-status',error.message,'error');
  } finally {
    button.disabled = false;
  }
});

$('toggle-board').addEventListener('click',async event=>{
  const btn = event.currentTarget;
  btn.disabled = true;
  try {
    await request('/api/admin/settings',{open:btn.dataset.open !== 'true'});
    await loadAdmin();
  } catch(error) {
    status('admin-status',error.message,'error');
  } finally {
    btn.disabled = false;
  }
});

$('logout').addEventListener('click',async ()=>{
  try {
    await request('/api/admin/logout',{});
    await loadAdmin();
  } catch(error) {
    status('admin-status',error.message,'error');
  }
});

$('share').addEventListener('click',()=>{$('share-dialog').showModal();status('share-status');});
$('copy').addEventListener('click',async ()=>{
  try {
    await navigator.clipboard.writeText(new URL('/',location.origin).href);
    status('share-status','Bağlantı kopyalandı.','ok');
  } catch {
    status('share-status',new URL('/',location.origin).href);
  }
});

if (location.pathname === '/admin') {
  document.title = 'Yönetici paneli | Film Panosu';
  $('public-view').hidden = true;
  $('admin-view').hidden = false;
  loadAdmin().catch(error=>status('admin-status',error.message,'error'));
} else {
  const refresh = () => loadBoard().catch(error=>{
    if (!boardVersion) $('films').replaceChildren(make('p',error.message,'sub'));
  });
  refresh();
  setInterval(()=>{if (!document.hidden) refresh();},15000);
}
