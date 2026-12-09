const filters = document.querySelector('.filters');
const search = document.querySelector('#artensuche');
const region = document.querySelector('#region');
const genus = document.querySelector('#gattung');
const count = document.querySelector('#count');
const portraits = [...document.querySelectorAll('.animal')];
const exportButton = document.querySelector('#export');
const exportStatus = document.querySelector('#export-status');

function searchText(value) {
  return value.toLocaleLowerCase('de').normalize('NFD').replace(/\p{M}/gu, '');
}

function filterPortraits() {
  const term = searchText(search.value.trim());
  let visible = 0;
  for (const portrait of portraits) {
    const matchesText = searchText(portrait.textContent).includes(term);
    const matchesRegion = !region.value || portrait.dataset.region === region.value;
    const matchesGenus = !genus.value || portrait.dataset.genus === genus.value;
    portrait.hidden = !(matchesText && matchesRegion && matchesGenus);
    visible += Number(!portrait.hidden);
  }
  count.textContent = visible ? visible + ' von ' + portraits.length + ' Porträts' : 'Keine passenden Tierporträts gefunden.';
}

async function fetchFile(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Datei konnte nicht geladen werden: ' + response.status);
  return response;
}

function readDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve(reader.result));
    reader.addEventListener('error', () => reject(reader.error));
    reader.readAsDataURL(blob);
  });
}

async function createOfflinePage() {
  const page = document.documentElement.cloneNode(true);
  page.querySelectorAll('script, .filters, .export-box').forEach(element => element.remove());
  page.querySelectorAll('.animal').forEach(element => { element.hidden = false; });
  const cssLink = page.querySelector('link[rel="stylesheet"]');
  const css = await fetchFile(new URL(cssLink.getAttribute('href'), location.href));
  const style = document.createElement('style');
  style.textContent = await css.text();
  cssLink.replaceWith(style);

  const profileUrls = [...new Set(portraits.map(portrait => portrait.querySelector('.text-link').href))];
  const profileLinks = new Map();
  const baseUrls = new WeakMap();
  const main = page.querySelector('main');
  const articles = await Promise.all(profileUrls.map(async url => {
    const file = await fetchFile(url);
    const profile = new DOMParser().parseFromString(await file.text(), 'text/html');
    const article = profile.querySelector('.profile');
    profileLinks.set(url, '#' + article.id);
    article.classList.add('offline-profile');
    const heading = article.querySelector('h1');
    const subheading = profile.createElement('h2');
    subheading.id = heading.id;
    subheading.textContent = heading.textContent;
    heading.replaceWith(subheading);
    const imageLink = article.querySelector('.profile-poster > a');
    imageLink.replaceWith(imageLink.querySelector('img'));
    for (const element of article.querySelectorAll('[href], [src]')) baseUrls.set(element, url);
    return article;
  }));
  const resources = new Map();
  function embed(url) {
    if (!resources.has(url)) {
      resources.set(url, fetchFile(url).then(file => file.blob()).then(readDataUrl));
    }
    return resources.get(url);
  }

  const elements = [page, ...articles].flatMap(root => [...root.querySelectorAll('img[src], a[href]')]);
  await Promise.all(elements.map(async element => {
    const attr = element.tagName === 'IMG' ? 'src' : 'href';
    const value = element.getAttribute(attr);
    if (value.startsWith('#')) return;
    const url = new URL(value, baseUrls.get(element) ?? location.href);
    if (attr === 'src') {
      element.setAttribute('src', await embed(url.href));
    } else if (profileLinks.has(url.href)) {
      element.setAttribute('href', profileLinks.get(url.href));
    } else if (element.hasAttribute('data-original-image')) {
      element.setAttribute('href', await embed(url.href));
      element.setAttribute('download', decodeURIComponent(url.pathname.split('/').pop()));
      element.textContent = 'Originalgrafik herunterladen';
    } else if (url.origin === location.origin) {
      element.setAttribute('href', url.hash || '#inhalt');
    }
  }));

  main.append(...articles);
  return new Blob(['<!doctype html>\n', page.outerHTML], {type: 'text/html;charset=utf-8'});
}

filters.hidden = false;
search.addEventListener('input', filterPortraits);
region.addEventListener('change', filterPortraits);
genus.addEventListener('change', filterPortraits);
document.querySelector('#reset').addEventListener('click', () => {
  search.value = '';
  region.value = '';
  genus.value = '';
  filterPortraits();
  search.focus();
});
filterPortraits();

exportButton.closest('.export-box').hidden = false;
exportButton.addEventListener('click', async () => {
  exportButton.disabled = true;
  exportStatus.textContent = 'Die HTML-Datei wird vorbereitet.';
  try {
    const url = URL.createObjectURL(await createOfflinePage());
    const link = document.createElement('a');
    link.href = url;
    link.download = 'wildleben.html';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    exportStatus.textContent = 'Die HTML-Datei steht zum Download bereit.';
  } catch {
    exportStatus.textContent = 'Der Export ist fehlgeschlagen. Bitte versuche es erneut.';
  } finally {
    exportButton.disabled = false;
  }
});
