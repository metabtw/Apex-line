import {
  launchBonus, leagues, liveries, nextSeason, parsePilot, pointsFor,
  racesPerSeason, recordFinish, recordReaction, seasonSummary,
} from './career.js';
import { loadGame, newWeekend, saveGame } from './game-save.js';
import { createRace, resolve, standings, step } from './race.js';
import type { Action, Tyre } from './race.js';

const tyreInfo = {
  soft: { name: 'Yumuşak', color: '#ff6e68', help: 'Kuru pistte en hızlı lastik. Çabuk aşınır.' },
  medium: { name: 'Orta', color: '#f1c453', help: 'Kuru pistte hız ve dayanıklılık dengesi.' },
  hard: { name: 'Sert', color: '#f4f3ef', help: 'Daha yavaş ama uzun süre dayanır.' },
  wet: { name: 'Yağmur', color: '#8acfff', help: 'Islak pistte tutuş sağlar. Kuruda yavaş kalır.' },
} satisfies Record<Tyre, { name: string; color: string; help: string }>;

const driverNames = [
  'Sen', 'Mira Vento', 'Leon Ravel', 'Ari Solen', 'Nika Verdan',
  'Teo Varen', 'Ada Koral', 'Noa Serran', 'Eli Arden', 'Lina Aster',
  'Kai Doren', 'Ivo Mercer', 'Alba Neris', 'Milo Duran', 'Sera Vale',
  'Juno Castel', 'Rin Lasen', 'Emil Varo', 'Eda Rivan', 'Sami Toren',
];

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element: ${id}`);
  return node as T;
}

const control = element('control');
const announcement = element('announcement');
const storage = {
  getItem: (key: string) => localStorage.getItem(key),
  setItem: (key: string, value: string) => localStorage.setItem(key, value),
};
const game = loadGame(storage);
let { weekend, career, pilot, guideSeen } = game;
let overlay: 'profile' | 'guide' | 'training' | null = null;
let returnToGuide = false;
const trainingAttempts = 3;
let trainingResults: Array<number | null> = [];
let trainingFeedback = '';
let paused = true;
let lapTimer: number | undefined;
let frame: number | undefined;
let minigame = false;
let pitTyre: Tyre | null = null;
let report = '';

function persist() {
  saveGame(storage, { weekend, career, pilot, guideSeen });
}

function updateHeader() {
  const showRace = !!pilot && guideSeen && !overlay && weekend.stage !== 'career';
  element('series').textContent = showRace ? 'YARIŞ HAFTA SONU' : 'PİLOT KARİYERİ';
  element('telemetry').hidden = !showRace;
  element('weather').hidden = !showRace;
  element('race-progress').hidden = !showRace || !weekend.race;
  element('circuit').classList.toggle('compact', !showRace && (!pilot || !guideSeen || !!overlay));
  element('pilot-tag').hidden = !pilot;
  if (pilot) {
    element('pilot-name').textContent = `${pilot.firstName} ${pilot.lastName}`;
    element('pilot-number').textContent = String(pilot.number).padStart(2, '0');
    document.documentElement.style.setProperty('--pilot-color', liveries[pilot.livery].hex);
  }
}

function updateTelemetry() {
  const race = pilot && guideSeen && !overlay ? weekend.race : null;
  const lap = race?.lap ?? 0;
  const weather = element('weather');
  weather.textContent = race?.wet ? 'Islak pist' : 'Kuru pist';
  weather.classList.toggle('wet', !!race?.wet);
  element('lap').textContent = String(lap).padStart(2, '0');
  element<HTMLProgressElement>('progress').value = lap;

  const order = race ? standings(race) : [];
  const index = order.findIndex(driver => driver.id === 0);
  const player = order[index];
  const ahead = order[index - 1];
  element('position').textContent = player ? `P${index + 1}` : '—';
  element('wear').innerHTML = `${Math.round(player?.wear ?? 100)}<span>%</span>`;
  element('gap').textContent = ahead && player ? `+${(player.time - ahead.time).toFixed(1)} sn` : '—';
  const timing = element('timing-title').closest('section')!;
  timing.hidden = !race;
  element('timing-mode').textContent = race?.phase === 'finished' ? 'FİNİŞ' : race?.phase === 'start' ? 'BAŞLANGIÇ' : 'YARIŞ';
  const start = Math.max(0, Math.min(index - 1, order.length - 3));
  const visible = race?.phase === 'finished' ? order : order.slice(start, start + 3);
  element('order').innerHTML = visible.map((driver, offset) => {
    const rank = (race?.phase === 'finished' ? 0 : start) + offset + 1;
    const gap = driver.time - order[0]!.time;
    return `<li class="${driver.id === 0 ? 'player' : ''}"><span>P${rank}</span>
      <span>${driver.id === 0 ? '<span class="race-driver"></span>' : driverNames[driver.id]}</span>
      <span>${rank === 1 ? 'Lider' : `+${gap.toFixed(2)} sn`}</span></li>`;
  }).join('');
  const playerRow = element('order').querySelector('.race-driver');
  if (playerRow && pilot) playerRow.textContent = `${pilot.firstName} ${pilot.lastName}`;
}

function button(label: string, id = 'primary', css = 'primary') {
  return `<button type="button" class="${css}" id="${id}">${label}</button>`;
}

function onClick(id: string, action: () => void) {
  element(id).addEventListener('click', action);
}

function panel(kicker: string, title: string, description: string, content: string) {
  control.innerHTML = `<div class="control-heading"><h2>${title}</h2><span class="eyebrow">${kicker}</span></div>
    <p id="control-description">${description}</p>${content}`;
}

function tyreButtons(chosen: Tyre) {
  return `<fieldset class="tyres" aria-describedby="tyre-tip"><legend>Lastik türü</legend>
    ${Object.entries(tyreInfo).map(([key, tyre]) =>
      `<button type="button" class="tyre" data-tyre="${key}" aria-pressed="${key === chosen}"
        style="--tyre:${tyre.color}">${tyre.name}</button>`).join('')}
    </fieldset><p class="tyre-tip" id="tyre-tip" role="status">${tyreInfo[chosen].help}</p>`;
}

function onTyres(select: (tyre: Tyre) => void) {
  const buttons = Array.from(control.querySelectorAll<HTMLButtonElement>('[data-tyre]'));
  for (const item of buttons) {
    item.addEventListener('click', () => {
      const tyre = item.dataset.tyre as Tyre;
      select(tyre);
      for (const choice of buttons) choice.setAttribute('aria-pressed', String(choice === item));
      element('tyre-tip').textContent = tyreInfo[tyre].help;
    });
  }
}

function announce(message: string) {
  announcement.textContent = message;
}

function draw(focus = false) {
  updateHeader();
  updateTelemetry();
  renderControl();
  if (focus) focusControl();
}

function focusControl() {
  const button = control.querySelector<HTMLButtonElement>('#primary') ?? control.querySelector('button');
  button?.focus({ preventScroll: true });
}

function profileForm() {
  const editing = !!pilot;
  panel('PİLOT', editing ? 'Pilotunu düzenle' : 'Pilotunu oluştur',
    'Adın, soyadın ve numaran yarış ekranında görünecek.',
    `<form id="pilot-form" class="pilot-form">
      <div class="form-pair">
        <label>Ad<input id="first-name" type="text" autocomplete="given-name" maxlength="32" required></label>
        <label>Soyad<input id="last-name" type="text" autocomplete="family-name" maxlength="32" required></label>
      </div>
      <label class="number-field">Yarış numarası <input id="race-number" type="number" min="1" max="99" inputmode="numeric" required></label>
      <fieldset class="liveries"><legend>Pilot rengi</legend>${Object.entries(liveries).map(([key, livery]) =>
        `<label style="--livery:${livery.hex}"><input type="radio" name="livery" value="${key}"><span>${livery.name}</span></label>`
      ).join('')}</fieldset>
      <p class="form-error" id="form-error" role="alert" hidden></p>
      <button type="submit" class="primary" id="primary">${editing ? 'Kaydet' : 'Pilotumu oluştur'}</button>
      ${editing ? button('Vazgeç', 'back', 'secondary back') : ''}
    </form>`);
  const form = element<HTMLFormElement>('pilot-form');
  const firstName = element<HTMLInputElement>('first-name');
  const lastName = element<HTMLInputElement>('last-name');
  const number = element<HTMLInputElement>('race-number');
  firstName.value = pilot?.firstName ?? '';
  lastName.value = pilot?.lastName ?? '';
  number.value = String(pilot?.number ?? 27);
  form.querySelector<HTMLInputElement>(`input[value="${pilot?.livery ?? 'red'}"]`)!.checked = true;
  if (editing) onClick('back', closeOverlay);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const profile = parsePilot({
      firstName: firstName.value,
      lastName: lastName.value,
      number: number.valueAsNumber,
      livery: new FormData(form).get('livery'),
    });
    if (!profile) {
      const error = element('form-error');
      error.hidden = false;
      error.textContent = 'Geçerli bir ad, soyad ve 1–99 arasında bir yarış numarası gir.';
      return;
    }
    pilot = profile;
    overlay = null;
    persist();
    draw(true);
  });
}

function closeOverlay() {
  stopMinigame();
  overlay = null;
  draw(true);
}

function guide() {
  const tyreGuide = Object.values(tyreInfo).map(tyre =>
    `<div><dt style="--tyre:${tyre.color}">${tyre.name}</dt><dd>${tyre.help}</dd></div>`).join('');
  panel('ÖĞRETİCİ', 'İlk yarışa hazırlan',
    'Önce lastiğini seç. Sıralama turunda üç yeşil bölgeyi yakalayarak başlangıç sıranı belirle.',
    `<dl class="tyre-guide">${tyreGuide}</dl>
    <p>Refleks antrenmanında kırmızı ışıkların sönmesini bekle ve dokun. Üç denemen var. Erken dokunursan bir sonraki denemeye geçersin.</p>
    <details class="race-guide"><summary>Yarışta kontrol ne zaman bana geçer?</summary>
      <ul><li>Virajda basılı tut, ibre yeşile gelince bırak.</li>
      <li>Düzlükte öndeki pilota yaklaşınca basılı tut ve yeşilde yana kaydır.</li>
      <li>Hava değişirse ya da lastikler aşınırsa yeni lastik takabilir veya pistte kalabilirsin.</li></ul>
    </details>
    ${button('Refleks antrenmanını dene')}
    ${button(guideSeen ? 'Kariyere dön' : weekend.stage === 'race' ? 'Kayıtlı yarışa dön' : 'Rehberi tamamla',
      'guide-done', 'secondary back')}`);
  onClick('primary', openTraining);
  onClick('guide-done', () => {
    guideSeen = true;
    persist();
    closeOverlay();
  });
}

function openTraining() {
  if (overlay !== 'training') returnToGuide = overlay === 'guide' || !guideSeen;
  overlay = 'training';
  trainingResults = [];
  trainingFeedback = '';
  draw(true);
}

function training() {
  const finished = trainingResults.length === trainingAttempts;
  const best = career.bestReaction === null ? 'En iyi tepki: —' : `En iyi tepki: ${career.bestReaction} ms`;
  const bonus = launchBonus(career);
  const attempts = trainingResults.map((result, index) =>
    `<li><span>${index + 1}. deneme</span><strong>${result === null ? 'Geçersiz' : `${result} ms`}</strong></li>`).join('');
  panel('ANTRENMAN', finished ? 'Antrenman tamamlandı' : 'Refleks antrenmanı',
    trainingFeedback || 'Işıklar sönüp “Şimdi dokun” yazınca düğmeye olabildiğince hızlı dokun.',
    `<ul class="drill-results">${attempts}</ul><p>${best}${bonus ? ` · Kalkışta +${bonus} ms tolerans` :
      ' · 500 ms veya altında tepkiyle kalkış bonusu kazan.'}</p>
    ${button(finished ? 'Tekrar antrenman yap' : trainingResults.length ? 'Sonraki deneme' : 'Antrenmana başla')}
    ${button('Geri dön', 'leave-training', 'secondary back')}`);
  onClick('primary', finished ? openTraining : () => startLights(true));
  onClick('leave-training', () => {
    stopMinigame();
    overlay = returnToGuide ? 'guide' : null;
    draw(true);
  });
}

function careerHome() {
  const league = leagues[career.league]!;
  const summary = seasonSummary(career);
  const nextLeague = leagues[career.league + 1];
  const title = summary.complete ? 'Sezon tamamlandı' : league.name;
  const description = !summary.complete ? `Üç yarışın ikisinde ilk ${summary.target} içinde bitir.` :
    !summary.qualified ? `Hedefe ${summary.hits} yarışta ulaştın. Yeni sezonda ${league.name} liginde tekrar dene.` :
    nextLeague ? `Takım hedefini tutturdun. Sıradaki lig ${nextLeague.name}.` : 'Apex 1 sezon hedefini tamamladın.';
  panel(`SEZON ${career.season}`, title, description,
    `<dl class="career-stats">
      <div><dt>YARIŞ</dt><dd>${career.results.length}<small> / ${racesPerSeason}</small></dd></div>
      <div><dt>PUAN</dt><dd>${summary.points}</dd></div>
      <div><dt>HEDEF</dt><dd>${summary.hits}<small> / 2</small></dd></div>
    </dl>
    ${career.results.length ? `<ul class="drill-results season-results" aria-label="Sezon yarış sonuçları">
      ${career.results.map((rank, index) =>
        `<li><span>${index + 1}. yarış</span><strong>P${rank} · ${pointsFor(rank)} puan</strong></li>`).join('')}</ul>` : ''}
    ${button(summary.complete ? 'Yeni sezona geç' : 'Garaja git')}
    <div class="action-row career-actions">
      ${button('Antrenman', 'training', 'secondary')}
      ${button('Pilotum', 'profile', 'secondary')}
      ${button('Rehber', 'guide', 'secondary')}
    </div>`);
  onClick('primary', () => {
    if (summary.complete) career = nextSeason(career);
    else weekend.stage = 'garage';
    persist();
    draw(true);
  });
  onClick('training', openTraining);
  onClick('profile', () => {
    overlay = 'profile';
    draw(true);
  });
  onClick('guide', () => {
    overlay = 'guide';
    draw(true);
  });
}

function renderControl() {
  const race = weekend.race;
  if (!pilot || overlay === 'profile') return profileForm();
  if (overlay === 'training') return training();
  if (!guideSeen || overlay === 'guide') return guide();
  if (weekend.stage === 'career') return careerHome();
  if (weekend.stage === 'garage') {
    panel('GARAJ', 'Yarışa hazırlan', 'Zemin kuru. Sıralama turuna çıkmadan önce lastiğini seç.',
      tyreButtons(weekend.tyre) + button('Sıralamaya geç <span class="arrow" aria-hidden="true">→</span>') +
      button('Kariyere dön', 'back', 'secondary back'));
    onTyres(tyre => {
      weekend.tyre = tyre;
      persist();
    });
    onClick('primary', () => {
      weekend.stage = 'qualifying';
      persist();
      draw(true);
    });
    onClick('back', () => {
      weekend.stage = 'career';
      persist();
      draw(true);
    });
    return;
  }

  if (weekend.stage === 'qualifying') {
    panel('SIRALAMA', 'Bir tur, üç dokunuş', 'İbre yeşil bölgeye geldiğinde dokun. 10 saniyelik turdaki başarın, yarışa kaçıncı başlayacağını belirler.',
      button('Sıralama turuna çık') + button('Garaja dön', 'back', 'secondary back'));
    onClick('primary', qualifying);
    onClick('back', () => {
      weekend.stage = 'garage';
      persist();
      draw(true);
    });
    return;
  }

  if (!race) return;
  if (race.phase === 'finished') {
    const rank = standings(race).findIndex(driver => driver.id === 0) + 1;
    const { target } = seasonSummary(career);
    const result = weekend.counted ? `${pointsFor(rank)} puan · ${rank <= target ?
      'Takım hedefine ulaştın.' : `Takım hedefi ilk ${target}.`}` : '60 tur tamamlandı.';
    panel('FİNİŞ', `Yarışı ${rank}. bitirdin`, result, button('Kariyere dön'));
    onClick('primary', () => {
      weekend = newWeekend('career', weekend.tyre);
      report = '';
      persist();
      draw(true);
    });
  } else if (race.pending === 'start') {
    panel('KALKIŞ', 'Kalkışa hazır ol', 'Beş kırmızı ışık söndüğünde dokun. Erken kalkış 5 saniye ceza getirir.',
      button('Kalkış ışıklarını başlat'));
    onClick('primary', () => startLights(false));
  } else if (race.pending === 'apex') {
    panel('VİRAJ', 'Virajı içten al', 'Viraja girerken basılı tut. İbre yeşil bölgeye gelince bırak.',
      button('Viraja gir'));
    onClick('primary', apex);
  } else if (race.pending === 'drs') {
    panel('GEÇİŞ', 'Öndeki pilotu geç', 'Düzlükte hızlanmak için basılı tut. İbre yeşile gelince sağa veya sola kaydır.',
      button('Atağa hazırlan'));
    onClick('primary', drs);
  } else if (race.pending === 'pit') {
    const tyre = pitTyre ?? (race.wet ? 'wet' : 'medium');
    const mismatch = race.wet !== (race.drivers[0]!.tyre === 'wet');
    panel('TAKIM TELSİZİ', 'Lastik değiştirelim mi?',
      mismatch ? `Zemin ${race.wet ? 'ıslandı. Yağmur lastiği daha iyi tutuş sağlar.' : 'kurudu. Kuru zemin lastikleri daha hızlı.'}` :
        'Lastikler aşındı. Yeni lastik takabilir veya pistte kalabilirsin.',
      tyreButtons(tyre) + `<div class="action-row">${button('Lastik değiştir')}${button('Pistte kal', 'stay-out', 'secondary')}</div>`);
    onTyres(chosen => { pitTyre = chosen; });
    onClick('primary', () => pitStop(pitTyre ?? tyre));
    onClick('stay-out', () => commitAction({ score: 0, stayOut: true }, 'Pistte kaldın.'));
  } else {
    const description = report || `Lastik: ${tyreInfo[race.drivers[0]!.tyre].name}. Kontrol sana geçince yarış duraklar.`;
    panel(paused ? 'BEKLEMEDE' : 'CANLI', paused ? 'Yarış duraklatıldı' : 'Yarış devam ediyor', description,
      button(paused ? 'Yarışa devam et' : 'Duraklat', 'primary', paused ? 'primary' : 'secondary'));
    onClick('primary', () => {
      paused = !paused;
      scheduleLap();
      draw(true);
    });
  }
}

function scheduleLap() {
  window.clearTimeout(lapTimer);
  if (paused || document.hidden || weekend.race?.phase !== 'racing') return;
  lapTimer = window.setTimeout(() => {
    if (document.hidden || paused || weekend.race?.phase !== 'racing') return;
    const updated = step(weekend.race);
    weekend.race = updated;
    if (updated.phase === 'finished' && !weekend.counted && !seasonSummary(career).complete) {
      const rank = standings(updated).findIndex(driver => driver.id === 0) + 1;
      career = recordFinish(career, rank);
      weekend.counted = true;
    }
    persist();
    updateTelemetry();
    if (weekend.race.phase !== 'racing') {
      paused = true;
      renderControl();
      announce(control.querySelector('h2')?.textContent ?? '');
      if (document.activeElement === document.body) focusControl();
      return;
    }
    scheduleLap();
  }, 750);
}

function commitAction(action: Action, message: string) {
  if (!weekend.race?.pending) return;
  weekend.race = resolve(weekend.race, action);
  pitTyre = null;
  report = message;
  paused = false;
  persist();
  announce(message);
  draw(true);
  scheduleLap();
}

function stopMinigame() {
  minigame = false;
  if (frame !== undefined) cancelAnimationFrame(frame);
  frame = undefined;
}

function animate(update: (now: number) => void) {
  if (!minigame) return;
  frame = requestAnimationFrame(now => {
    if (document.hidden || !minigame) return;
    update(now);
    animate(update);
  });
}

function finishMinigame(action: Action, message: string) {
  if (!minigame || document.hidden) return;
  stopMinigame();
  commitAction(action, message);
}

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value));
}

function accuracy(elapsed: number, target: number, tolerance: number) {
  return clamp01(1 - Math.abs(elapsed - target) / tolerance);
}

function meter(duration: number, targets: readonly number[], windowSize: number) {
  return `<div class="meter" aria-hidden="true">${targets.map(target =>
    `<i class="target" style="left:${100 * (target - windowSize) / duration}%;
      width:${200 * windowSize / duration}%"></i>`).join('')}<i class="marker" id="marker"></i></div>`;
}

function moveMarker(marker: HTMLElement, elapsed: number, duration: number) {
  marker.style.left = `calc(${100 * clamp01(elapsed / duration)}% - ${3 * clamp01(elapsed / duration)}px)`;
}

function timingButton(label: string, action: () => void) {
  const input = element<HTMLButtonElement>('primary');
  input.textContent = label;
  input.addEventListener('click', action);
  input.addEventListener('keydown', event => {
    if (event.repeat && (event.key === ' ' || event.key === 'Enter')) event.preventDefault();
  });
  input.focus({ preventScroll: true });
}

function qualifying() {
  minigame = true;
  const duration = 10_000;
  const targets = [2400, 5100, 8050];
  const scores = [0, 0, 0];
  const attempted = new Set<number>();
  panel('SIRALAMA', 'Yeşil bölgeyi yakala', 'İbre her yeşil bölgeye geldiğinde bir kez dokun.',
    meter(duration, targets, 480) + button('Dokun'));
  const marker = element('marker');
  const begin = performance.now();
  timingButton('Dokun', () => {
    const elapsed = performance.now() - begin;
    const sector = elapsed < 3750 ? 0 : elapsed < 6600 ? 1 : 2;
    if (attempted.has(sector) || elapsed >= duration) return;
    attempted.add(sector);
    scores[sector] = accuracy(elapsed, targets[sector]!, 700);
    element('control-description').textContent = `${sector + 1}. bölüm: %${Math.round(scores[sector]! * 100)} isabet`;
  });
  animate(now => {
    const elapsed = now - begin;
    moveMarker(marker, elapsed, duration);
    if (elapsed < duration) return;
    stopMinigame();
    const mean = scores.reduce((sum, score) => sum + score, 0) / targets.length;
    const grid = 20 - Math.round(19 * mean);
    weekend.race = createRace(weekend.seed, grid, weekend.tyre);
    weekend.stage = 'race';
    persist();
    announce(`Sıralama tamamlandı. Yarışa ${grid}. başlayacaksın.`);
    draw(true);
  });
}

function startLights(practice: boolean) {
  minigame = true;
  const count = practice ? 3 : 5;
  const countdown = practice ? 1100 : 2100;
  const lightOut = countdown + 350 + Math.random() * 1500;
  const label = practice ? 'Dokun' : 'Kalkış yap';
  panel(practice ? `DENEME ${trainingResults.length + 1} / ${trainingAttempts}` : 'KALKIŞ',
    'Işıklar sönünce dokun', 'Kırmızı ışıkları bekle.',
    `<div class="lights" aria-hidden="true">${'<i></i>'.repeat(count)}</div>` +
    button(label) + (practice ? button('Denemeyi iptal et', 'cancel-drill', 'secondary back') : ''));
  if (practice) onClick('cancel-drill', () => {
    stopMinigame();
    draw(true);
  });
  const lights = Array.from(control.querySelectorAll('.lights i'));
  const caption = element('control-description');
  const begin = performance.now();
  let greenAt: number | undefined;

  const finish = (reaction: number | null, early = false) => {
    if (!minigame || document.hidden) return;
    if (practice) {
      const milliseconds = reaction === null ? null : Math.round(reaction);
      trainingResults.push(milliseconds);
      if (milliseconds !== null) {
        const updated = recordReaction(career, milliseconds);
        trainingFeedback = `Tepkin ${milliseconds} ms.${updated !== career ? ' Yeni en iyi süren!' : ''}`;
        career = updated;
        persist();
      } else {
        trainingFeedback = early ? 'Erken dokundun. Işıklar sönene kadar bekle.' : 'Süre doldu. Bir sonraki ışığı daha hızlı yakala.';
      }
      stopMinigame();
      announce(trainingFeedback);
      draw(true);
      return;
    }
    const score = reaction === null ? 0 : clamp01(1 - Math.max(0, reaction - 300 - launchBonus(career)) / 650);
    const message = early ? 'Erken kalkış. 5 saniye ceza.' : reaction === null
      ? 'Kalkış gecikti.' : `Kalkış tepkin: ${Math.round(reaction)} ms.`;
    finishMinigame({ score, falseStart: early }, message);
  };

  timingButton(label, () => {
    if (greenAt === undefined) {
      finish(null, true);
      return;
    }
    const reaction = performance.now() - greenAt;
    finish(reaction > 1700 ? null : Math.max(0, reaction));
  });
  animate(now => {
    const elapsed = now - begin;
    for (const [index, light] of lights.entries()) {
      light.classList.toggle('on', elapsed >= index * (countdown / count) && elapsed < lightOut);
    }
    if (elapsed >= lightOut && greenAt === undefined) {
      greenAt = now;
      caption.textContent = 'ŞİMDİ DOKUN';
      caption.classList.add('go');
      announce('Işıklar söndü.');
    }
    if (greenAt !== undefined && now - greenAt >= 1700) finish(null);
  });
}

function apex() {
  holdChallenge('apex', 1700, 1120, 230, 'Viraja basılı gir', 'İbre yeşil bölgedeyken bırak.',
    elapsed => {
      const score = accuracy(elapsed, 1120, 550);
      finishMinigame({ score }, score < 0.35 ? 'Virajda lastiklerin kilitlendi ve aşındı.' :
        'Virajı tamamladın.');
    });
}

function drs() {
  holdChallenge('drs', 2100, 1480, 320, 'Hızlan ve kaydır',
    'Yeşildeyken sağa veya sola kaydır. Klavyede basılı tutarken ok tuşunu kullan.',
    (elapsed, swiped) => {
      const score = swiped ? accuracy(elapsed, 1480, 650) : 0;
      finishMinigame({ score }, score > 0.3 ? 'Hızlandın, öndeki pilotla fark kapandı.' : 'Geçiş fırsatı kaçtı.');
    });
}

function holdChallenge(
  kind: 'apex' | 'drs', duration: number, target: number, windowSize: number,
  title: string, description: string, complete: (elapsed: number, swiped: boolean) => void,
) {
  minigame = true;
  const ring = kind === 'apex' ? '<i class="apex-ring"></i>' : '';
  panel('MÜDAHALE', title, description,
    `<div class="scene ${kind}" id="scene" aria-hidden="true">${ring}</div>` +
    meter(duration, [target], windowSize) + button('Basılı tut', 'primary', 'primary holding'));
  const input = element<HTMLButtonElement>('primary');
  const marker = element('marker');
  const scene = element('scene');
  let begin: number | undefined;
  let pointer: number | undefined;
  let downX = 0;
  let keyboardKey: string | undefined;

  const hold = () => {
    if (begin !== undefined) return;
    begin = performance.now();
    input.textContent = kind === 'apex' ? 'Yeşilde bırak' : 'Yeşilde kaydır';
    animate(now => {
      const elapsed = now - begin!;
      moveMarker(marker, elapsed, duration);
      scene.style.setProperty('--ring-scale', String(1.8 - clamp01(elapsed / duration)));
      if (elapsed >= duration) complete(elapsed, false);
    });
  };
  const release = (swiped: boolean) => {
    if (begin !== undefined) complete(performance.now() - begin, swiped);
  };
  input.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || begin !== undefined) return;
    pointer = event.pointerId;
    downX = event.clientX;
    input.setPointerCapture(pointer);
    hold();
  });
  input.addEventListener('pointermove', event => {
    if (kind !== 'drs' || pointer !== event.pointerId) return;
    const delta = event.clientX - downX;
    scene.style.setProperty('--car-x', delta < 0 ? '36%' : '60%');
    if (Math.abs(delta) >= 28) release(true);
  });
  input.addEventListener('pointerup', event => {
    if (pointer === event.pointerId) release(kind === 'drs' && Math.abs(event.clientX - downX) >= 28);
  });
  input.addEventListener('pointercancel', event => {
    if (pointer !== event.pointerId) return;
    stopMinigame();
    draw(true);
  });
  input.addEventListener('keydown', event => {
    if (kind === 'drs' && keyboardKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault();
      release(true);
    }
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    if (event.repeat || begin !== undefined) return;
    keyboardKey = event.key;
    hold();
  });
  input.addEventListener('keyup', event => {
    if (event.key !== keyboardKey) return;
    event.preventDefault();
    release(false);
  });
  input.focus({ preventScroll: true });
}

function pitStop(tyre: Tyre) {
  minigame = true;
  const beats = [650, 1300, 1950, 2600];
  const duration = 3050;
  const scores = [0, 0, 0, 0];
  const attempted = new Set<number>();
  panel('LASTİK DEĞİŞİMİ', 'Dört lastik, dört dokunuş', 'İbre her yeşil bölgeye geldiğinde bir kez dokun.',
    meter(duration, beats, 110) + button('Lastiği değiştir'));
  const marker = element('marker');
  const begin = performance.now();
  timingButton('Lastiği değiştir', () => {
    const elapsed = performance.now() - begin;
    const index = Math.min(3, Math.max(0, Math.round(elapsed / 650) - 1));
    if (attempted.has(index) || elapsed >= duration) return;
    attempted.add(index);
    scores[index] = accuracy(elapsed, beats[index]!, 280);
    element('control-description').textContent = `${attempted.size} / 4 dokunuş`;
  });
  animate(now => {
    const elapsed = now - begin;
    moveMarker(marker, elapsed, duration);
    if (elapsed < duration) return;
    const score = scores.reduce((sum, value) => sum + value, 0) / beats.length;
    finishMinigame({ score, tyre }, `Lastik değişimi ${(4.8 - 2.7 * score).toFixed(1)} sn sürdü. ${tyreInfo[tyre].name} lastikler takıldı.`);
  });
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  const wasMinigame = minigame;
  paused = true;
  window.clearTimeout(lapTimer);
  stopMinigame();
  if (wasMinigame || weekend.race?.phase === 'racing') draw();
});

draw();
