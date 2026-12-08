import {
  launchBonus, leagues, liveries, nextSeason, parsePilot, pointsFor,
  racesPerSeason, recordFinish, recordReaction, seasonSummary, shopLiveries,
} from './career.js';
import type { Livery, ShopLivery } from './career.js';
import { loadGame, newWeekend, saveGame, saveKey } from './game-save.js';
import { createRace, position, resolve, standings, step } from './race.js';
import type { Action, Race, Tyre } from './race.js';
import {
  answerPress, corneringWindow, engineerDiscountAt, interviewComplete, ownerBonusAt, payoutTotal,
  preparationOffer, prepare, relationships, rewardRace, sponsorFanTarget, buyLivery, ownsLivery,
} from './team.js';
import type { Preparation, Relationship, RelationshipImpact } from './team.js';
import { pressImpact, pressQuestions } from './press.js';
import { measureReaction, reactionLimit, readPress } from './timing.js';
import type { Press } from './timing.js';
import { reflexCard } from './reflex-card.js';
import { rivalColor, TrackView } from './track-view.js';
import { CockpitView } from './cockpit-view.js';
import { laneNames, shiftLane, swipeDirection, trafficOpenings, waveDurationMs } from './overtake.js';
import type { Direction, Lane } from './overtake.js';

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
const lapIntervalMs = 750;
const track = new TrackView(element<HTMLCanvasElement>('track-canvas'), lapIntervalMs);
const cockpit = new CockpitView(element<HTMLCanvasElement>('cockpit-canvas'));
const trackDisplay = element('track-display');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const storage = {
  getItem: (key: string) => localStorage.getItem(key),
  setItem: (key: string, value: string) => localStorage.setItem(key, value),
};
let { weekend, career, team, pilot, guideSeen } = loadGame(storage);
const reflexRoute = new URLSearchParams(location.search).has('refleks');
let overlay: 'profile' | 'guide' | 'training' | 'team' | 'reflex' | 'shop' | null =
  reflexRoute || (!pilot && weekend.stage === 'career') ? 'reflex' : null;
interface ReflexResult {
  time: number | null;
  delay: number | null;
  message: string;
  card?: Blob;
}
let reflexResult: ReflexResult | null = null;
let reflexFromTraining = false;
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
const money = new Intl.NumberFormat('tr-TR');
interface Attack {
  race: Race;
  openings: readonly Lane[];
  rivals: readonly [string, string];
  begin: number;
  wave: number;
  hits: number;
  lane: Lane;
  camera: number;
}
let attack: Attack | null = null;
let steeringPointer: { id: number; x: number; y: number } | null = null;

function persist() {
  saveGame(storage, { weekend, career, team, pilot, guideSeen });
}

function updateHeader() {
  const showWeekend = !!pilot && guideSeen && !overlay && weekend.stage !== 'career';
  const pressRoom = showWeekend && weekend.stage === 'media';
  const showRace = showWeekend && !pressRoom;
  element('series').textContent = overlay === 'reflex' ? 'REFLEKS TESTİ' : pressRoom ? 'YARIŞ SONRASI' :
    showRace ? 'YARIŞ HAFTA SONU' : 'PİLOT KARİYERİ';
  element('telemetry').hidden = !showRace;
  element('weather').hidden = !showRace;
  element('race-progress').hidden = !showRace || !weekend.race;
  element('press-title').hidden = !pressRoom;
  element('press-on-air').hidden = !pressRoom || !minigame;
  element('circuit-title').hidden = pressRoom;
  element('circuit-kicker').textContent = pressRoom && weekend.race ? `FİNİŞ · P${position(weekend.race)}` : 'YARIŞ PİSTİ';
  const scene = element('circuit');
  scene.setAttribute('aria-labelledby', pressRoom ? 'press-title' : 'circuit-title');
  scene.classList.toggle('press-live', pressRoom);
  scene.classList.toggle('compact', !showRace && (!pilot || !guideSeen || !!overlay));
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
  timing.hidden = !race || weekend.stage === 'media';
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

function updateTrack() {
  const race = pilot && guideSeen && !overlay && weekend.stage === 'race'
    ? weekend.race : null;
  const chasing = race?.pending === 'pass' || race?.pending === 'drs';
  const visible = !!race && (track.available || chasing);
  const active = race?.phase === 'racing' && !paused && !document.hidden;
  trackDisplay.hidden = !visible;
  trackDisplay.classList.toggle('cockpit-active', chasing);
  element('track-canvas').hidden = chasing;
  element('cockpit-canvas').hidden = !chasing;
  element('cockpit-hud').hidden = !chasing;
  element('track-camera').hidden = !visible || chasing;
  element('circuit').classList.toggle('track-live', visible);
  if (race && chasing) {
    const opening = trafficOpenings(race.seed, race.lap)[0]!;
    updateCockpitHud(0, opening, 'GEÇİŞ FIRSATI');
    cockpit.paint({ opening, camera: 0, approach: 0.25, travel: 0, wet: race.wet, color: activeColor(), rivals: attackRivals(race) });
  } else if (race) {
    const status = race.phase === 'start' ? 'BAŞLANGIÇ DİZİLİMİ' :
      race.phase === 'finished' ? 'FİNİŞ' :
      race.phase === 'event' ? 'MÜDAHALE · YARIŞ DURDU' : active ? 'YARIŞ SÜRÜYOR' : 'DURAKLATILDI';
    if (element('track-status').textContent !== status) element('track-status').textContent = status;
  }
  track.update(chasing ? null : race, active, activeColor(), pilot?.number ?? 0);
}

function activeColor() {
  return pilot ? liveries[pilot.livery].hex : '#ff504b';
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
  updateTrack();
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
      <details class="race-guide pilot-customization" ${editing ? 'open' : ''}><summary>Numara ve renk</summary>
      <label class="number-field">Yarış numarası <input id="race-number" type="number" min="1" max="99" inputmode="numeric" required></label>
      <fieldset class="liveries"><legend>Pilot rengi</legend>${Object.entries(liveries)
    .filter(([key]) => ownsLivery(team, key as Livery)).map(([key, livery]) =>
        `<label style="--livery:${livery.hex}"><input type="radio" name="livery" value="${key}"><span>${livery.name}</span></label>`
      ).join('')}</fieldset></details>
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

function openReflexTest() {
  reflexFromTraining = overlay === 'training';
  reflexResult = null;
  overlay = 'reflex';
  draw(true);
}

function leaveReflexTest() {
  const url = new URL(location.href);
  if (url.searchParams.has('refleks')) {
    url.searchParams.delete('refleks');
    history.replaceState(null, '', url);
  }
  stopMinigame();
  overlay = reflexFromTraining ? 'training' : null;
  draw(true);
}

function reflexTest() {
  const result = reflexResult;
  const score = result?.time ?? null;
  const share = score !== null
    ? '<button type="button" class="secondary" id="share-reflex" disabled>Sonuç kartını paylaş</button>'
    : '';
  panel('KALKIŞ ANTRENMANI', score !== null ? 'Tepki süren' : 'Işıklar sönünce dokun',
    result?.message ?? 'Üç kırmızı ışık söndüğünde düğmeye dokun ve tepki süreni ölç.',
    (score !== null ? `<div class="reflex-score"><strong>${score}</strong><span>ms</span></div>` : '') +
    `<div class="reflex-actions">
      ${button(result ? 'Tekrar dene' : 'Refleks testini başlat')}${share}
      ${button(reflexFromTraining ? 'Antrenmana dön' : pilot ? 'Oyuna dön' : 'Pilot oluşturmaya geç', 'leave-reflex', 'secondary')}
    </div>` +
    (result?.delay != null ? `<details class="race-guide timing-details"><summary>Dokunuş ölçümü</summary>
      <p>Tarayıcı işleme gecikmesi ${Math.round(result.delay)} ms. Tepki süresine eklenmedi. Ekran ve dokunmatik donanım gecikmesi cihazda ayrıca ölçülür.</p>
    </details>` : ''));
  onClick('primary', () => startLights('reflex'));
  onClick('leave-reflex', leaveReflexTest);
  if (result && score !== null) enableReflexShare(result, score);
}

function enableReflexShare(result: ReflexResult, score: number) {
  const share = element<HTMLButtonElement>('share-reflex');
  share.addEventListener('click', async () => {
    if (!result.card) return;
    const filename = `apex-line-${score}-ms.png`;
    const file = new File([result.card], filename, { type: 'image/png' });
    const data = { files: [file], title: 'Apex Line · Kalkış refleksi' };
    if (typeof navigator.share === 'function' && navigator.canShare?.(data)) {
      try {
        await navigator.share(data);
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    const href = URL.createObjectURL(result.card);
    const link = document.createElement('a');
    link.href = href;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 2000);
  });
  if (result.card) {
    share.disabled = false;
    return;
  }
  void reflexCard(score, pilot).then(card => {
    result.card = card;
    if (share.isConnected) share.disabled = false;
  }).catch(() => {
    if (share.isConnected) share.textContent = 'Sonuç kartı hazırlanamadı';
  });
}

function guide() {
  const tyreGuide = Object.values(tyreInfo).map(tyre =>
    `<div><dt style="--tyre:${tyre.color}">${tyre.name}</dt><dd>${tyre.help}</dd></div>`).join('');
  panel('ÖĞRETİCİ', 'İlk yarışa hazırlan',
    'Önce lastiğini seç. Sıralama turunda üç yeşil bölgeyi yakalayarak başlangıç sıranı belirle.',
    `<dl class="tyre-guide">${tyreGuide}</dl>
    <details class="race-guide"><summary>Yarışta kontrol ne zaman bana geçer?</summary>
      <ul><li>Virajda basılı tut, ibre yeşile gelince bırak.</li>
      <li>Düzlükte kokpite geç. Görseli sağa veya sola kaydırarak araçlar arasındaki boş şeride gir.</li>
      <li>Hava değişirse ya da lastikler aşınırsa yeni lastik takabilir veya pistte kalabilirsin.</li>
      <li>Refleks antrenmanında ışıklar söndüğünde dokun. Üç denemendeki en iyi süre kalkış bonusunu belirler.</li></ul>
    </details>
    ${button(guideSeen ? 'Kariyere dön' : weekend.stage === 'race' ? 'Kayıtlı yarışa dön' : 'Kariyere geç')}
    ${button('Refleks antrenmanını dene', 'guide-training', 'secondary back')}`);
  onClick('guide-training', openTraining);
  onClick('primary', () => {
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
    ${button('Tek denemelik refleks testi', 'quick-reflex', 'secondary back')}
    ${button('Geri dön', 'leave-training', 'secondary back')}`);
  onClick('primary', finished ? openTraining : () => startLights('training'));
  onClick('quick-reflex', openReflexTest);
  onClick('leave-training', () => {
    stopMinigame();
    overlay = returnToGuide ? 'guide' : null;
    draw(true);
  });
}

function credits(value: number) {
  return `${money.format(value)} kredi`;
}

const relationshipKeys = Object.keys(relationships) as Relationship[];

function relationshipCards() {
  return `<dl class="relationship-cards">${relationshipKeys.map(key =>
    `<div><dt id="relation-${key}">${relationships[key]}</dt>
      <dd><strong>${team[key]}</strong><small> / 100</small>
      <meter min="0" max="100" value="${team[key]}" aria-labelledby="relation-${key}"></meter></dd>
    </div>`).join('')}</dl>`;
}

function impactLabels(effect: RelationshipImpact) {
  return relationshipKeys.map(key => {
    const value = effect[key];
    const kind = value > 0 ? 'gain' : value < 0 ? 'loss' : 'even';
    const sign = value > 0 ? '+' : '';
    return `<span class="${kind}">${relationships[key]} ${sign}${value}</span>`;
  }).join('');
}

function impactRow(label: string, effect: RelationshipImpact) {
  return `<div class="impact-row"><strong>${label}</strong><div class="impact-labels">${impactLabels(effect)}</div></div>`;
}

function teamHome() {
  const recovery = preparationOffer(team, 'recovery');
  const cornering = preparationOffer(team, 'cornering');
  const item = (kind: Preparation, title: string, description: string) => {
    const offer = kind === 'recovery' ? recovery : cornering;
    const available = !offer.complete && team.balance >= offer.cost;
    const completeLabel = kind === 'recovery' ? 'Tam kondisyon' : 'En üst seviye';
    const label = offer.complete ? completeLabel : available ? credits(offer.cost) : `${credits(offer.cost)} · Yetersiz`;
    return `<div class="preparation">
      <div><h3>${title}</h3><p>${description}</p></div>
      <button id="${kind}" type="button" class="secondary" aria-label="${title}, ${label}" ${available ? '' : 'disabled'}>${label}</button>
    </div>`;
  };
  panel('TAKIM', 'Takım ve bütçe', 'Yarışlardan kazandığın oyun parasını bir sonraki yarışa hazırlanmak için kullan.',
    `<div class="team-budget"><span>Bütçe</span><strong id="team-balance">${credits(team.balance)}</strong></div>
    ${relationshipCards()}
    <div class="team-preparation">
      ${item('recovery', 'Fizyoterapi', `Kondisyon %${team.fitness}. Seans kondisyonu en fazla 20 puan artırır.`)}
      ${item('cornering', 'Viraj çalışması', `Seviye ${team.cornering}/3. Virajda yeşil bölgeyi genişletir.`)}
    </div>
    <details class="race-guide"><summary>İlişkiler ne işe yarıyor?</summary>
      <ul><li>Patron güveni ${ownerBonusAt} veya üzerindeyse takım hedefini tutturunca patron primi alırsın.</li>
      <li>Takım güveni ${engineerDiscountAt} olunca fizyoterapi 300 yerine 240 kredi olur.</li>
      <li>Taraftar desteği ${sponsorFanTarget} veya üzerindeyse ilk 10’da bitirince sponsor primi alırsın.</li></ul>
    </details>
    ${button(weekend.stage === 'garage' ? 'Garaja dön' : 'Kariyere dön')}`);
  onClick('primary', closeOverlay);
  for (const kind of ['recovery', 'cornering'] as const) {
    onClick(kind, () => {
      const updated = prepare(team, kind);
      if (updated === team) return;
      const spent = team.balance - updated.balance;
      team = updated;
      persist();
      draw();
      const action = element<HTMLButtonElement>(kind);
      if (action.disabled) focusControl();
      else action.focus({ preventScroll: true });
      announce(kind === 'recovery' ? `Kondisyon %${team.fitness}. ${credits(spent)} harcandı.` :
        `Viraj çalışması seviye ${team.cornering}. ${credits(spent)} harcandı.`);
    });
  }
}

function openTeam() {
  overlay = 'team';
  draw(true);
}

function shopHome() {
  const items = Object.entries(shopLiveries) as Array<[ShopLivery, (typeof shopLiveries)[ShopLivery]]>;
  panel('ARAÇ RENKLERİ', 'Mağaza', `Bütçe ${credits(team.balance)}. Seçtiğin renk aracında, kokpitte ve pilot kartında görünür.`,
    `<div class="shop-list">${items.map(([key, livery]) => {
      const owned = ownsLivery(team, key);
      const equipped = pilot?.livery === key;
      const affordable = team.balance >= livery.cost;
      const action = equipped ? 'Kuşanıldı' : owned ? 'Kuşan' : affordable ? 'Satın al ve kuşan' : 'Kredi yetersiz';
      return `<article class="shop-item">
        <span class="shop-swatch" style="--paint:${livery.hex}" aria-hidden="true"></span>
        <div><h3>${livery.name}</h3><p>${owned ? 'Koleksiyonunda' : credits(livery.cost)}</p></div>
        <button id="paint-${key}" class="secondary" type="button" aria-label="${livery.name}, ${action}"
          ${equipped || (!owned && !affordable) ? 'disabled' : ''}>${action}</button>
      </article>`;
    }).join('')}</div>${button('Kariyere dön')}`);
  onClick('primary', closeOverlay);
  for (const [key, livery] of items) {
    onClick(`paint-${key}`, () => {
      if (!pilot || pilot.livery === key) return;
      const previous = team;
      team = buyLivery(team, key);
      if (!ownsLivery(team, key)) return;
      pilot = { ...pilot, livery: key };
      persist();
      draw(true);
      announce(team === previous ? `${livery.name} kuşanıldı.` : `${livery.name} alındı. ${credits(livery.cost)} harcandı.`);
    });
  }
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
    <div class="career-resources"><span>Bütçe <strong>${credits(team.balance)}</strong></span>
    <span>Kondisyon <strong>%${team.fitness}</strong></span></div>
    ${career.results.length ? `<ul class="drill-results season-results" aria-label="Sezon yarış sonuçları">
      ${career.results.map((rank, index) =>
        `<li><span>${index + 1}. yarış</span><strong>P${rank} · ${pointsFor(rank)} puan</strong></li>`).join('')}</ul>` : ''}
    ${button(summary.complete ? 'Yeni sezona geç' : 'Garaja git')}
    <div class="career-nav">
      ${button('Antrenman', 'training', 'secondary')}
      ${button('Takım', 'team', 'secondary')}
      ${button('Mağaza', 'shop', 'secondary')}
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
  onClick('team', openTeam);
  onClick('shop', () => {
    overlay = 'shop';
    draw(true);
  });
  onClick('profile', () => {
    overlay = 'profile';
    draw(true);
  });
  onClick('guide', () => {
    overlay = 'guide';
    draw(true);
  });
}

function renderFinish(race: Race) {
  const rank = standings(race).findIndex(driver => driver.id === 0) + 1;
  const { target } = seasonSummary(career);
  const payout = weekend.payout;
  const description = weekend.counted ? `${pointsFor(rank)} puan · ${rank <= target ?
    'Takım hedefine ulaştın.' : `Takım hedefi ilk ${target}.`}` : '60 tur tamamlandı.';
  const prize = payout ? `<dl class="payout">
    <div><dt>Yarış ödülü</dt><dd>${credits(payout.prize)}</dd></div>
    ${payout.teamBonus ? `<div><dt>Takım hedefi primi</dt><dd>${credits(payout.teamBonus)}</dd></div>` : ''}
    ${payout.sponsor ? `<div><dt>Sponsor primi</dt><dd>${credits(payout.sponsor)}</dd></div>` : ''}
    ${payout.ownerBonus ? `<div><dt>Patron primi</dt><dd>${credits(payout.ownerBonus)}</dd></div>` : ''}
    <div><dt>Bütçeye eklenen</dt><dd id="payout-total">${credits(payoutTotal(payout))}</dd></div>
    </dl>` : '';
  const raceImpact = payout?.raceImpact ? impactRow('Yarış sonucu', payout.raceImpact) : '';
  const pressDone = payout && interviewComplete(payout);
  const mediaImpact = pressDone && payout.interview.length > 0
    ? impactRow(`Basın görüşmesi · ${payout.interview.filter(answer => answer.onCue).length}/${pressQuestions.length} net cevap`,
      pressImpact(payout.interview)) : '';
  const needsInterview = !!payout && !pressDone;
  panel('FİNİŞ', `Yarışı ${rank}. bitirdin`, description,
    prize + raceImpact + mediaImpact + (payout ? relationshipCards() : '') +
    button(needsInterview ? 'Basın görüşmesine geç' : 'Kariyere dön'));
  onClick('primary', () => {
    if (needsInterview) weekend.stage = 'media';
    else {
      weekend = newWeekend('career', weekend.tyre);
      report = '';
    }
    persist();
    draw(true);
  });
}

function interview() {
  const payout = weekend.payout;
  if (!payout || interviewComplete(payout)) return;
  const index = payout.interview.length;
  const question = pressQuestions[index]!;
  const lastAnswer = payout.interview.at(-1);
  const race = weekend.race!;
  const rank = position(race);
  const { target } = seasonSummary(career);
  const finishContext = rank <= 3 ? 'Podyumdan geldin.' :
    rank <= target ? 'Takım hedefini tutturdun.' : `Takım senden ilk ${target} içinde bitirmeni bekliyordu.`;
  panel(`SORU ${index + 1}/${pressQuestions.length}`, question.prompt,
    lastAnswer ? (lastAnswer.onCue ? 'Önceki yanıt zamanlama bonusu kazandı.' : 'Sıradaki yanıtı seç.') :
      `${finishContext} Cevabın patronu, takımı ve taraftarı etkileyecek.`,
    relationshipCards() + (lastAnswer ? impactRow('Son cevabın etkisi', lastAnswer.impact) : '') +
    `<div class="media-choices">${question.options.map(({ quote, effect }, choice) =>
      `<button class="secondary" type="button" id="media-${choice}">
      <strong>${quote}</strong><small class="impact-labels">${impactLabels(effect)}</small>
      </button>`).join('')}</div>`);
  for (const [choice] of question.options.entries()) {
    onClick(`media-${choice}`, () => startPressDelivery(index, choice));
  }
}

function startPressDelivery(question: number, option: number) {
  const answer = pressQuestions[question]!.options[option]!;
  const duration = 2900;
  const target = [1550, 1700, 1450][question]!;
  const windowSize = 310;
  minigame = true;
  updateHeader();
  panel(`SORU ${question + 1}/${pressQuestions.length}`, 'Mikrofon sende',
    'İbre yeşildeyken konuş. Zamanlama tutarsa olumlu etkiler birer puan artar.',
    `<blockquote class="press-quote">“${answer.quote}”</blockquote>` +
    meter(duration, [target], windowSize) + button('Mikrofona konuş') +
    button('Normal yanıtla', 'press-normal', 'secondary back'));
  const cursor = element('marker');
  const begin = performance.now();

  const finish = (onCue: boolean) => {
    const payout = weekend.payout;
    if (!minigame || document.hidden || weekend.stage !== 'media' || !payout) return;
    const updated = answerPress(team, payout, question, option, onCue);
    stopMinigame();
    team = updated.team;
    weekend.payout = updated.payout;
    const done = interviewComplete(updated.payout);
    if (done) weekend.stage = 'race';
    persist();
    draw(true);
    announce(done ? 'Basın görüşmesi tamamlandı.' : 'Basın yanıtı kaydedildi.');
  };
  timingButton('Mikrofona konuş', press => {
    const elapsed = press.at - begin;
    finish(Math.abs(elapsed - target) <= windowSize);
  });
  onClick('press-normal', () => finish(false));
  animate(now => {
    const elapsed = now - begin;
    moveMarker(cursor, elapsed, duration);
    if (elapsed >= duration) finish(false);
  });
}

function renderControl() {
  const race = weekend.race;
  if (overlay === 'reflex') return reflexTest();
  if (!pilot || overlay === 'profile') return profileForm();
  if (overlay === 'training') return training();
  if (!guideSeen || overlay === 'guide') return guide();
  if (overlay === 'team') return teamHome();
  if (overlay === 'shop') return shopHome();
  if (weekend.stage === 'career') return careerHome();
  if (weekend.stage === 'media') return interview();
  if (weekend.stage === 'garage') {
    panel('GARAJ', 'Yarışa hazırlan', `Zemin kuru. Kondisyonun %${team.fitness}. Sıralama turundan önce lastiğini seç.`,
      tyreButtons(weekend.tyre) + button('Sıralamaya geç <span class="arrow" aria-hidden="true">→</span>') +
      `<div class="action-row career-actions">${button('Kariyere dön', 'back', 'secondary')}
      ${button('Takım hazırlığı', 'team', 'secondary')}</div>`);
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
    onClick('team', openTeam);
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
    renderFinish(race);
  } else if (race.pending === 'start') {
    panel('KALKIŞ', 'Kalkışa hazır ol', 'Beş kırmızı ışık söndüğünde dokun. Erken kalkış 5 saniye ceza getirir.',
      button('Kalkış ışıklarını başlat'));
    onClick('primary', () => startLights('race'));
  } else if (race.pending === 'apex') {
    panel('VİRAJ', 'Virajı içten al', 'Viraja girerken basılı tut. İbre yeşil bölgeye gelince bırak.',
      button('Viraja gir'));
    onClick('primary', apex);
  } else if (race.pending === 'pass' || race.pending === 'drs') {
    panel('PİLOT GÖZÜ', 'Öndeki boşluğu yakala', 'Görseli sağa veya sola kaydır. Araçlar yaklaşmadan boş şeride geç.',
      button('Geçişe başla') + button('Simülasyona dön', 'skip-pass', 'secondary back'));
    onClick('primary', () => startAttack(race));
    onClick('skip-pass', () => commitAction({ score: 0, skip: true }, 'Geçiş fırsatını pas geçtin.'));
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
      const result = rewardRace(team, career.league, rank, updated.drivers[0]!.condition);
      career = recordFinish(career, rank);
      team = result.team;
      weekend.payout = result.payout;
      weekend.counted = true;
    }
    persist();
    updateTelemetry();
    if (weekend.race.phase !== 'racing') {
      paused = true;
      renderControl();
      updateTrack();
      announce(control.querySelector('h2')?.textContent ?? '');
      if (document.activeElement === document.body) focusControl();
      return;
    }
    updateTrack();
    scheduleLap();
  }, lapIntervalMs);
}

function commitAction(action: Action, message: string | ((race: Race) => string)) {
  if (!weekend.race?.pending) return;
  weekend.race = resolve(weekend.race, action);
  pitTyre = null;
  report = typeof message === 'string' ? message : message(weekend.race);
  paused = false;
  persist();
  announce(report);
  draw(true);
  scheduleLap();
}

function stopMinigame() {
  minigame = false;
  attack = null;
  steeringPointer = null;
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

function eventPress(event: Event) {
  return readPress(event.timeStamp, performance.now(), performance.timeOrigin);
}

function timingButton(label: string, action: (press: Press) => void) {
  const input = element<HTMLButtonElement>('primary');
  let pointerPress: Press | undefined;
  let keyboardPress: Press | undefined;
  input.textContent = label;
  input.classList.add('timing-input');
  input.addEventListener('pointerdown', event => {
    if (event.isPrimary && event.button === 0) pointerPress = eventPress(event);
  });
  input.addEventListener('pointercancel', () => { pointerPress = undefined; });
  input.addEventListener('blur', () => { keyboardPress = undefined; });
  input.addEventListener('keydown', event => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    if (event.repeat) event.preventDefault();
    else keyboardPress = eventPress(event);
  });
  // Score the press timestamp, then change screens only after native activation.
  input.addEventListener('click', event => {
    const press = event.detail > 0 ? pointerPress : keyboardPress;
    pointerPress = undefined;
    keyboardPress = undefined;
    action(press ?? eventPress(event));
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
  timingButton('Dokun', press => {
    const elapsed = press.at - begin;
    const sector = elapsed < 3750 ? 0 : elapsed < 6600 ? 1 : 2;
    if (attempted.has(sector) || elapsed < 0 || elapsed >= duration) return;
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
    weekend.race = createRace(weekend.seed, grid, weekend.tyre, 50, team.fitness);
    weekend.stage = 'race';
    persist();
    announce(`Sıralama tamamlandı. Yarışa ${grid}. başlayacaksın.`);
    draw(true);
  });
}

function startLights(mode: 'race' | 'training' | 'reflex') {
  minigame = true;
  const practice = mode !== 'race';
  const count = practice ? 3 : 5;
  const countdown = practice ? 1100 : 2100;
  const lightOut = countdown + 350 + Math.random() * 1500;
  const label = practice ? 'Dokun' : 'Kalkış yap';
  const kicker = mode === 'training' ? `DENEME ${trainingResults.length + 1} / ${trainingAttempts}` :
    mode === 'reflex' ? 'REFLEKS TESTİ' : 'KALKIŞ';
  panel(kicker,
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

  const finish = (reaction: number | null, early = false, delay: number | null = null) => {
    if (!minigame || document.hidden) return;
    if (mode === 'reflex') {
      const time = reaction === null ? null : Math.round(reaction);
      reflexResult = { time, delay, message: early ? 'Erken dokundun. Işıkların sönmesini bekle.' :
        time === null ? 'Süre doldu. Tekrar deneyebilirsin.' : 'Işıklar söndükten sonraki tepkin.' };
      stopMinigame();
      announce(time === null ? reflexResult.message : `Tepkin ${time} ms.`);
      draw(true);
      return;
    }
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

  timingButton(label, press => {
    const reaction = measureReaction(greenAt, press.at);
    finish(reaction.milliseconds, reaction.early, press.delay);
  });
  animate(now => {
    const elapsed = now - begin;
    for (const [index, light] of lights.entries()) {
      light.classList.toggle('on', elapsed >= index * (countdown / count) && elapsed < lightOut);
    }
    if (elapsed >= lightOut && greenAt === undefined) {
      caption.textContent = 'ŞİMDİ DOKUN';
      caption.classList.add('go');
      greenAt = performance.now();
      announce('Işıklar söndü.');
    }
    if (greenAt !== undefined && now - greenAt >= reactionLimit) finish(null);
  });
}

function attackRivals(race: Race): readonly [string, string] {
  const order = standings(race);
  const player = order.findIndex(driver => driver.id === 0);
  return [rivalColor(order[player - 1]?.id ?? 1), rivalColor(order[player - 2]?.id ?? 2)];
}

function updateCockpitHud(lane: Lane, opening: Lane, progress: string) {
  const entries = [
    ['cockpit-lane', `${laneNames[lane]} şerittesin`],
    ['cockpit-opening', `${laneNames[opening]} şerit boş`],
    ['track-status', progress],
  ] as const;
  for (const [id, text] of entries) {
    const node = element(id);
    if (node.textContent !== text) node.textContent = text;
  }
}

function startAttack(race: Race) {
  if (attack) return;
  const state: Attack = {
    race, openings: trafficOpenings(race.seed, race.lap), rivals: attackRivals(race),
    begin: performance.now(), wave: 0, hits: 0, lane: 0, camera: 0,
  };
  attack = state;
  minigame = true;
  panel('PİLOT GÖZÜ', 'Üç boşluk yakala', 'Görseli kaydır, düğmelere dokun veya ok tuşlarıyla şerit değiştir.',
    `<div class="action-row steering">
      ${button('← Sol', 'steer-left', 'secondary')}${button('Sağ →', 'steer-right', 'secondary')}
    </div>${button('Geçişi bırak', 'attack-leave', 'secondary back')}`);
  onClick('steer-left', () => steer(-1));
  onClick('steer-right', () => steer(1));
  onClick('attack-leave', () => {
    stopMinigame();
    commitAction({ score: 0, skip: true }, 'Geçişi bıraktın.');
  });
  element('steer-left').focus({ preventScroll: true });
  paintAttack(state, 0);
  animate(now => {
    const elapsed = Math.max(0, now - state.begin);
    if (advanceAttack(state, elapsed)) paintAttack(state, elapsed);
  });
}

function advanceAttack(state: Attack, elapsed: number) {
  const rounds = state.openings.length;
  while (state.wave < rounds && elapsed >= (state.wave + 1) * waveDurationMs) {
    if (state.lane === state.openings[state.wave]) state.hits++;
    state.wave++;
  }
  if (state.wave < rounds) return true;

  const before = position(state.race);
  stopMinigame();
  commitAction({ score: state.hits / rounds }, result => {
    const places = before - position(result);
    const outcome = places > 0 ? `${places} sıra kazandın.` :
      state.hits > 0 ? 'Öndeki pilotla farkı azalttın.' : 'Geçiş fırsatını kaçırdın.';
    return `${state.hits}/${rounds} boşluk · ${outcome}`;
  });
  return false;
}

function paintAttack(state: Attack, elapsed: number) {
  const opening = state.openings[state.wave]!;
  const motion = !reducedMotion.matches;
  state.camera = motion ? state.camera + (state.lane - state.camera) * 0.24 : state.lane;
  cockpit.paint({
    opening, camera: state.camera, travel: motion ? elapsed / 680 : 0, wet: state.race.wet,
    approach: motion ? clamp01(elapsed / waveDurationMs - state.wave) : 0.45,
    color: activeColor(), rivals: state.rivals,
  });
  updateCockpitHud(state.lane, opening, `GEÇİŞ ${state.wave + 1}/${state.openings.length}`);
}

function steer(direction: Direction) {
  const state = attack;
  if (!state || document.hidden) return;
  const elapsed = performance.now() - state.begin;
  if (!advanceAttack(state, elapsed)) return;
  state.lane = shiftLane(state.lane, direction);
  paintAttack(state, elapsed);
}

function apex() {
  minigame = true;
  const duration = 1700;
  const target = 1120;
  const { targetWidth, tolerance } = corneringWindow(team);
  panel('MÜDAHALE', 'Viraja basılı gir', 'İbre yeşil bölgedeyken bırak.',
    '<div class="scene apex" id="scene" aria-hidden="true"><i class="apex-ring"></i></div>' +
    meter(duration, [target], targetWidth) + button('Basılı tut', 'primary', 'primary holding'));
  const input = element<HTMLButtonElement>('primary');
  const marker = element('marker');
  const scene = element('scene');
  let begin: number | undefined;
  let pointer: number | undefined;
  let keyboardKey: string | undefined;

  const hold = () => {
    if (begin !== undefined) return;
    begin = performance.now();
    input.textContent = 'Yeşilde bırak';
    animate(now => {
      const elapsed = now - begin!;
      moveMarker(marker, elapsed, duration);
      scene.style.setProperty('--ring-scale', String(1.8 - clamp01(elapsed / duration)));
      if (elapsed >= duration) complete(elapsed);
    });
  };
  const complete = (elapsed: number) => {
    const score = accuracy(elapsed, target, tolerance);
    finishMinigame({ score }, score < 0.35 ? 'Virajda lastiklerin kilitlendi ve aşındı.' : 'Virajı tamamladın.');
  };
  const release = (event: Event) => {
    if (begin !== undefined) complete(Math.max(0, eventPress(event).at - begin));
  };
  input.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || begin !== undefined) return;
    pointer = event.pointerId;
    input.setPointerCapture(pointer);
    hold();
  });
  input.addEventListener('pointerup', event => {
    if (pointer === event.pointerId) release(event);
  });
  input.addEventListener('pointercancel', event => {
    if (pointer !== event.pointerId) return;
    stopMinigame();
    draw(true);
  });
  input.addEventListener('keydown', event => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    if (event.repeat || begin !== undefined) return;
    keyboardKey = event.key;
    hold();
  });
  input.addEventListener('keyup', event => {
    if (event.key !== keyboardKey) return;
    event.preventDefault();
    release(event);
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
  timingButton('Lastiği değiştir', press => {
    const elapsed = press.at - begin;
    const index = Math.min(3, Math.max(0, Math.round(elapsed / 650) - 1));
    if (attempted.has(index) || elapsed < 0 || elapsed >= duration) return;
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

window.addEventListener('storage', event => {
  if (event.key !== saveKey) return;
  ({ weekend, career, team, pilot, guideSeen } = loadGame(storage));
  if (overlay === 'reflex') return;
  paused = true;
  window.clearTimeout(lapTimer);
  stopMinigame();
  overlay = null;
  pitTyre = null;
  report = '';
  draw();
});

onClick('track-camera', () => {
  track.toggleCamera();
  element('track-camera').setAttribute('aria-pressed', String(track.isFollowing));
});

trackDisplay.addEventListener('pointerdown', event => {
  if (!attack || !event.isPrimary || event.button !== 0) return;
  steeringPointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
  trackDisplay.setPointerCapture(event.pointerId);
});
trackDisplay.addEventListener('pointerup', event => {
  if (steeringPointer?.id !== event.pointerId) return;
  const direction = swipeDirection(event.clientX - steeringPointer.x, event.clientY - steeringPointer.y);
  steeringPointer = null;
  if (direction) steer(direction);
});
trackDisplay.addEventListener('pointercancel', () => { steeringPointer = null; });
control.addEventListener('keydown', event => {
  if (!attack || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  if (!event.repeat) steer(event.key === 'ArrowLeft' ? -1 : 1);
});

draw();
