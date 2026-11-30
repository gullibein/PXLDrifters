// Space station: market (shared economy), shipyard (upgrades), cantina (crew for hire).
import { view, rect, text, wrap, panel, button, hot, ui, narrow, PAL } from '../core/gfx';
import { pressed, setTouchBtns } from '../core/input';
import { sfx } from '../core/audio';
import { game, Mode, removeMode, toast, progress, save } from '../game';
import { stationPrices, stationRecruits } from '../gen';
import { PARTS, PART_IDS, RES, RES_IDS, MAX_PART, SPECIES } from '../data';
import { addCargo, bagText, cargoCap, cargoUsed, hasBag, maxFuel, maxHull, sysSave, takeBag, upgradeCost } from '../state';
import { crewCard, cardCols } from './screens';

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
      const W = view.w, H = view.h, slim = narrow();
      const w = Math.min(316, W - 4), h = slim ? H - 4 : Math.min(176, H - 4), x = Math.floor((W - w) / 2), y = Math.floor((H - h) / 2);
      const inner = w - 12;
      rect(0, 0, W, H, '#14152a');
      for (let i = 0; i < 40; i++) rect((i * 61) % W, (i * 37) % H, 1, 1, PAL.e);
      panel(x, y, w, h, stn.name);
      ui.nav = true;
      const status = `~${Math.floor(st.credits)}   CARGO ${cargoUsed(st)}/${cargoCap(st)}`;
      // wide: credits in the title bar, tabs and UNDOCK on one row.
      // narrow: UNDOCK in the title bar, credits on their own line, three tabs across the full width.
      const tabY = y + (slim ? 27 : 16), tabW = slim ? Math.floor((inner - 4) / 3) : 60;
      ['MARKET', 'SHIPYARD', 'CANTINA'].forEach((t, i) => {
        if (button(x + 6 + i * (tabW + 2), tabY, tabW, 12, t, { on: tab === i })) { tab = i; sfx('ui'); }
      });
      if (slim ? button(x + w - 46, y + 2, 44, 11, 'UNDOCK') : button(x + w - 62, y + 16, 56, 12, 'UNDOCK')) return leave();
      if (slim) text(status, x + 6, y + 16, PAL.y);
      else text(status, x + w - 6, y + 4, PAL.y, 2);
      let ry = tabY + 17;
      if (tab === 0) {
        // columns: goods, how many you have, then buttons. In a narrow view the buttons carry the prices themselves.
        const cHave = slim ? 70 : 100, pitch = slim ? 12 : 10;
        text('GOODS', x + 6, ry, PAL.s); text('HAVE', x + cHave, ry, PAL.s, 2);
        if (slim) { text('SELL', x + 89, ry, PAL.s, 1); text('BUY', x + 145, ry, PAL.s, 1); }
        else text('SELL', x + 132, ry, PAL.s, 2);
        ry += 9;
        let tip = '', tipCol: string = PAL.l;
        for (const r of RES_IDS) {
          const have = Math.floor(st.cargo[r] ?? 0), sell = prices[r], buy = Math.ceil(sell * 1.3);
          const good = sell > RES[r].price * 1.15, bad = sell < RES[r].price * 0.85, priceCol = good ? PAL.l : bad ? PAL.o : PAL.w;
          const sellOne = () => { st.cargo[r] = have - 1; st.credits += sell; st.stats.sold++; sfx('pick'); progress(); };
          const sellAll = () => { st.cargo[r] = 0; st.credits += sell * have; st.stats.sold += have; sfx('good'); progress(); };
          const buyOne = () => { st.credits -= buy; addCargo(st, r, 1); sfx('ui'); };
          const canBuy = r !== 'relic' && r !== 'bio', buyOff = st.credits < buy || cargoUsed(st) >= cargoCap(st);
          rect(x + 6, ry + 2, 5, 5, RES[r].color);
          text(slim ? RES[r].short : RES[r].name, x + 14, ry + 1, have ? PAL.w : PAL.d);
          text(String(have), x + cHave, ry + 1, have ? PAL.w : PAL.d, 2);
          if (slim) {
            if (button(x + 74, ry, 30, 10, '~' + sell, { off: have < 1, color: priceCol })) sellOne();
            if (button(x + 106, ry, 22, 10, 'ALL', { off: have < 1 })) sellAll();
            if (canBuy && button(x + 130, ry, 30, 10, '~' + buy, { off: buyOff })) buyOne();
          } else {
            text('~' + sell, x + 132, ry + 1, priceCol, 2);
            if (button(x + 138, ry, 34, 9, 'SELL', { off: have < 1 })) sellOne();
            if (button(x + 174, ry, 30, 9, 'ALL', { off: have < 1 })) sellAll();
            if (canBuy && button(x + 210, ry, 56, 9, 'BUY ~' + buy, { off: buyOff })) buyOne();
          }
          if (hot(x + 6, ry, inner, pitch - 1) && (good || bad)) { tip = good ? 'THIS STATION PAYS WELL FOR ' + RES[r].name : 'POOR PRICE HERE - TRY ANOTHER STATION'; tipCol = good ? PAL.l : PAL.o; }
          ry += pitch;
        }
        wrap(tip, inner).slice(0, 2).forEach((l, i) => text(l, x + 6, y + h - (slim ? 21 : 11) + i * 9, tipCol));
      } else if (tab === 1) {
        const hullNeed = maxHull(st) - Math.ceil(st.ship.hull), fuelNeed = Math.ceil(maxFuel(st) - st.ship.fuel - 0.05);
        const half = slim ? Math.floor((inner - 4) / 2) : 148;
        if (button(x + 6, ry, half, 12, hullNeed > 0 ? (slim ? `REPAIR ~${hullNeed * 4}` : `REPAIR HULL ~${hullNeed * 4}`) : slim ? 'HULL OK' : 'HULL IS FINE', { off: hullNeed <= 0 || st.credits < 4 })) {
          const n = Math.min(hullNeed, Math.floor(st.credits / 4)); st.credits -= n * 4; st.ship.hull = Math.ceil(st.ship.hull) + n; sfx('good');
        }
        if (button(x + 10 + half, ry, half, 12, fuelNeed > 0 ? `REFUEL ~${fuelNeed * 5}` : slim ? 'TANK FULL' : 'TANK IS FULL', { off: fuelNeed <= 0 || st.credits < 5 })) {
          const n = Math.min(fuelNeed, Math.floor(st.credits / 5)); st.credits -= n * 5; st.ship.fuel = Math.min(maxFuel(st), st.ship.fuel + n); sfx('good');
        }
        ry += 16;
        let tip = st.blueprints ? 'ANCIENT BLUEPRINT: YOUR NEXT UPGRADE COSTS NO CREDITS' : '';
        for (const p of PART_IDS) {
          const lvl = st.ship.parts[p], up = upgradeCost(st, p);
          // one line per part: name, level pips, then the upgrade button filling the rest of the row.
          // In a narrow view the button carries the price alone and any materials go on a line underneath.
          const px = slim ? x + 62 : x + 66, bx = px + 4 * 6 + (slim ? 4 : 6), bw = x + w - 6 - bx;
          text(PARTS[p].name, x + 6, ry + 1, PAL.w);
          for (let i = 0; i < MAX_PART; i++) rect(px + i * 6, ry + 1, 5, 7, i < lvl ? PAL.l : PAL.e);
          let rowH = slim ? 12 : 10;
          if (up) {
            const cost = st.blueprints ? 0 : up.cost, hasNeed = hasBag(st.cargo, up.need), ok = st.credits >= cost && hasNeed;
            const price = st.blueprints ? (slim ? 'FREE' : 'FREE (BLUEPRINT)') : `~${cost}`;
            const label = slim ? price : price + (up.need ? ' + ' + bagText(up.need) : '');
            if (slim && up.need) { text('+ ' + bagText(up.need), x + 14, ry + 11, hasNeed ? PAL.l : PAL.o); rowH = 21; }
            if (button(bx, ry, bw, slim ? 10 : 9, label, { off: !ok })) {
              if (st.blueprints) st.blueprints--; else st.credits -= cost;
              takeBag(st.cargo, up.need);
              st.ship.parts[p]++;
              if (p === 'hull') st.ship.hull += 6;
              sfx('good');
              toast(PARTS[p].name + ' UPGRADED!', PAL.l);
            }
            if (hot(x + 6, ry, inner, rowH)) tip = PARTS[p].desc + (up.need && !hasNeed ? ' - BRING ' + bagText(up.need) : '');
          } else text('MAXED OUT', bx + 4, ry + 1, PAL.y);
          ry += rowH;
        }
        wrap(tip, inner).slice(0, 2).forEach((l, i) => text(l, x + 6, y + h - 21 + i * 9, PAL.s));
      } else {
        text('CREW FOR HIRE', x + 6, ry, PAL.s);
        text(`YOUR CREW ${st.crew.length}/8`, x + w - 6, ry, PAL.s, 2);
        ry += 11;
        // one card per recruit: three across, or two with paging on a narrow screen
        const cols = cardCols(w), gap = 4, cw = Math.floor((w - 12 - gap * (cols - 1)) / cols), ch = Math.min(118, y + h - ry - (cols < 3 ? 22 : 6));
        const pages = Math.ceil(recruits.length / cols);
        page = Math.min(page, pages - 1);
        recruits.slice(page * cols, page * cols + cols).forEach((r, i) => {
          const cx = x + 6 + i * (cw + gap);
          crewCard({ id: 1000 + r.key + (stn.seed % 1000) * 10, name: r.name, species: r.species, hue: r.hue, skills: r.skills }, SPECIES[r.species], cx, ry, cw, ch);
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
