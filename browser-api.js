const normalize = value => value.normalize('NFC').toLocaleLowerCase('ru').replaceAll('ё', 'е')
  .replace(/\s*[-‐‑‒–—−﹣－]\s*/gu, '-').replace(/,\s*/gu, ', ').replace(/\s+/gu, ' ').trim().replace(/[.,;]+$/, '').trim();

let catalogPromise;
function loadCatalog() {
  return catalogPromise ??= fetch(new URL('./catalog.json', import.meta.url)).then(response => {
    if (!response.ok) throw new Error('Не удалось открыть каталог.');
    return response.json();
  });
}

export async function request(path, options) {
  const catalog = await loadCatalog();
  const url = new URL(path, 'https://localhost');

  if (url.pathname === '/api/catalog') {
    return {...catalog, figures:catalog.figures.map(({fields, ...figure}) => ({
      ...figure, fields:fields.map(({id, label}) => ({id, label}))
    }))};
  }

  if (url.pathname === '/api/random') {
    const selectedTopics = new Set(url.searchParams.getAll('topic').filter(Boolean));
    const pool = catalog.figures.filter(figure => figure.fields.length && (!selectedTopics.size || selectedTopics.has(figure.topic)));
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, 10).map(({id}) => id);
  }

  if (url.pathname === '/api/check') {
    return JSON.parse(options.body).map(({id, answers}) => {
      const figure = catalog.figures.find(item => item.id === id);
      return {id, fields:figure.fields.map(field => {
        const value = answers[field.id];
        if (!value || !normalize(value)) throw new Error('Заполните все поля перед проверкой.');
        const normalized = normalize(value);
        const correct = [field.answer, ...(field.variants ?? [])]
          .some(answer => normalize(answer) === normalized);
        return {id:field.id, correct, ...(correct ? {} : {answer:field.answer})};
      })};
    });
  }

  throw new Error('Неизвестная операция.');
}
