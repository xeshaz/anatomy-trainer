import {request} from './browser-api.js';
const app = document.querySelector('#app');
const dialog = document.querySelector('#zoom');
const storage = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem('anatomy:v1:' + key)) ?? fallback; }
    catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem('anatomy:v1:' + key, JSON.stringify(value)); } catch {}
  }
};
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
async function start() {
  const {topics, figures} = await request('/api/catalog');
  const topicMap = new Map(topics.map(topic => [topic.id, topic]));
  const figureMap = new Map(figures.map(figure => [figure.id, figure]));
  const drafts = storage.get('drafts', {});
  const practiceResults = {};
  let quiz = storage.get('quiz', null);

  function list(heading, items, topic) {
    const figureUrl = figure => topic ? '#/topic/' + topic.id + '/' + figure.id : '#/figure/' + figure.id;
    app.innerHTML = '<div class="page-head"><a href="#/">Все темы</a><h1>' + escape(heading) + '</h1></div>' +
      '<label class="search">Поиск по номеру рисунка<input id="search" type="search" placeholder="Например, 2-20"></label><ul class="figures" id="list"></ul>';
    const listNode = app.querySelector('#list');
    const show = query => {
      const shown = items.filter(figure => figure.number.toLowerCase().includes(query.trim().toLowerCase().replace(/\s/g,'')));
      listNode.innerHTML = shown.map(figure => '<li><a href="' + figureUrl(figure) + '"><img loading="lazy" src="./images/' + escape(figure.image) + '" alt=""><strong>Рис. ' + escape(figure.number) + '</strong>' +
        (topic ? '' : '<small>' + escape(topicMap.get(figure.topic).title) + '</small>') + '</a></li>').join('');
      if (!shown.length) listNode.innerHTML = '<li>Рисунки с таким номером не найдены.</li>';
    };
    show('');
    app.querySelector('#search').oninput = event => show(event.target.value);
  }

  function tally(results) {
    const fields = results.flatMap(result => {
      const fieldIds = new Set(figureMap.get(result.id)?.fields.map(field => field.id));
      return result.fields.filter(field => fieldIds.has(field.id));
    });
    return {correct: fields.filter(field => field.correct).length, total: fields.length};
  }

  function score(results) {
    const {correct, total} = tally(results);
    return correct + ' из ' + total;
  }

  const percent = ({correct, total}) => Math.round(100 * correct / total);

  function recordProgress(results) {
    const progress = storage.get('progress', {});
    for (const result of results) {
      const current = tally([result]);
      if (!current.total) continue;
      const previous = progress[result.id];
      progress[result.id] = {
        attempts: (previous?.attempts ?? 0) + 1,
        first: previous?.first ?? current,
        latest: current,
        best: !previous || percent(current) >= percent(previous.best) ? current : previous.best,
      };
    }
    storage.set('progress', progress);
  }

  function showProgress() {
    const progress = storage.get('progress', {});
    const completed = figures.filter(figure => Object.hasOwn(progress, figure.id));
    const details = topics.map(topic => {
      const items = completed.filter(figure => figure.topic === topic.id);
      if (!items.length) return '';
      return '<section class="progress-topic"><h2>' + escape(topic.title) + '</h2><ul class="topics">' +
        items.map(figure => {
          const {first, latest, best, attempts} = progress[figure.id];
          const change = percent(latest) - percent(first);
          const trend = attempts > 1 ? ' · ' + (change > 0 ? '+' : '') + change + ' п. п.' : '';
          return '<li><a href="#/figure/' + figure.id + '"><strong>Рис. ' + escape(figure.number) +
            '</strong><small>Первый раз: ' + percent(first) + '% · Сейчас: ' + percent(latest) + '%' + trend +
            '</small><small>Лучший: ' + percent(best) + '% · Попытки: ' + attempts + '</small></a></li>';
        }).join('') + '</ul></section>';
    }).join('');
    app.innerHTML = '<div class="page-head"><h1>Мой прогресс</h1><p>Проверено рисунков: ' +
      completed.length + ' из ' + figures.length + '</p><p>Результаты сохраняются в этом браузере.</p></div>' +
      (details || '<p>Здесь появятся результаты после первой проверки.</p><div class="actions"><a class="button" href="#/">Выбрать тему</a></div>');
  }

  function exercise(figure, ids, index, mode, topic) {
    const random = mode === 'quiz';
    const base = random ? '#/quiz/' : '#/topic/' + topic.id + '/';
    const url = i => base + (random ? i + 1 : ids[i]);
    const back = random ? '#/random' : mode === 'topic' ? '#/topic/' + topic.id : '#/figures';
    const values = random ? (quiz.answers[figure.id] ??= {}) : (drafts[figure.id] ??= {});
    const results = random ? quiz.results : practiceResults[figure.id];
    const grading = results?.find(result => result.id === figure.id);
    const marks = new Map(grading?.fields.map(field => [field.id, field]));
    const allFilled = ids.every(id => figureMap.get(id).fields.every(field => (quiz?.answers[id]?.[field.id] ?? '').trim()));
    const canNavigate = mode !== 'single';
    app.innerHTML = '<div class="page-head"><a href="' + back + '">' + (random ? 'К настройкам теста' : 'К списку рисунков') + '</a><h1>Рис. ' + escape(figure.number) + '</h1><p>' + escape(topic.title) + '</p></div>' +
      (canNavigate ? '<nav class="step" aria-label="Навигация по рисункам">' +
        (index > 0 ? '<a href="' + url(index - 1) + '">Предыдущий</a>' : '') +
        '<span>' + (index + 1) + ' из ' + ids.length + '</span>' +
        (index < ids.length - 1 ? '<a href="' + url(index + 1) + '">Следующий</a>' : '') + '</nav>' : '') +
      (random ? '<nav class="positions" aria-label="Номера заданий">' + ids.map((id, i) => '<a href="' + url(i) + '"' +
        (i === index ? ' aria-current="page"' : '') + '>' + (i + 1) + '</a>').join('') + '</nav>' : '') +
      '<div class="exercise"><figure><button id="enlarge" type="button" aria-label="Увеличить рисунок"><img src="./images/' + escape(figure.image) + '" alt="Рисунок ' + escape(figure.number) + '"></button><figcaption>Нажмите на рисунок, чтобы увеличить</figcaption></figure>' +
      '<form id="answers"><h2>' + (grading ? 'Результат · ' + score([grading]) : 'Ответы по меткам') + '</h2>' +
      figure.fields.map(field => {
        const mark = marks.get(field.id);
        return '<label class="answer">' + escape(field.label) + '<input name="' + field.id + '" required maxlength="400" value="' + escape(values[field.id] ?? '') + '"' +
          (mark ? ' readonly' : '') + '>' + (mark ? mark.correct ? '<span class="right">Верно</span>' :
            '<span class="wrong">Правильный ответ: ' + escape(mark.answer) + '</span>' : '') + '</label>';
      }).join('') +
      (grading ? random ? '<a class="button" href="#/quiz/results">К результатам теста</a>' : '<button type="button" id="retry">Повторить рисунок</button>' :
        figure.fields.length ? '<button id="check" type="submit"' + (random && !allFilled ? ' disabled' : '') + '>' + (random ? 'Сдать тест' : 'Проверить') + '</button>' +
          (random ? '<p id="hint">' + (allFilled ? '' : 'Заполните все поля во всех рисунках.') + '</p>' : '') :
          '<p>Для этого рисунка автоматическая проверка недоступна.</p>') +
      '<p id="error" role="alert"></p></form></div>';

    app.querySelector('#enlarge').onclick = () => {
      dialog.querySelector('img').src = './images/' + figure.image;
      dialog.showModal();
    };
    const form = app.querySelector('#answers');
    if (grading) {
      if (!random) app.querySelector('#retry').onclick = () => {
        delete drafts[figure.id];
        delete practiceResults[figure.id];
        storage.set('drafts', drafts);
        render();
      };
      return;
    }
    form.oninput = event => {
      values[event.target.name] = event.target.value;
      storage.set(random ? 'quiz' : 'drafts', random ? quiz : drafts);
      if (random) {
        const ready = ids.every(id => figureMap.get(id).fields.every(field => (quiz.answers[id]?.[field.id] ?? '').trim()));
        form.querySelector('#check').disabled = !ready;
        form.querySelector('#hint').textContent = ready ? '' : 'Заполните все поля во всех рисунках.';
      }
    };
    form.onsubmit = async event => {
      event.preventDefault();
      const button = form.querySelector('#check');
      if (!button || button.disabled) return;
      button.disabled = true;
      const attempt = quiz;
      try {
        const result = await request('/api/check', {
          method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify((random ? ids : [figure.id]).map(id => ({
            id, answers: random ? attempt.answers[id] : {...values}
          })))
        });
        if (random && attempt === quiz) {
          recordProgress(result);
          quiz.results = result;
          storage.set('quiz', quiz);
          location.hash = '#/quiz/results';
        } else if (!random) {
          recordProgress(result);
          practiceResults[figure.id] = result;
          if (form.isConnected) render();
        }
      } catch (error) {
        form.querySelector('#error').textContent = error.message;
        button.disabled = false;
      }
    };
  }

  function render() {
    const [page, id, third] = location.hash.slice(2).split('/');
    if (!page) {
      app.innerHTML = '<div class="page-head hero"><h1>Тренажёр по анатомии</h1><p>Выберите тему и подпишите отмеченные структуры на рисунках.</p><div class="actions"><a class="button" href="#/random">Случайный тест</a><a href="#/figures">Открыть все рисунки</a></div></div>' +
        '<h2>Темы</h2><ul class="topics">' + topics.map(topic => '<li><a href="#/topic/' + topic.id + '"><strong>' + escape(topic.title) + '</strong><small>Рисунков: ' + figures.filter(figure => figure.topic === topic.id).length + '</small></a></li>').join('') + '</ul>';
    } else if (page === 'progress') {
      showProgress();
    } else if (page === 'figures') {
      list('Все рисунки', figures);
    } else if (page === 'topic' && topicMap.has(id)) {
      const topic = topicMap.get(id);
      const subset = figures.filter(figure => figure.topic === id);
      if (third && subset.some(figure => figure.id === third)) {
        exercise(figureMap.get(third), subset.map(figure => figure.id), subset.findIndex(figure => figure.id === third), 'topic', topic);
      } else list(topic.title, subset, topic);
    } else if (page === 'figure' && figureMap.has(id)) {
      const figure = figureMap.get(id);
      exercise(figure, [id], 0, 'single', topicMap.get(figure.topic));
    } else if (page === 'random') {
      app.innerHTML = '<div class="page-head"><h1>Случайный тест</h1><p>До 10 разных рисунков. Проверка после заполнения всех ответов.</p></div>' +
        '<form id="settings"><fieldset class="topic-options"><legend>Темы теста</legend>' +
        '<p>Выберите одну или несколько тем. Если ничего не отметить, тест будет по всему атласу.</p>' +
        topics.map(topic => '<label><input type="checkbox" name="topic" value="' + topic.id + '"' +
          (quiz?.topicIds?.includes(topic.id) ? ' checked' : '') + '> ' + escape(topic.title) + '</label>').join('') +
        '</fieldset>' +
        '<div class="actions"><button>Начать новый тест</button>' +
        (quiz ? '<a href="#/quiz/' + (quiz.results ? 'results">Последний результат' : (quiz.position ?? 1) + '">Продолжить тест') + '</a>' : '') +
        '</div><p role="alert" id="error"></p></form>';
      app.querySelector('#settings').onsubmit = async event => {
        event.preventDefault();
        const form = event.currentTarget;
        form.querySelector('button').disabled = true;
        try {
          const selection = new FormData(form);
          const ids = await request('/api/random?' + new URLSearchParams(selection));
          if (!ids.length) throw new Error('В выбранных темах нет рисунков для теста.');
          quiz = {ids, answers:{}, position:1, topicIds:selection.getAll('topic')};
          storage.set('quiz', quiz);
          location.hash = '#/quiz/1';
        } catch (error) {
          form.querySelector('#error').textContent = error.message;
          form.querySelector('button').disabled = false;
        }
      };
    } else if (page === 'quiz' && quiz?.ids.every(id => figureMap.has(id))) {
      if (id === 'results' && quiz.results) {
        app.innerHTML = '<div class="page-head"><h1>Результат теста</h1><p>Верных ответов: ' + score(quiz.results) + '</p></div><ul class="topics">' +
          quiz.results.map((result, index) => '<li><a href="#/quiz/' + (index + 1) + '"><strong>Рис. ' + escape(figureMap.get(result.id).number) + '</strong><small>' + score([result]) + '</small></a></li>').join('') +
          '</ul><a class="button" href="#/random">Новый тест</a>';
      } else {
        const index = Number(id) - 1;
        const figure = figureMap.get(quiz.ids[index]);
        if (!figure) { location.replace('#/random'); return; }
        quiz.position = index + 1;
        storage.set('quiz', quiz);
        exercise(figure, quiz.ids, index, 'quiz', topicMap.get(figure.topic));
      }
    } else {
      app.innerHTML = '<h1>Страница отсутствует</h1><a href="#/">Вернуться к темам</a>';
    }
  }

  addEventListener('hashchange', () => { if (dialog.open) dialog.close(); render(); window.scrollTo(0, 0); });
  render();
}
start().catch(error => { app.textContent = 'Не удалось загрузить каталог. ' + error.message; });
