// ?dev=factory: a small panel at the top left for the cannery coming in stage by stage
// (src/factory/slice.ts): one slider for the stage, 0 to 100, with a tick where each thing comes
// in or is swapped, and a play button that runs it from 0 to 100 at an even pace
// (stage.autoSeconds), or puts it back to 0. Everything goes through tune `stage.amount`.

const CSS = `
#factory-panel{position:fixed;top:8px;left:8px;z-index:19;display:flex;flex-direction:column;gap:5px;width:196px;padding:7px;
  border:1px solid #9d9585;border-radius:6px;background:rgba(255,253,246,.92);color:#222;
  font:12px/1.2 system-ui,sans-serif;user-select:none}
#factory-panel button{font:inherit;padding:4px 6px;border:1px solid #9d9585;border-radius:4px;background:#fffdf6;color:#222;cursor:pointer}
#factory-panel button:hover{background:#f0ebe0}
#factory-panel input[type=range]{width:100%;margin:0}
#factory-panel .fp-head{display:flex;justify-content:space-between;font-weight:600}
#factory-panel .fp-ticks{position:relative;height:9px;margin:-3px 7px 0}
#factory-panel .fp-ticks i{position:absolute;top:0;width:2px;height:7px;margin-left:-1px;border-radius:1px}
#factory-panel .fp-key{display:flex;gap:8px;color:#5a5348;font-size:11px}
#factory-panel .fp-row{display:grid;grid-template-columns:auto 1fr 1fr;gap:4px;align-items:center}
#factory-panel button.on{background:#3a2a33;border-color:#3a2a33;color:#fffdf6}
#factory-panel .fp-band{position:relative;height:13px;margin:0 7px;font-size:10px;line-height:13px;color:#fffdf6}
#factory-panel .fp-band span{position:absolute;top:0;height:13px;overflow:hidden;text-align:center;white-space:nowrap;border-radius:2px;opacity:.85}
#factory-panel .fp-key{flex-wrap:wrap;row-gap:2px}
#factory-panel .fp-key b{display:inline-block;width:8px;height:8px;margin-right:3px;border-radius:2px;vertical-align:-1px}
`;

/** The three stages, each from where it begins on the slider (tune stage.yardAt, factoryAt). */
const STAGES = [
  { label: '牧场', from: null, colour: '#7da453' },
  { label: '养殖场', from: 'stage.yardAt', colour: '#c9a24a' },
  { label: '工厂', from: 'stage.factoryAt', colour: '#b5432f' },
] as const;

/** Things with a tick where each comes in and is swapped. */
const PROPS = [
  { key: 'vac', label: '羊毛', colour: '#a07a4e' },
  { key: 'shear', label: '', colour: '#a07a4e' },
  { key: 'wash', label: '', colour: '#a07a4e' },
  { key: 'pen', label: '铁栏', colour: '#7a6a58' },
  { key: 'feeder', label: '喂食架', colour: '#3f7d5c' },
  { key: 'tank', label: '克隆槽', colour: '#3b7f8c' },
  { key: 'canner', label: '罐头机', colour: '#c0392b' },
] as const;

export function installFactoryPanel(): void {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.id = 'factory-panel';
  document.body.appendChild(root);
  const game = window.__game;
  const tune = game.tune;

  const head = document.createElement('div');
  head.className = 'fp-head';
  const title = document.createElement('span');
  title.textContent = '阶段';
  const number = document.createElement('span');
  head.append(title, number);
  const slider = document.createElement('input');
  slider.type = 'range';
  slider.min = '0';
  slider.max = '100';
  slider.step = '0.5';
  slider.dataset.stage = 'amount';
  const ticks = document.createElement('div');
  ticks.className = 'fp-ticks';
  const key = document.createElement('div');
  key.className = 'fp-key';
  for (const p of PROPS) {
    if (!p.label) continue;
    const k = document.createElement('span');
    const b = document.createElement('b');
    b.style.background = p.colour;
    k.append(b, p.label);
    key.appendChild(k);
  }
  // the three stages as a band under the slider, named
  const band = document.createElement('div');
  band.className = 'fp-band';
  root.append(head, slider, ticks, band, key);

  const drawTicks = (): void => {
    ticks.textContent = '';
    band.textContent = '';
    STAGES.forEach((s, k) => {
      const from = s.from ? tune.get(s.from) : 0;
      const next = STAGES[k + 1]?.from;
      const to = next ? tune.get(next) : 100;
      const part = document.createElement('span');
      part.style.left = `${from}%`;
      part.style.width = `${Math.max(0, to - from)}%`;
      part.style.background = s.colour;
      part.textContent = s.label;
      part.dataset.band = s.label;
      band.appendChild(part);
    });
    for (const p of PROPS) {
      for (const at of ['At', 'Mid', 'Late'] as const) {
        const i = document.createElement('i');
        i.style.left = `${tune.get(`stage.${p.key}${at}` as 'stage.cannerAt')}%`;
        i.style.background = p.colour;
        i.style.opacity = at === 'At' ? '0.55' : at === 'Mid' ? '0.8' : '1';
        ticks.appendChild(i);
      }
    }
  };

  // the play button: 0 to 100, stopped by a touch on the slider or a second click
  let run: { from: number; frame: number } | null = null;
  const stop = (): void => {
    if (run) cancelAnimationFrame(run.frame);
    run = null;
  };
  const tick = (now: number): void => {
    if (!run) return;
    const amount = Math.min(100, ((now - run.from) / 1000 / tune.get('stage.autoSeconds')) * 100);
    tune.set('stage.amount', amount);
    if (amount >= 100) run = null;
    else run.frame = requestAnimationFrame(tick);
    show();
  };
  slider.addEventListener('input', () => {
    stop();
    tune.set('stage.amount', Number(slider.value));
  });
  const play = document.createElement('button');
  play.type = 'button';
  play.dataset.stage = 'auto';
  play.addEventListener('click', () => {
    const running = run !== null;
    stop();
    if (running || tune.get('stage.amount') > 0) tune.set('stage.amount', 0);
    else run = { from: performance.now(), frame: requestAnimationFrame(tick) };
    show();
    play.blur();
  });
  root.appendChild(play);

  const show = (): void => {
    const amount = tune.get('stage.amount');
    number.textContent = String(Math.round(amount));
    if (document.activeElement !== slider) slider.value = String(amount);
    play.textContent = run ? '停（回到 0）' : amount > 0 ? '回到 0' : `自动播（${tune.get('stage.autoSeconds')} 秒）`;
  };
  tune.onChange((path) => {
    if (path.startsWith('stage.')) show();
    if (/^stage\.((vac|shear|wash|pen|feeder|tank|canner)(At|Mid|Late)|yardAt|factoryAt)$/.test(path)) drawTicks();
  });
  drawTicks();
  show();
}
