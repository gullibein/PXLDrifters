// Space station: market (shared economy), shipyard (upgrades), cantina (crew for hire).
import { view, rect, text, wrap, panel, button, hover, draw, outline, PAL } from '../core/gfx';
import { pressed, setTouchBtns } from '../core/input';
import { sfx } from '../core/audio';
import { game, Mode, removeMode, toast, progress, save } from '../game';
import { stationPrices, stationRecruits } from '../gen';
import { PARTS, PART_IDS, RES, RES_IDS, MAX_PART, SKILLS, SKILL_NAME, SPECIES } from '../data';
import { addCargo, bagText, cargoCap, cargoUsed, hasBag, maxFuel, maxHull, sysSave, takeBag, upgradeCost } from '../state';
import { portrait } from '../art';

export function stationMode(): Mode {
  const st = game.st, stn = game.sys.station!;
  const prices = stationPrices(stn.seed, RES_IDS, (id) => RES[id].price);
  const recruits = stationRecruits(stn.seed);
  const ss = sysSave(st, game.sys.def.id);
  let tab = 0, page = 0;
  const leave = () => { removeMode(self); save(); };
  const self: Mode = {
    update() {
      if (pressed('Escape')) leave();
    },
    draw() {
      setTouchBtns([]);
      const W = view.w, H = view.h;
      const w = Math.min(316, W - 4), h = Math.min(176, H - 4), x = Math.floor((W - w) / 2), y = Math.floor((H - h) / 2);
      rect(0, 0, W, H, '#14152a');
      for (let i = 0; i < 40; i++) rect((i * 61) % W, (i * 37) % H, 1, 1, PAL.e);
      panel(x, y, w, h, stn.name);
      ['MARKET', 'SHIPYARD', 'CANTINA'].forEach((t, i) => {
        if (button(x + 6 + i * 62, y + 16, 60, 12, t, { on: tab === i })) { tab = i; sfx('ui'); }
      });
      if (button(x + w - 62, y + 16, 56, 12, 'UNDOCK')) return leave();
      text(`~${Math.floor(st.credits)}   CARGO ${cargoUsed(st)}/${cargoCap(st)}`, x + w - 6, y + 4, PAL.y, 2);
      let ry = y + 33;
      if (tab === 0) {
        text('GOODS', x + 6, ry, PAL.s); text('HAVE', x + 100, ry, PAL.s, 2); text('SELL', x + 132, ry, PAL.s, 2);
        ry += 9;
        for (const r of RES_IDS) {
          const have = Math.floor(st.cargo[r] ?? 0), sell = prices[r], buy = Math.ceil(sell * 1.3);
          const good = sell > RES[r].price * 1.15, bad = sell < RES[r].price * 0.85;
          rect(x + 6, ry + 2, 5, 5, RES[r].color);
          text(RES[r].name, x + 14, ry + 1, have ? PAL.w : PAL.d);
          text(String(have), x + 100, ry + 1, have ? PAL.w : PAL.d, 2);
          text('~' + sell, x + 132, ry + 1, good ? PAL.l : bad ? PAL.o : PAL.w, 2);
          if (button(x + 138, ry, 34, 9, 'SELL', { off: have < 1 })) { st.cargo[r] = have - 1; st.credits += sell; st.stats.sold++; sfx('pick'); progress(); }
          if (button(x + 174, ry, 30, 9, 'ALL', { off: have < 1 })) { st.cargo[r] = 0; st.credits += sell * have; st.stats.sold += have; sfx('good'); progress(); }
          const sellable = r !== 'relic' && r !== 'bio';
          if (sellable && button(x + 210, ry, 56, 9, 'BUY ~' + buy, { off: st.credits < buy || cargoUsed(st) >= cargoCap(st) })) { st.credits -= buy; addCargo(st, r, 1); sfx('ui'); }
          if (hover(x + 6, ry, 130, 9)) text(good ? 'THIS STATION PAYS WELL FOR ' + RES[r].name : bad ? 'POOR PRICE HERE - TRY ANOTHER STATION' : '', x + 6, y + h - 11, good ? PAL.l : PAL.o);
          ry += 10;
        }
      } else if (tab === 1) {
        const hullNeed = maxHull(st) - Math.ceil(st.ship.hull), fuelNeed = Math.ceil(maxFuel(st) - st.ship.fuel - 0.05);
        if (button(x + 6, ry, 148, 12, hullNeed > 0 ? `REPAIR HULL ~${hullNeed * 4}` : 'HULL IS FINE', { off: hullNeed <= 0 || st.credits < 4 })) {
          const n = Math.min(hullNeed, Math.floor(st.credits / 4)); st.credits -= n * 4; st.ship.hull = Math.ceil(st.ship.hull) + n; sfx('good');
        }
        if (button(x + 158, ry, 148, 12, fuelNeed > 0 ? `REFUEL ~${fuelNeed * 5}` : 'TANK IS FULL', { off: fuelNeed <= 0 || st.credits < 5 })) {
          const n = Math.min(fuelNeed, Math.floor(st.credits / 5)); st.credits -= n * 5; st.ship.fuel = Math.min(maxFuel(st), st.ship.fuel + n); sfx('good');
        }
        ry += 16;
        let tip = st.blueprints ? 'ANCIENT BLUEPRINT: YOUR NEXT UPGRADE COSTS NO CREDITS' : '';
        for (const p of PART_IDS) {
          const lvl = st.ship.parts[p], up = upgradeCost(st, p);
          text(PARTS[p].name, x + 6, ry + 1, PAL.w);
          for (let i = 0; i < MAX_PART; i++) rect(x + 66 + i * 6, ry + 1, 5, 7, i < lvl ? PAL.l : PAL.e);
          if (up) {
            const cost = st.blueprints ? 0 : up.cost, ok = st.credits >= cost && hasBag(st.cargo, up.need);
            const label = (st.blueprints ? 'FREE (BLUEPRINT)' : `~${cost}`) + (up.need ? ' + ' + bagText(up.need) : '');
            if (button(x + 96, ry, w - 102, 9, label, { off: !ok })) {
              if (st.blueprints) st.blueprints--; else st.credits -= cost;
              takeBag(st.cargo, up.need);
              st.ship.parts[p]++;
              if (p === 'hull') st.ship.hull += 6;
              sfx('good');
              toast(PARTS[p].name + ' UPGRADED!', PAL.l);
            }
            if (hover(x + 6, ry, w - 12, 10)) tip = PARTS[p].desc + (up.need && !hasBag(st.cargo, up.need) ? ' - BRING ' + bagText(up.need) : '');
          } else text('MAXED OUT', x + 100, ry + 1, PAL.y);
          ry += 10;
        }
        wrap(tip, w - 14).slice(0, 2).forEach((l, i) => text(l, x + 6, y + h - 21 + i * 9, PAL.s));
      } else {
        text('CREW FOR HIRE', x + 6, ry, PAL.s);
        text(`YOUR CREW ${st.crew.length}/8`, x + w - 6, ry, PAL.s, 2);
        ry += 11;
        // one card per recruit: three across, or two with paging on a narrow screen
        const cols = w >= 300 ? 3 : 2, gap = 4, cw = Math.floor((w - 12 - gap * (cols - 1)) / cols), ch = y + h - ry - (cols < 3 ? 22 : 6);
        const pages = Math.ceil(recruits.length / cols);
        page = Math.min(page, pages - 1);
        recruits.slice(page * cols, page * cols + cols).forEach((r, i) => {
          const cx = x + 6 + i * (cw + gap);
          rect(cx, ry, cw, ch, '#20233a');
          outline(cx, ry, cw, ch, PAL.e);
          draw(portrait({ id: 1000 + r.key + (stn.seed % 1000) * 10, species: r.species, hue: r.hue }), cx + 4, ry + 4);
          text(r.name, cx + 20, ry + 4, PAL.w);
          text(SPECIES[r.species], cx + 20, ry + 12, PAL.s);
          SKILLS.forEach((sk, k) => {
            const sy = ry + 24 + k * 10, v = r.skills[sk];
            text(SKILL_NAME[sk], cx + 4, sy, v >= 3 ? PAL.l : v ? PAL.w : PAL.d);
            for (let q = 0; q < 4; q++) rect(cx + cw - 4 - (4 - q) * 6, sy + 1, 5, 5, q < v ? (v >= 3 ? PAL.l : PAL.y) : PAL.e);
          });
          if (ss.hired.includes(r.key)) text('JOINED YOU', cx + cw / 2, ry + ch - 14, PAL.t, 1);
          else if (button(cx + 4, ry + ch - 17, cw - 8, 13, 'HIRE ~' + r.cost, { off: st.credits < r.cost || st.crew.length >= 8 })) {
            st.credits -= r.cost;
            st.crew.push({ id: st.nextId++, name: r.name, species: r.species, hue: r.hue, skills: { ...r.skills }, hp: 100, xp: 0, level: 1, loc: 'ship', job: '' });
            ss.hired.push(r.key);
            st.stats.hires++;
            sfx('good');
            toast(r.name + ' JOINED THE CREW!', PAL.l);
            progress();
          }
        });
        if (pages > 1 && button(x + w - 76, y + h - 18, 70, 13, 'MORE >')) page = (page + 1) % pages;
      }
    },
  };
  return self;
}
