// Space station: market (shared economy), shipyard (upgrades), cantina (crew for hire).
import { view, rect, text, textW, wrap, panel, button, hot, hover, ui, narrow, focusNext, PAL, LH } from '../core/gfx';
import { pressed, down, setTouchBtns, mouse, touch } from '../core/input';
import { sfx } from '../core/audio';
import { hash2 } from '../core/rng';
import { game, Mode, removeMode, toast, progress, save } from '../game';
import { stationPrices, stationRecruits } from '../gen';
import { PARTS, SHIP_PARTS, SUIT_PARTS, PartId, RES, RES_IDS, RES_GROUPS, ResId, MAX_PART, SPECIES, SKILL_DESC, WEAPONS, GUN_IDS, AMMO_IDS, MAX_WEAPONS, MAX_AMMO, AUGMENTS, AUG_IDS, GADGETS, GADGET_IDS, GadgetId, GEAR, GEAR_IDS, MAX_GEAR } from '../data';
import { addCargo, bagText, cargoCap, cargoUsed, hasBag, maxFuel, maxHull, sysSave, takeBag, upgradeCost, weaponBays, ammoOf, fixLoadout, gearOf, addGear } from '../state';
import { crewCard, cardCols } from './screens';

export function stationMode(): Mode {
  const st = game.st, stn = game.sys.station!;
  const prices = stationPrices(stn.seed, RES_IDS, (id) => RES[id].price);
  const recruits = stationRecruits(stn.seed);
  const ss = sysSave(st, game.sys.def.id);
  let tab = 0, page = 0, armsPage = 0;
  // explorer's gear is a speciality: a station has some of it, or none (and then no GEAR tab). The first station
  // has flares and air; further out, each kind is in about half of the stations.
  const stock = GEAR_IDS.filter((id, i) => (game.sys.def.id === 0 ? id !== 'sonic' : hash2(stn.seed, i, 41) < 0.55));
  const TABS = stock.length ? ['MARKET', 'SHIP', 'ARMS', 'CREW', 'GEAR'] : ['MARKET', 'SHIP', 'ARMS', 'CREW'];
  // the cantina: the recruits, or the player's own crew (where one of them can be let go: asked twice)
  let mine = false, going = -1, goingUntil = 0;
  // on opening, and whenever the tab changes, the keyboard focus goes to the first button inside the panel
  // (not up on the tab names)
  let jump = true;
  const land = () => { if (jump) { jump = false; focusNext(); } };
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
    overlay: true, // the space outside stays in view behind the panel
    update() {
      if (pressed('Escape')) leave();
      // Tab steps through the tabs (Shift+Tab goes back)
      if (pressed('Tab')) { tab = (tab + (down('ShiftLeft', 'ShiftRight') ? TABS.length - 1 : 1)) % TABS.length; jump = true; sfx('ui'); }
    },
    draw() {
      setTouchBtns([]);
      const W = view.w, H = view.h, slim = narrow();
      // The panel sits under the flight HUD (which goes on showing credits, cargo, hull and fuel) and leaves the
      // space outside in view round it wherever the screen has room.
      const hud = slim ? 22 : 12;
      const w = slim ? Math.min(W - 4, Math.max(176, W - 24)) : Math.min(288, W - 32), h = slim ? Math.min(H - hud - 6, 284) : Math.min(164, H - hud - 4);
      const x = Math.floor((W - w) / 2), y = hud + 2, inner = w - 12;
      rect(0, hud, W, H - hud, 'rgba(12,13,24,0.5)');
      // clicking outside the panel undocks, like the UNDOCK button
      if (ui.enabled && mouse.clicked && !hover(x, y, w, h)) { mouse.clicked = false; return leave(); }
      panel(x, y, w, h, slim ? stn.name : stn.name.replace(/ STATION$/, ''));
      ui.nav = true;
      // tabs: on their own row in a narrow view, in the title bar otherwise
      // (market, shipyard, armoury, cantina - short names so that four fit across a phone)
      const nT = TABS.length, tabW = Math.floor((inner - 2 * (nT - 1)) / nT), wideW = [44, 32, 32, 32, 32];
      let tx = x + w - 50 - (wideW.slice(0, nT).reduce((a, b) => a + b, 0) + 2 * (nT - 1));
      TABS.forEach((t, i) => {
        const hit = slim ? button(x + 6 + i * (tabW + 2), y + 16, tabW, 12, t, { on: tab === i }) : button(tx, y + 2, wideW[i], 11, t, { on: tab === i });
        tx += wideW[i] + 2;
        if (hit && tab !== i) { tab = i; jump = true; sfx('ui'); }
      });
      if (button(x + w - 46, y + 2, 44, 11, 'UNDOCK')) return leave();
      let ry = slim ? y + 33 : y + 18;
      // a section heading, with a thin line above it to set the section off (not for one sitting right under the
      // title bar, which is line enough)
      const heading = (label: string, hx: number, hy: number, hw: number) => { if (hy > y + 20) rect(hx, hy - 2, hw, 1, PAL.d); text(label, hx, hy, PAL.y); };
      if (tab !== 2 || slim) land(); // (the armoury's wide layout lands on its weapon list instead: see below)
      if (tab === 0) {
        if (!mouse.down) holdId = '';
        const canBuy = (r: ResId) => r !== 'relic' && r !== 'bio';
        const sellAt = (r: ResId) => prices[r], buyAt = (r: ResId) => Math.ceil(prices[r] * 1.3);
        for (const r of RES_IDS) qty[r] = Math.max(0, Math.min(qty[r] ?? 0, buying ? 99 : Math.floor(st.cargo[r] ?? 0)));
        const count = RES_IDS.reduce((n, r) => n + qty[r]!, 0);
        const total = RES_IDS.reduce((n, r) => n + qty[r]! * (buying ? buyAt(r) : sellAt(r)), 0);
        const room = cargoCap(st) - cargoUsed(st);
        // One row per good: name, TOTAL (how many you have), PRICE (for one), then the - n + buttons at the right edge.
        // A narrow view puts each category's name on a line of its own; a wide one has no height to spare, so the
        // category names go in a column down the left instead.
        const cx = x + 6, cw = inner, pitch = slim ? 12 : 10, bh = slim ? 10 : 9, gut = slim ? 0 : 52;
        // TOTAL and PRICE share the space between the names and the buttons evenly (packed together if it is tight)
        const xN = gut + 50, xP = cw - 62, half = (xP - xN) / 2, xT = half >= textW('PRICE') + 2 ? Math.round(xN + half) : xP - textW('PRICE') - 4;
        // their headings sit on the MINERALS line when that leaves room for the word, else on a line of their own
        const inline = slim && textW('MINERALS') + 4 <= xT - textW('TOTAL');
        const heads = (hy: number) => { text('TOTAL', cx + xT, hy, PAL.s, 2); text('PRICE', cx + xP, hy, PAL.s, 2); };
        const headY = ry;
        if (!inline) { heads(ry); ry += 9; }
        let tip = '', tipCol: string = PAL.s;
        RES_GROUPS.forEach(([title, ids], gi) => {
          if (slim) { heading(title, cx, ry, cw); if (inline && gi === 0) heads(ry); ry += 10; }
          else { if (gi) rect(cx, ry - 1, cw, 1, PAL.e); text(title, cx, ry + 1, PAL.y); }
          for (const r of ids) {
            const have = Math.floor(st.cargo[r] ?? 0), n = qty[r]!, price = buying ? buyAt(r) : sellAt(r), on = buying ? canBuy(r) : have > 0;
            const dear = sellAt(r) > RES[r].price * 1.15, cheap = sellAt(r) < RES[r].price * 0.85;
            const goodDeal = buying ? cheap : dear, badDeal = buying ? dear : cheap;
            rect(cx + gut, ry + 2, 5, 5, RES[r].color);
            text(RES[r].short, cx + gut + 7, ry + 1, on ? PAL.w : PAL.d);
            text(String(have), cx + xT, ry + 1, have ? PAL.w : PAL.d, 2);
            if (!buying || canBuy(r)) {
              text('~' + price, cx + xP, ry + 1, goodDeal ? PAL.l : badDeal ? PAL.o : on ? PAL.w : PAL.s, 2);
              const more = buying ? total + price <= st.credits && count < room : n < have;
              if (stepper(r + '-', cx + cw - 59, ry, 10, bh, '-', n <= 0)) { qty[r] = n - 1; sfx('ui'); }
              text(String(n), cx + cw - 41, ry + 1, n ? PAL.y : PAL.d, 1);
              if (stepper(r + '+', cx + cw - 32, ry, 10, bh, '+', !more)) { qty[r] = n + 1; sfx('ui'); }
              if (!buying && button(cx + cw - 20, ry, 20, bh, 'ALL', { off: have < 1, on: have > 0 && n === have })) { qty[r] = n === have ? 0 : have; sfx('ui'); }
            } else text('NOT SOLD', cx + cw, ry + 1, PAL.d, 2);
            if (hot(cx, ry, cw, pitch - 1) && (goodDeal || badDeal)) {
              // (the wide layout only has a short space for this, beside the headings)
              tip = buying ? (goodDeal ? (slim ? RES[r].name + ' IS CHEAP HERE' : 'CHEAP HERE') : slim ? RES[r].name + ' IS EXPENSIVE HERE' : 'EXPENSIVE HERE')
                : goodDeal ? (slim ? 'THIS STATION PAYS WELL FOR ' + RES[r].name : 'GOOD PRICE HERE') : slim ? 'POOR PRICE HERE - TRY ANOTHER STATION' : 'POOR PRICE HERE';
              tipCol = goodDeal ? PAL.l : PAL.o;
            }
            ry += pitch;
          }
          if (slim) ry += 2;
        });
        // under the list: the SELL / BUY switch on the left, the button that does the deal on the right
        const by = ry + 2;
        (['SELL', 'BUY'] as const).forEach((m, i) => {
          if (button(x + 6 + i * 36, by, 34, 12, m, { on: buying === (i === 1) }) && buying !== (i === 1)) { buying = i === 1; clearQty(); sfx('ui'); }
        });
        const dw = slim ? inner - 76 : 150, verb = buying ? 'BUY' : 'SELL';
        const dealLabel = count ? (slim ? `${verb} ${count}: ~${total}` : `${verb} ${count} FOR ~${total}`) : `PICK + TO ${verb}`;
        if (button(x + w - 6 - dw, by, dw, 12, dealLabel, { off: !count || (buying && (total > st.credits || count > room)), def: count > 0 })) {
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
        ry = by + 14;
        if (!tip) tip = buying && count > room ? (slim ? 'NOT ENOUGH ROOM IN THE CARGO BAY' : 'CARGO BAY IS FULL') : buying && total > st.credits ? 'NOT ENOUGH CREDITS' : slim ? 'PRICE FOR ONE. GREEN = GOOD DEAL, ORANGE = POOR' : '';
        if (slim) { const lines = wrap(tip, inner).slice(0, 2), ty = y + h - 3 - lines.length * LH; if (ry <= ty) lines.forEach((l, i) => text(l, x + 6, ty + i * LH, tipCol)); }
        else text(tip, cx, headY, tipCol);
      } else if (tab === 1) {
        const hullNeed = maxHull(st) - Math.ceil(st.ship.hull), fuelNeed = Math.ceil(maxFuel(st) - st.ship.fuel - 0.05);
        const half = Math.floor((inner - 4) / 2);
        if (button(x + 6, ry, half, 12, hullNeed > 0 ? (slim ? `REPAIR ~${hullNeed * 4}` : `REPAIR HULL ~${hullNeed * 4}`) : slim ? 'HULL OK' : 'HULL IS FINE', { off: hullNeed <= 0 || st.credits < 4 })) {
          const n = Math.min(hullNeed, Math.floor(st.credits / 4)); st.credits -= n * 4; st.ship.hull = Math.ceil(st.ship.hull) + n; sfx('good');
        }
        if (button(x + 10 + half, ry, half, 12, fuelNeed > 0 ? `REFUEL ~${fuelNeed * 5}` : slim ? 'TANK FULL' : 'TANK IS FULL', { off: fuelNeed <= 0 || st.credits < 5 })) {
          const n = Math.min(fuelNeed, Math.floor(st.credits / 5)); st.credits -= n * 5; st.ship.fuel = Math.min(maxFuel(st), st.ship.fuel + n); sfx('good');
        }
        ry += 13;
        let tip = st.blueprints ? 'BLUEPRINT: YOUR NEXT UPGRADE COSTS NO CREDITS' : '';
        // one line per part: name, level pips, then the price button. Materials it also needs go on a short line
        // underneath. The ship's own parts come under SHIP, the astronaut's gear under SPACESUIT. One column in a
        // narrow view; two otherwise, with the last of the ship's parts heading the second.
        const cols = slim ? 1 : 2, cw = Math.floor((inner - 4 * (cols - 1)) / cols), top = ry;
        type Item = PartId | 'SHIP' | 'SPACESUIT' | 'column' | 'gap';
        const items: Item[] = slim ? ['SHIP', ...SHIP_PARTS, 'SPACESUIT', ...SUIT_PARTS] : ['SHIP', ...SHIP_PARTS.slice(0, 6), 'column', 'gap', ...SHIP_PARTS.slice(6), 'SPACESUIT', ...SUIT_PARTS];
        let rowsEnd = ry, cx = x + 6;
        for (const it of items) {
          if (it === 'column') { cx += cw + 4; ry = top; continue; }
          if (it === 'gap') { ry += 11; continue; }
          if (it === 'SHIP' || it === 'SPACESUIT') { ry += 2; heading(it, cx, ry, cw); ry += 9; continue; }
          const p = it, lvl = st.ship.parts[p], up = upgradeCost(st, p);
          text(PARTS[p].name, cx, ry + 1, PAL.w);
          for (let k = 0; k < MAX_PART; k++) rect(cx + 57 + k * 6, ry + 1, 5, 7, k < lvl ? PAL.l : PAL.e);
          let rowH = 11;
          if (up) {
            const cost = st.blueprints ? 0 : up.cost, hasNeed = hasBag(st.cargo, up.need), ok = st.credits >= cost && hasNeed;
            if (up.need) { text('+ ' + bagText(up.need), cx + 8, ry + 10, hasNeed ? PAL.l : PAL.o); rowH = slim ? 17 : 18; }
            if (button(cx + 84, ry, cw - 84, 10, st.blueprints ? `FREE (~${up.cost})` : `~${cost}`, { off: !ok })) { // (free with a blueprint: what it saves is said, to choose by)
              if (st.blueprints) st.blueprints--; else st.credits -= cost;
              takeBag(st.cargo, up.need);
              st.ship.parts[p]++;
              if (p === 'hull') st.ship.hull += 6;
              sfx('good');
              toast(PARTS[p].name + ' UPGRADED!', PAL.l);
            }
          } else text(cw - 86 < 56 ? 'MAXED' : 'MAXED OUT', cx + 86, ry + 1, PAL.y);
          if (hot(cx, ry, cw, rowH)) tip = PARTS[p].desc;
          ry += rowH;
          rowsEnd = Math.max(rowsEnd, ry);
        }
        ry = rowsEnd;
        { const lines = wrap(tip, inner).slice(0, slim ? 2 : 1), ty = y + h - 3 - lines.length * LH; if (ry <= ty) lines.forEach((l, i) => text(l, x + 6, ty + i * LH, PAL.s)); }
      } else if (tab === 2) {
        // ---- the armoury: guns for the ship's bays, missiles for its cannon, augments for its shield and maneuver
        // devices. What is on sale depends on how far from home the station is.
        const tier = game.sys.def.danger, bays = weaponBays(st), wide = !slim;
        // (side by side: the guns take the narrower column, so that a missile's name, count and price fit the other)
        const lw = wide ? Math.floor((inner - 6) * 0.45) : inner, rw = wide ? inner - 6 - lw : inner, pitch = 10, col2 = x + 6 + lw + 6;
        let tip = '', tipCol: string = PAL.s;
        const row = (cx: number, y0: number, cw: number, name: string, colr: string, label: string, off: boolean, desc: string, on = false): boolean => {
          text(name, cx, y0 + 1, colr);
          const hit = button(cx + cw - 44, y0, 44, 9, label, { off, on });
          if (hot(cx, y0, cw, pitch - 1)) tip = desc;
          return hit;
        };
        // guns: one you own can be sold back for half; you can own more than you have bays for, and choose which
        // are armed on the Ship Control Panel
        const full = st.weapons.length >= MAX_WEAPONS;
        const guns = (cx: number, y0: number, cw: number): number => {
          heading(`WEAPONS ${st.weapons.length}/${MAX_WEAPONS}`, cx, y0, cw); y0 += 9;
          if (wide) land();
          for (const id of GUN_IDS) {
            const wp = WEAPONS[id], have = st.weapons.includes(id), back = Math.floor(wp.price / 2);
            if (wp.tier > tier && !have) continue;
            if (have) {
              if (row(cx, y0, cw, wp.name, st.armed.includes(id) ? PAL.l : PAL.s, 'SELL', false, `${wp.desc}. SELLS FOR ~${back}`)) {
                st.weapons = st.weapons.filter((w) => w !== id); st.armed = st.armed.filter((w) => w !== id); st.credits += back; fixLoadout(st); sfx('pick');
              }
            } else if (row(cx, y0, cw, wp.name, PAL.w, `~${wp.price}`, full || st.credits < wp.price, wp.desc + (full ? '. NO ROOM FOR MORE WEAPONS' : ''))) {
              st.credits -= wp.price; st.weapons.push(id); sfx('good');
              if (st.armed.length < bays) { st.armed.push(id); toast(wp.name + ' FITTED AND ARMED!', PAL.l); }
              else toast(wp.name + ' BOUGHT. ARM IT ON THE SHIP CONTROL PANEL', PAL.y);
            }
            y0 += pitch;
          }
          return y0;
        };
        // missiles for the missile cannon
        const missiles = (cx: number, y0: number, cw: number): number => {
          heading('MISSILES', cx, y0, cw); y0 += 9;
          for (const id of AMMO_IDS) {
            const wp = WEAPONS[id], am = wp.ammo!, n = ammoOf(st, id);
            // (scrap bombs are a speciality: the first station has them, and about half of the others)
            if (wp.tier > tier || id === 'scrap' && !(game.sys.def.id === 0 || hash2(game.sys.def.seed, 77, 5) < 0.5)) continue;
            text(String(n), cx + 11, y0 + 1, n ? PAL.l : PAL.d, 2);
            text(wp.name, cx + 15, y0 + 1, PAL.w);
            const room = n + am.pack <= MAX_AMMO;
            if (button(cx + cw - 44, y0, 44, 9, (am.pack > 1 ? am.pack + ' ' : '') + '~' + am.price, { off: !room || st.credits < am.price })) {
              st.credits -= am.price; st.ammo[id] = n + am.pack; fixLoadout(st); sfx('good');
            }
            if (hot(cx, y0, cw, pitch - 1)) tip = `${wp.desc}. ${am.pack > 1 ? am.pack + ' FOR' : 'ONE FOR'} ~${am.price}` + (room ? '' : '. NO ROOM FOR MORE');
            y0 += pitch;
          }
          return y0;
        };
        const augs = (cx: number, y0: number, cw: number): number => {
          heading('SHIELD AUGMENTS', cx, y0, cw); y0 += 9;
          for (const id of AUG_IDS) {
            const au = AUGMENTS[id];
            if (au.tier > tier) continue;
            const have = st.augments.includes(id);
            if (row(cx, y0, cw, au.name, have ? PAL.d : PAL.w, have ? 'FITTED' : `~${au.price}`, have || st.credits < au.price, au.desc)) {
              st.credits -= au.price; st.augments.push(id); sfx('good'); toast(au.name + ' FITTED!', PAL.l);
            }
            y0 += pitch;
          }
          return y0;
        };
        // maneuver devices: a station deals in three kinds at most (the first station in the three simplest)
        const devices = (cx: number, y0: number, cw: number): number => {
          heading('MANEUVER DEVICES', cx, y0, cw); y0 += 9;
          const rank = (id: GadgetId) => hash2(game.sys.def.seed, GADGET_IDS.indexOf(id), 31);
          const onSale = GADGET_IDS.filter((id) => GADGETS[id].tier <= tier).sort((p, q) => rank(p) - rank(q)).slice(0, 3);
          for (const id of GADGET_IDS) {
            if (!onSale.includes(id)) continue;
            const gd = GADGETS[id], have = st.gadgets.includes(id), back = Math.floor(gd.price / 2);
            if (have) {
              if (row(cx, y0, cw, gd.name, st.gadget === id ? PAL.l : PAL.s, 'SELL', false, `${gd.desc}. SELLS FOR ~${back}`)) {
                st.gadgets = st.gadgets.filter((q) => q !== id); st.credits += back; fixLoadout(st); sfx('pick');
              }
            } else if (row(cx, y0, cw, gd.name, PAL.w, `~${gd.price}`, st.credits < gd.price, gd.desc)) {
              st.credits -= gd.price; st.gadgets.push(id); st.gadget = id; sfx('good');
              toast(`${gd.name} FITTED! ${touch.on ? 'USE ITS BUTTON' : 'TAP W TWICE'} IN A FIGHT`, PAL.l);
            }
            y0 += pitch;
          }
          return y0;
        };
        let low = ry;
        if (wide) {
          devices(x + 6, guns(x + 6, ry, lw) + 3, lw);
          low = augs(col2, missiles(col2, ry, rw) + 3, rw);
        } else {
          // (a phone has not the room for all four lists at once: two pages)
          const half = Math.floor((inner - 2) / 2);
          if (button(x + 6, ry, half, 11, 'GUNS+MISSILES', { on: armsPage === 0 }) && armsPage !== 0) { armsPage = 0; sfx('ui'); }
          if (button(x + 8 + half, ry, half, 11, 'SHIELD+DEVICE', { on: armsPage === 1 }) && armsPage !== 1) { armsPage = 1; sfx('ui'); }
          low = armsPage === 0 ? missiles(x + 6, guns(x + 6, ry + 16, inner) + 3, inner) : devices(x + 6, augs(x + 6, ry + 16, inner) + 3, inner);
        }
        if (!tip) { tip = `CHOOSE YOUR ${bays > 1 ? bays + ' ARMED WEAPONS' : 'ARMED WEAPON'} AND DEVICE ON THE SHIP PANEL${touch.on ? '' : ' (TAB)'}`; tipCol = PAL.d; }
        { const lines = wrap(tip, wide ? rw : inner).slice(0, 3), ty = y + h - 3 - lines.length * LH; if (low <= ty) lines.forEach((l, i) => text(l, wide ? col2 : x + 6, ty + i * LH, tipCol)); }
      } else if (tab === 3) {
        text(mine ? 'YOUR CREW' : 'CREW FOR HIRE', x + 6, ry, PAL.s);
        text(mine ? `${st.crew.length}/8` : `YOUR CREW ${st.crew.length}/8`, x + w - 6, ry, PAL.s, 2);
        ry += 11;
        // one card each: three across, or two on a narrow screen, with MORE for the rest. Under the cards, a line
        // or two on whatever is pointed at; under that, the button that turns from the recruits to the crew.
        const tipRows = slim ? 3 : 2, by = y + h - 16;
        const cols = cardCols(w), gap = 4, cw = Math.floor((w - 12 - gap * (cols - 1)) / cols), ch = Math.min(118, by - 4 - tipRows * LH - ry);
        const pages = Math.max(1, Math.ceil((mine ? st.crew.length : recruits.length) / cols));
        page = Math.min(page, pages - 1);
        if (going >= 0 && performance.now() > goingUntil) going = -1;
        let tip = '', tipCol: string = PAL.s, asked = false;
        if (!mine) recruits.slice(page * cols, page * cols + cols).forEach((r, i) => {
          const cx = x + 6 + i * (cw + gap);
          const sk = crewCard({ id: 1000 + r.key + (stn.seed % 1000) * 10, name: r.name, species: r.species, hue: r.hue, skills: r.skills }, SPECIES[r.species], cx, ry, cw, ch);
          if (sk) tip = SKILL_DESC[sk];
          // (someone hired here and let go since has not come back to the cantina)
          if (ss.hired.includes(r.key)) text(st.crew.some((c) => c.name === r.name && c.species === r.species && c.hue === r.hue) ? 'JOINED YOU' : 'MOVED ON', cx + cw / 2, ry + ch - 14, PAL.t, 1);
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
        else st.crew.slice(page * cols, page * cols + cols).forEach((c, i) => {
          const cx = x + 6 + i * (cw + gap), sure = going === c.id;
          const sk = crewCard(c, c.loc === 'ship' ? `${SPECIES[c.species]} L${c.level}` : `L${c.level} AT A BASE`, cx, ry, cw, ch);
          if (sk) tip = SKILL_DESC[sk];
          if (c.id === 0) text('THE CAPTAIN STAYS', cx + cw / 2, ry + ch - 14, PAL.t, 1);
          else if (button(cx + 4, ry + ch - 17, cw - 8, 13, sure ? 'REALLY?' : 'LET GO', { danger: sure })) {
            asked = true;
            if (!sure) { going = c.id; goingUntil = performance.now() + 6000; sfx('ui'); }
            else {
              st.crew = st.crew.filter((q) => q !== c);
              if (st.explorer === c.id) st.explorer = undefined;
              going = -1;
              sfx('pick');
              toast(c.name + ' LEFT THE CREW', PAL.y);
              save();
            }
          }
          if (going === c.id) { tip = `${c.name} WILL LEAVE FOR GOOD. PRESS AGAIN TO LET ${c.name} GO`; tipCol = PAL.o; }
        });
        // (a click anywhere else takes the question back)
        if (going >= 0 && mouse.clicked && !asked) going = -1;
        if (!tip) {
          if (!mine && st.crew.length >= 8) { tip = 'YOUR CREW IS FULL. LET SOMEONE GO TO MAKE ROOM'; tipCol = PAL.o; }
          else { tip = (touch.on ? 'TOUCH' : 'POINT AT') + ' A SKILL TO SEE WHAT IT IS GOOD FOR'; tipCol = PAL.d; }
        }
        wrap(tip, inner).slice(0, tipRows).forEach((l, i) => text(l, x + 6, ry + ch + 2 + i * LH, tipCol));
        if (button(x + 6, by, 70, 13, mine ? 'FOR HIRE' : 'YOUR CREW')) { mine = !mine; page = 0; going = -1; sfx('ui'); }
        if (pages > 1 && button(x + w - 76, by, 70, 13, 'MORE >')) { page = (page + 1) % pages; going = -1; sfx('ui'); }
      } else {
        // ---- explorer's gear: used up down on a planet (G there). How many are carried, the name, the price of one.
        heading(slim ? 'EXPLORER\'S GEAR' : 'EXPLORER\'S GEAR, FOR USE ON A PLANET', x + 6, ry, inner); ry += 10;
        const cw = Math.min(inner, 190);
        let tip = '';
        for (const id of stock) {
          const gd = GEAR[id], n = gearOf(st, id), room = n < MAX_GEAR;
          text(String(n), x + 6 + 7, ry + 1, n ? PAL.l : PAL.d, 2);
          text(gd.name, x + 6 + 11, ry + 1, PAL.w);
          if (button(x + 6 + cw - 44, ry, 44, 10, `~${gd.price}`, { off: !room || st.credits < gd.price })) { st.credits -= gd.price; addGear(st, id); sfx('good'); }
          if (hot(x + 6, ry, cw, 11)) tip = gd.desc + (room ? '' : '. YOU CAN CARRY NO MORE');
          ry += 12;
        }
        tip ||= stock.length === 1 ? GEAR[stock[0]].desc : '';
        { const lines = wrap(tip, inner).slice(0, 3), ty = y + h - 3 - lines.length * LH; if (ry <= ty) lines.forEach((l, i) => text(l, x + 6, ty + i * LH, PAL.s)); }
      }
    },
  };
  return self;
}
