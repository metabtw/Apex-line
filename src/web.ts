import { createRace, resolve, restore, save, standings, step } from './race.js';
import type { Action, Race, Tyre } from './race.js';

type Stage = 'garage' | 'qualifying' | 'race';
interface Weekend { stage: Stage; seed: number; tyre: Tyre; race: Race | null; }

const saveKey = 'apex-line:weekend:v1';
const tyreInfo = {
  soft: { name: 'Yumuşak', color: '#ff6e68' },
  medium: { name: 'Orta', color: '#f1c453' },
  hard: { name: 'Sert', color: '#f4f3ef' },
  wet: { name: 'Yağmur', color: '#8acfff' },
} satisfies Record<Tyre, { name: string; color: string }>;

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
let weekend = loadWeekend();
let paused = true;
let lapTimer: number | undefined;
let frame: number | undefined;
let minigame = false;
let pitTyre: Tyre | null = null;
let report = '';

function newWeekend(): Weekend {
  const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
  return { stage: 'garage', seed, tyre: 'medium', race: null };
}

function loadWeekend(): Weekend {
  try {
    const raw = localStorage.getItem(saveKey);
    if (raw) {
      const data = JSON.parse(raw);
      if (
        ['garage', 'qualifying', 'race'].includes(data.stage) &&
        Number.isInteger(data.seed) && data.seed >= 0 && data.seed <= 0xffffffff &&
        Object.hasOwn(tyreInfo, data.tyre)
      ) {
        return {
          stage: data.stage,
          seed: data.seed,
          tyre: data.tyre,
          race: data.stage === 'race' ? restore(data.race) : null,
        };
      }
    }
  } catch {
    // A corrupted or unavailable browser save can be replaced by a fresh weekend.
  }
  return newWeekend();
}

function persist() {
  try {
    localStorage.setItem(saveKey, JSON.stringify({
      ...weekend,
      race: weekend.race ? save(weekend.race) : null,
    }));
  } catch {
    // A browser that blocks storage can still run the current session.
  }
}

function updateTelemetry() {
  const race = weekend.race;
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
  element('timing-mode').textContent = race?.phase === 'finished' ? 'FİNİŞ' : race?.phase === 'start' ? 'GRİD' : 'YARIŞ';
  const start = Math.max(0, Math.min(index - 1, order.length - 3));
  const visible = race?.phase === 'finished' ? order : order.slice(start, start + 3);
  element('order').innerHTML = visible.map((driver, offset) => {
    const rank = (race?.phase === 'finished' ? 0 : start) + offset + 1;
    const gap = driver.time - order[0]!.time;
    return `<li class="${driver.id === 0 ? 'player' : ''}"><span>P${rank}</span>
      <span>${driverNames[driver.id]}</span><span>${rank === 1 ? 'Lider' : `+${gap.toFixed(2)} sn`}</span></li>`;
  }).join('');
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
  return `<fieldset class="tyres"><legend>Lastik hamuru</legend>
    ${Object.entries(tyreInfo).map(([key, tyre]) =>
      `<button type="button" class="tyre" data-tyre="${key}" aria-pressed="${key === chosen}"
        style="--tyre:${tyre.color}">${tyre.name}</button>`).join('')}
    </fieldset>`;
}

function onTyres(select: (tyre: Tyre) => void) {
  const buttons = Array.from(control.querySelectorAll<HTMLButtonElement>('[data-tyre]'));
  for (const item of buttons) {
    item.addEventListener('click', () => {
      select(item.dataset.tyre as Tyre);
      for (const choice of buttons) choice.setAttribute('aria-pressed', String(choice === item));
    });
  }
}

function announce(message: string) {
  announcement.textContent = message;
}

function draw(focus = false) {
  updateTelemetry();
  renderControl();
  if (focus) control.querySelector<HTMLButtonElement>('#primary, button')?.focus({ preventScroll: true });
}

function renderControl() {
  const race = weekend.race;
  if (weekend.stage === 'garage') {
    panel('GARAJ', 'Yarışa hazırlan', 'Zemin kuru. Sıralama turuna çıkmadan önce lastiğini seç.',
      tyreButtons(weekend.tyre) + button('Sıralamaya geç <span class="arrow" aria-hidden="true">→</span>'));
    onTyres(tyre => {
      weekend.tyre = tyre;
      persist();
    });
    onClick('primary', () => {
      weekend.stage = 'qualifying';
      persist();
      draw(true);
    });
    return;
  }

  if (weekend.stage === 'qualifying') {
    panel('SIRALAMA', 'Tek tur, üç sektör', '10 saniyelik turda ibre yeşil bölgelere geldiğinde dokun. Sektörlerin grid sıranı belirler.',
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
    panel('FİNİŞ', `Yarışı P${rank} bitirdin`, '60 tur tamamlandı. Aşağıda 20 pilotun finiş sıralaması var.',
      button('Yeni yarış hafta sonu'));
    onClick('primary', () => {
      weekend = newWeekend();
      report = '';
      persist();
      draw(true);
    });
  } else if (race.pending === 'start') {
    panel('KALKIŞ', 'Start ışıklarına hazır ol', 'Beş kırmızı ışık söndüğünde dokun. Erken kalkış 5 saniye ceza getirir.',
      button('Start ışıklarını başlat'));
    onClick('primary', startLights);
  } else if (race.pending === 'apex') {
    panel('MÜDAHALE', 'Apex çizgisini yakala', 'Viraja girişte basılı tut. İbre yeşil aralığa geldiğinde bırak.',
      button('Viraja gir'));
    onClick('primary', apex);
  } else if (race.pending === 'drs') {
    panel('MÜDAHALE', 'DRS ile atak yap', 'Hızlanmak için basılı tut. İbre yeşile geldiğinde sağa veya sola kaydır.',
      button('Atağa hazırlan'));
    onClick('primary', drs);
  } else if (race.pending === 'pit') {
    const tyre = pitTyre ?? (race.wet ? 'wet' : 'medium');
    const mismatch = race.wet !== (race.drivers[0]!.tyre === 'wet');
    panel('TAKIM TELSİZİ', 'Pit kararı',
      mismatch ? 'Zemin değişti. Zemine uygun hamur seçip pite gir veya pistte kal.' :
        'Lastikler aşındı. Yeni hamur seçip pite gir veya pistte kal.',
      tyreButtons(tyre) + `<div class="action-row">${button('Pite gir')}${button('Pistte kal', 'stay-out', 'secondary')}</div>`);
    onTyres(chosen => { pitTyre = chosen; });
    onClick('primary', () => pitStop(pitTyre ?? tyre));
    onClick('stay-out', () => commitAction({ score: 0, stayOut: true }, 'Pistte kaldın.'));
  } else {
    const description = report || `Takılı hamur: ${tyreInfo[race.drivers[0]!.tyre].name}. Kritik anlarda yarış otomatik olarak durur.`;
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
    weekend.race = step(weekend.race);
    persist();
    updateTelemetry();
    if (weekend.race.phase !== 'racing') {
      paused = true;
      renderControl();
      announce(control.querySelector('h2')?.textContent ?? '');
      if (document.activeElement === document.body) element('primary').focus({ preventScroll: true });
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
  panel('SIRALAMA', 'Sektör zamanlaması', 'Her yeşil bölgede bir kez dokun. Üç sektör sonunda grid sıran açıklanır.',
    meter(duration, targets, 480) + button('Sektörü tamamla'));
  const marker = element('marker');
  const begin = performance.now();
  timingButton('Sektörü tamamla', () => {
    const elapsed = performance.now() - begin;
    const sector = elapsed < 3750 ? 0 : elapsed < 6600 ? 1 : 2;
    if (attempted.has(sector) || elapsed >= duration) return;
    attempted.add(sector);
    scores[sector] = accuracy(elapsed, targets[sector]!, 700);
    element('control-description').textContent = `Sektör ${sector + 1}: %${Math.round(scores[sector]! * 100)} zamanlama`;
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
    announce(`Sıralama tamamlandı. Grid sıran P${grid}.`);
    draw(true);
  });
}

function startLights() {
  minigame = true;
  const countdown = 2100;
  const lightOut = countdown + 350 + Math.random() * 1500;
  panel('KALKIŞ', 'Işıklar sönünce dokun', 'Beş kırmızı ışığı bekle.',
    `<div class="lights" aria-hidden="true">${'<i></i>'.repeat(5)}</div>` + button('Kalkış yap'));
  const lights = Array.from(control.querySelectorAll('.lights i'));
  const caption = element('control-description');
  const begin = performance.now();
  let greenAt: number | undefined;
  timingButton('Kalkış yap', () => {
    if (greenAt === undefined) {
      finishMinigame({ score: 0, falseStart: true }, 'Erken kalkış. 5 saniye ceza.');
      return;
    }
    const reaction = performance.now() - greenAt;
    const score = clamp01(1 - Math.max(0, reaction - 300) / 650);
    finishMinigame({ score }, `Kalkış tepkin: ${Math.round(reaction)} ms.`);
  });
  animate(now => {
    const elapsed = now - begin;
    for (const [index, light] of lights.entries()) {
      light.classList.toggle('on', elapsed >= index * (countdown / 5) && elapsed < lightOut);
    }
    if (elapsed >= lightOut && greenAt === undefined) {
      greenAt = now;
      caption.textContent = 'ŞİMDİ DOKUN';
      announce('Işıklar söndü.');
    }
    if (greenAt !== undefined && now - greenAt >= 1700) {
      finishMinigame({ score: 0 }, 'Kalkış gecikti.');
    }
  });
}

function apex() {
  holdChallenge('apex', 1700, 1120, 230, 'Viraja basılı gir', 'İbre yeşil bölgedeyken bırak.',
    elapsed => finishMinigame({ score: accuracy(elapsed, 1120, 550) }, 'Apex müdahalesi tamamlandı.'));
}

function drs() {
  holdChallenge('drs', 2100, 1480, 320, 'Hızlan ve kaydır',
    'Yeşildeyken sağa veya sola kaydır. Klavyede basılı tutarken ok tuşunu kullan.',
    (elapsed, swiped) => finishMinigame(
      { score: swiped ? accuracy(elapsed, 1480, 650) : 0 },
      swiped ? 'DRS atağı tamamlandı.' : 'DRS fırsatı kaçtı.',
    ));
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
  panel('PİT SERVİSİ', 'Dört lastik, dört dokunuş', 'İbre her yeşil bölgeye geldiğinde bir kez dokun.',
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
    finishMinigame({ score, tyre }, `Pit servisi: ${(4.8 - 2.7 * score).toFixed(1)} sn. ${tyreInfo[tyre].name} lastikler takıldı.`);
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
