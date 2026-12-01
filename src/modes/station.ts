// Space station: market (shared economy), shipyard (upgrades), cantina (crew for hire).
import { view, rect, text, wrap, panel, button, hot, hover, ui, narrow, PAL } from '../core/gfx';
import { pressed, setTouchBtns, mouse } from '../core/input';
import { sfx } from '../core/audio';
import { game, Mode, removeMode, toast, progress, save } from '../game';
import { stationPrices, stationRecruits } from '../gen';
import { PARTS, PART_IDS, RES, RES_IDS, RES_GROUPS, ResId, MAX_PART, SPECIES } from '../data';
import { addCargo, bagText, cargoCap, cargoUsed, hasBag, maxFuel, maxHull, sysSave, takeBag, upgradeCost } from '../state';
import { crewCard, cardCols } from './screens';

export function stationMode(): Mode {
  const st = game.st, stn = game.sys.station!;
  const prices = stationPrices(stn.seed, RES_IDS, (id) => RES[id].price);
  const recruits = stationRecruits(stn.seed);
  const ss = sysSave(st, game.sys.def.id);
  let tab = 0, page = 0;
  // market: pick how many of each thing with + and -, then sell (or buy) the lot with one button
  let buying = false;
  const qty: Partial<Record<ResId, number>> = {};
  const clearQty = () => { for (const r of RES_IDS) qty[r] = 0; };
  // a + or - button that is held down keeps counting
  let holdId = '', holdNext = 0;
  const stepper = (id: string, x: number, y: number, w: number, h: number, label: string, off: boolean): boolean => {
    if (button(x, y, w, h, label, { off })) { holdId = id; holdNext = performance.now() + 350; return true; }
    if (!off && holdId === id && mouse.down && hover(x, y, w, h) && performance.now() >= holdNext) { holdNext = performance.now() + 70; return true; }
    return false;
  };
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
        if (!mouse.down) holdId = '';
        const canBuy = (r: ResId) => r !== 'relic' && r !== 'bio';
        const sellAt = (r: ResId) => prices[r], buyAt = (r: ResId) => Math.ceil(prices[r] * 1.3);
        for (const r of RES_IDS) qty[r] = Math.max(0, Math.min(qty[r] ?? 0, buying ? 99 : Math.floor(st.cargo[r] ?? 0)));
        const count = RES_IDS.reduce((n, r) => n + qty[r]!, 0);
        const total = RES_IDS.reduce((n, r) => n + qty[r]! * (buying ? buyAt(r) : sellAt(r)), 0);
        const room = cargoCap(st) - cargoUsed(st);
        // SELL / BUY switch on the left, the button that does the deal on the right
        (['SELL', 'BUY'] as const).forEach((m, i) => {
          if (button(x + 6 + i * 36, ry, 34, 12, m, { on: buying === (i === 1) }) && buying !== (i === 1)) { buying = i === 1; clearQty(); sfx('ui'); }
        });
        const dw = slim ? inner - 76 : 150, verb = buying ? 'BUY' : 'SELL';
        const dealLabel = count ? (slim ? `${verb} ${count}: ~${total}` : `${verb} ${count} FOR ~${total}`) : `PICK + TO ${verb}`;
        if (button(x + w - 6 - dw, ry, dw, 12, dealLabel, { off: !count || (buying && (total > st.credits || count > room)), def: count > 0 })) {
          for (const r of RES_IDS) {
            const n = qty[r]!;
            if (!n) continue;
            if (buying) addCargo(st, r, n);
            else { st.cargo[r] = (st.cargo[r] ?? 0) - n; st.stats.sold += n; }
          }
          st.credits += buying ? -total : total;
          clearQty();
          sfx('good');
          progress();
        }
        ry += slim ? 16 : 15;
        // goods by category: one column in a narrow view, two side by side otherwise
        const cw = slim ? inner : Math.floor((inner - 4) / 2), pitch = slim ? 12 : 10, bh = slim ? 10 : 9, ex = cw - 150;
        let tip = '', tipCol: string = PAL.s;
        const top = ry;
        let cx = x + 6;
        RES_GROUPS.forEach(([title, ids], gi) => {
          if (!slim && gi === 2) { cx += cw + 4; ry = top; } // second column
          text(title, cx, ry, PAL.y);
          ry += slim ? 10 : 9;
          for (const r of ids) {
            const have = Math.floor(st.cargo[r] ?? 0), n = qty[r]!, price = buying ? buyAt(r) : sellAt(r), on = buying ? canBuy(r) : have > 0;
            const dear = sellAt(r) > RES[r].price * 1.15, cheap = sellAt(r) < RES[r].price * 0.85;
            const goodDeal = buying ? cheap : dear, badDeal = buying ? dear : cheap;
            rect(cx, ry + 2, 5, 5, RES[r].color);
            text(RES[r].short, cx + 7, ry + 1, on ? PAL.w : PAL.d);
            text(String(have), cx + 62 + Math.floor(ex / 2), ry + 1, have ? PAL.w : PAL.d, 2);
            if (!buying || canBuy(r)) {
              text('~' + price, cx + 88 + ex, ry + 1, goodDeal ? PAL.l : badDeal ? PAL.o : on ? PAL.w : PAL.s, 2);
              const more = buying ? total + price <= st.credits && count < room : n < have;
              if (stepper(r + '-', cx + 91 + ex, ry, 10, bh, '-', n <= 0)) { qty[r] = n - 1; sfx('ui'); }
              text(String(n), cx + 109 + ex, ry + 1, n ? PAL.y : PAL.d, 1);
              if (stepper(r + '+', cx + 118 + ex, ry, 10, bh, '+', !more)) { qty[r] = n + 1; sfx('ui'); }
              if (!buying && button(cx + 130 + ex, ry, 20, bh, 'ALL', { off: have < 1, on: have > 0 && n === have })) { qty[r] = n === have ? 0 : have; sfx('ui'); }
            } else text('NOT SOLD', cx + 150 + ex, ry + 1, PAL.d, 2);
            if (hot(cx, ry, cw, pitch - 1) && (goodDeal || badDeal)) {
              tip = buying ? (goodDeal ? RES[r].name + ' IS CHEAP HERE' : RES[r].name + ' IS EXPENSIVE HERE') : goodDeal ? 'THIS STATION PAYS WELL FOR ' + RES[r].name : 'POOR PRICE HERE - TRY ANOTHER STATION';
              tipCol = goodDeal ? PAL.l : PAL.o;
            }
            ry += pitch;
          }
          ry += slim ? 2 : 3;
        });
        if (!tip) tip = buying && count > room ? 'NOT ENOUGH ROOM IN THE CARGO BAY' : buying && total > st.credits ? 'NOT ENOUGH CREDITS' : 'PRICE FOR ONE. GREEN = GOOD DEAL, ORANGE = POOR';
        wrap(tip, inner).slice(0, slim ? 2 : 1).forEach((l, i) => text(l, x + 6, y + h - (slim ? 21 : 11) + i * 9, tipCol));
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
