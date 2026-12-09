// The pause screen. ESC (or the small pause button every flying, fighting and walking screen carries) stops the
// game where it stands. From here the sound and the music go on and off, and the help and the tips are a button
// away. The playing screens no longer spell out the controls line by line (a prompt still shows its own key): all of that lives in the help.
import { view, rect, text, textW, panel, button, wrap, PAL, ui, LH } from '../core/gfx';
import { pressed, touch, setTouchBtns } from '../core/input';
import { audio, saveSettings, sfx } from '../core/audio';
import { game, Mode, push, removeMode } from '../game';

/** a line of help: plain words, or [what to press, what it does] */
type Line = string | [string, string];
interface Section { id: string; title: string; keys?: Line[]; touch?: Line[]; notes?: Line[] }

const HELP: Section[] = [
  {
    id: 'space', title: 'FLYING THE SHIP',
    keys: [
      ['A, D', 'TURN'],
      ['W', 'THRUST'],
      ['S', 'BRAKE'],
      ['X', 'FIRE A MISSILE'],
      ['SPACE', 'MINING LASER (A MISSILE, WITHOUT ONE)'],
      ['B', 'AFTERBURNER, IF FITTED (OR TAP W TWICE)'],
      ['E', 'DOCK, LAND OR SALVAGE, WHEN OFFERED'],
      ['M', 'STAR MAP'],
      ['TAB', 'SHIP CONTROL PANEL'],
      ['ESC', 'PAUSE'],
    ],
    touch: [
      ['SWIPE', 'SIDEWAYS TO TURN'],
      ['2 FINGERS', 'HOLD THEM DOWN TO THRUST'],
      ['BUTTONS', 'BRAKE, BOOST AND MISSILE ARE AT THE BOTTOM. MAP, SHIP AND PAUSE ARE AT THE TOP'],
      ['LASER', 'A MINING LASER FIRES BY ITSELF AT A ROCK IN FRONT OF THE SHIP'],
      ['TAP', 'THE BUTTON THAT COMES UP TO DOCK, LAND OR SALVAGE'],
    ],
    notes: [
      'THE SHIP KEEPS DRIFTING THE WAY IT WAS GOING. TO SLOW DOWN, BRAKE, OR TURN ROUND AND THRUST. THRUSTING AND BRAKING BURN FUEL; DRIFTING IS FREE.',
      'COME UP TO A PLANET OR A STATION SLOWLY, WITHOUT THRUSTING, AND THE SHIP IS DRAWN INTO ORBIT ROUND IT. THRUST TO BREAK AWAY AGAIN.',
      'THE SMALL MAP IN THE CORNER SHOWS THE STAR SYSTEM. TO REACH ANOTHER STAR, OPEN THE STAR MAP AND JUMP: THAT COSTS FUEL.',
    ],
  },
  {
    id: 'trade', title: 'MINING AND TRADE',
    notes: [
      'ROCKS DRIFT IN THE ASTEROID BELT. A MISSILE BLOWS ONE APART: FLY THROUGH THE PIECES TO TAKE THE ORE ABOARD.',
      'MISSILES COST MONEY: SPEND THEM ON BIG ROCKS AND GOOD ORES. A LASER CANNON CUTS ROCKS FOR NOTHING.',
      'A STATION BUYS ORE AND SELLS FUEL, MISSILES, REPAIRS, PARTS AND WEAPONS. CREW CAN BE HIRED THERE. EVERY STATION HAS ITS OWN PRICES.',
      'GAS AND OIL REFINE INTO FUEL ON THE SHIP CONTROL PANEL. GAS CAN BE SCOOPED FROM ORBIT ROUND A GAS GIANT.',
    ],
  },
  {
    id: 'landing', title: 'LANDING',
    keys: [
      ['A, D', 'TURN OVER THE MAP. THE LANDER\'S SIDE JETS'],
      ['W', 'THRUST OVER THE MAP. THE LANDER\'S ENGINE'],
      ['E', 'LAND HERE. STEP OUT OF A STANDING LANDER'],
      ['Q', 'BACK TO ORBIT'],
    ],
    touch: [
      ['THE MAP', 'SWIPE SIDEWAYS TO TURN, HOLD TWO FINGERS DOWN TO THRUST'],
      ['LANDER', 'HOLD A FINGER DOWN FOR THE ENGINE, SLIDE IT SIDEWAYS FOR THE SIDE JETS'],
    ],
    notes: [
      'FROM ORBIT ROUND A PLANET, CHOOSE TO LAND. FLY OVER ITS MAP TO THE PLACE YOU WANT. THE LANDER IS THEN LET GO HIGH UP AND HAS TO BE FLOWN DOWN: SET IT DOWN GENTLY, ON LEVEL GROUND.',
      'TO LEAVE, BOARD THE LANDER AND FLY IT UP TO THE TOP OF THE SKY.',
      'THE LANDER\'S ENGINES OVERHEAT WHEN THEY ARE HELD TOO LONG: THEY CUT OUT, AND FIRE AGAIN ONCE THEY HAVE COOLED. WATCH THE HEAT GAUGE.',
      'ITS TANK IS FILLED ABOARD THE SHIP AND HAS TO LAST THE WAY DOWN AND THE WAY BACK UP. A LANDER WITH AN EMPTY TANK HAS TO BE TOWED BACK TO ORBIT, WHICH COSTS 120 CREDITS.',
    ],
  },
  {
    id: 'planet', title: 'ON A PLANET',
    keys: [
      ['A, D', 'WALK. INTO A WALL: TUNNEL THROUGH IT'],
      ['W', 'JETPACK (HOLD)'],
      ['SPACE', 'JUMP'],
      ['S', 'DRILL DOWN (HOLD)'],
      ['X', 'ZAPPER, ONCE YOU OWN ONE'],
      ['E', 'USE, PICK, SAY HELLO, BOARD THE LANDER'],
      ['B', 'BUILD'],
      ['C', 'BASE'],
      ['I', 'INFO ABOUT THIS PLACE'],
      ['G', 'GEAR, WHEN YOU CARRY ANY'],
    ],
    touch: [
      ['SWIPE', 'AND KEEP THE FINGER DOWN: SIDEWAYS TO WALK AND TUNNEL, UP TO FLY, DOWN TO DRILL'],
      ['2ND FINGER', 'FIRES THE ZAPPER, ONCE YOU OWN ONE'],
      ['TAP', 'THE BUTTON THAT COMES UP TO USE, PICK OR BOARD'],
    ],
    notes: [
      'ORE YOU DIG GOES IN THE BACKPACK. UNLOAD IT AT THE LANDER OR AT A HABITAT.',
      'THE TOP OF THE SCREEN SHOWS HEALTH, AIR, JETPACK AND THE TEMPERATURE. THE JETPACK FILLS UP AGAIN ON THE GROUND. A BETTER SUIT STANDS MORE HEAT AND COLD AND HOLDS MORE AIR.',
      'WHEN YOUR HEALTH RUNS OUT YOU ARE RESCUED TO THE LANDER FOR 20 CREDITS. THE BACKPACK STAYS WHERE YOU FELL: WALK OVER IT TO GET BACK WHAT WAS IN IT. IT WAITS THERE EVEN IF YOU LEAVE THE PLANET.',
      'ORDINARY RAIN AND THUNDER DO NO HARM. ACID, POISON AND FIRE RAIN DO: GET SOMETHING SOLID OVER YOUR HEAD.',
      'FOUR SQUARES DOWN IT IS DARK: YOU SEE AS FAR AS THE SUIT\'S LAMP REACHES, AND A BETTER SUIT HAS A BETTER LAMP. SOME STATIONS SELL GEAR FOR THE DARK.',
      'BUILD A HABITAT TO START A BASE. CREW POSTED THERE WORK THE BUILDINGS WHILE YOU ARE AWAY.',
    ],
  },
  {
    id: 'battle', title: 'FIGHTS',
    keys: [
      ['A, D', 'TURN'],
      ['W', 'THRUST'],
      ['S', 'BRAKE'],
      ['SPACE', 'FIRE'],
      ['SHIFT', 'SHIELD, WHILE HELD (F WORKS TOO)'],
      ['Q', 'NEXT WEAPON (OR PRESS ITS NUMBER)'],
      ['R', 'LOAD ANOTHER KIND OF MISSILE'],
      ['B', 'MANEUVER DEVICE (OR TAP W TWICE)'],
      ['X', 'WARP OUT OF THE FIGHT'],
      ['TAB', 'SHIP CONTROL PANEL'],
    ],
    touch: [
      ['SWIPE', 'SIDEWAYS TO TURN'],
      ['2 FINGERS', 'HOLD THEM DOWN TO THRUST'],
      ['BUTTONS', 'BRAKE, SHIELD, YOUR MANEUVER DEVICE AND FIRE'],
      ['TAP', 'A WEAPON TO CHOOSE IT, OR THE NAME OF THE MISSILE TO LOAD ANOTHER KIND'],
      ['WARP', 'TAKES YOU OUT OF THE FIGHT'],
    ],
    notes: [
      'THE SHIELD STOPS SHOTS WHILE IT IS UP, BUT IT RUNS DOWN. RAISE IT JUST BEFORE A SHOT LANDS FOR A PERFECT BLOCK: NOTHING GETS THROUGH AND THE SHIELD IS AS GOOD AS NEW.',
      'WARPING OUT TAKES A FEW SECONDS. START BEFORE THE HULL IS NEARLY GONE.',
    ],
  },
  {
    id: 'panels', title: 'PANELS AND MENUS',
    keys: [
      ['ARROWS', 'MOVE FROM BUTTON TO BUTTON. WHEN FLYING AND WALKING THEY WORK AS W, A, S, D'],
      ['ENTER', 'PRESS THE BUTTON (SPACE WORKS TOO)'],
      ['ESC', 'CLOSE THE PANEL'],
      ['1 TO 9', 'CHOOSE AN ANSWER BY ITS NUMBER'],
      ['TAB', 'IN A STATION: THE NEXT PAGE'],
      ['J', 'ON THE STAR MAP: JUMP'],
    ],
    notes: [
      'EVERYTHING ON A PANEL CAN BE CLICKED OR TAPPED AS WELL.',
      'THE SHIP CONTROL PANEL SHOWS THE SHIP, THE CREW AND THEIR POSTS, THE SHIP\'S SYSTEMS AND THE CARGO. THE GAME IS SAVED THERE, AND BY ITSELF AS YOU PLAY.',
    ],
  },
];

const TIPS = [
  'A MISSILE IS WASTED ON A SMALL IRON ROCK. BIG ROCKS AND RARE ORES PAY FOR THEMSELVES.',
  'A LASER CANNON CUTS ROCKS FOR NOTHING. IT ONLY HAS TO BE ON THE SHIP, NOT ARMED.',
  'ORDINARY RAIN DOES NO HARM. ACID, POISON AND FIRE RAIN DO.',
  'A HOLE THAT IS OPEN TO THE SKY IS NO SHELTER FROM RAIN. DIG SIDEWAYS, AND LEAVE A ROOF OVER YOUR HEAD.',
  'A GIANT WORM FEELS FOOTSTEPS AND DRILLING. IT CANNOT FEEL YOU IN THE AIR, AND IT KEEPS AWAY FROM THE LANDER.',
  'A GIANT WORM IS SLOWER THAN YOU ARE. WHEN THE GROUND SHAKES, DO NOT STAND AND WATCH.',
  'WHEN YOU CHOOSE WHERE TO LAND, THE SHIP\'S SCANNER PICKS UP OLD ALIEN WALLS FROM A FEW SQUARES AWAY.',
  'SOMEWHERE IN THE REMAINS OF AN ALIEN CITY THERE IS A VAULT. BREAK IT OPEN.',
  'RELICS ARE NO USE TO YOU, BUT STATIONS PAY WELL FOR THEM.',
  'DIVING USES THE AIR IN YOUR SUIT, EVEN ON A WORLD YOU CAN BREATHE ON. COME UP BEFORE IT RUNS OUT.',
  'A LOST BACKPACK WAITS WHERE YOU FELL, EVEN IF YOU LEAVE THE PLANET AND COME BACK LATER.',
  'AN EMPTY TANK IS NOT THE END. THE EMERGENCY THRUSTERS WILL LIMP YOU TO A STATION.',
  'GAS SCOOPED FROM A GAS GIANT CAN BE REFINED INTO FUEL ON THE SHIP CONTROL PANEL.',
  'A PLAIN MISSILE THAT WOULD MISS BY A PIXEL OR TWO TURNS IN AND HITS.',
  'WARPING OUT OF A FIGHT TAKES A FEW SECONDS. START EARLY.',
  'THE JETPACK FILLS UP AGAIN WHEN YOU STAND ON THE GROUND, AND FASTEST AT THE LANDER OR A HABITAT.',
  'COME UP TO A PLANET SLOWLY. TOO FAST, AND YOU FLY STRAIGHT PAST INSTEAD OF INTO ORBIT.',
  'EVERY FIVE SECONDS A CROSSHAIR CLOSES IN ON YOUR SHIP ON THE SMALL MAP.',
  'WITH BUILDINGS ON A PLANET, ORE THAT WILL NOT FIT IN THE SHIP GOES INTO THE BASE\'S STORE.',
  'WRECKS DRIFT HERE AND THERE IN SPACE. FLY UP TO ONE AND SALVAGE IT.',
  'LAVA HEATS YOUR SUIT FROM A LITTLE WAY OFF. KEEP AN EYE ON THE TEMPERATURE.',
  'ANCIENT BLUEPRINTS BUY A FREE UPGRADE AT A SHIPYARD.',
  'POST YOUR BEST PILOT AT THE HELM AND THE SHIP TURNS FASTER.',
  'EVERY STATION HAS ITS OWN PRICES. GREEN IS A GOOD DEAL, ORANGE A POOR ONE.',
  'RAISE THE SHIELD JUST BEFORE A SHOT LANDS FOR A PERFECT BLOCK.',
  'STAND CLOSE TO AN ALIEN ANIMAL AND IT IS LOGGED UNDER INFO. SOME OF THEM ARE FRIENDLY.',
  'STUCK DOWN A HOLE? THE RED RESCUE BUTTON TAKES YOU BACK TO THE LANDER. YOUR BACKPACK STAYS BEHIND.',
];
let tipOrder: number[] = [];
/** A tip at random: every one comes up once before any comes round again. */
function nextTip(): string {
  if (!tipOrder.length) {
    tipOrder = TIPS.map((_, i) => i);
    for (let i = tipOrder.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [tipOrder[i], tipOrder[j]] = [tipOrder[j], tipOrder[i]]; }
  }
  return TIPS[tipOrder.pop()!];
}

interface Row { key?: string; s: string; c: string; x: number }
interface Page { ids: string[]; rows: Row[] }
/**
 * The help laid out for a panel this wide and this many rows high. The sections run on one after another, each
 * under its heading; a paragraph is never split between two pages, and a heading never stands alone at the foot of one.
 */
function pages(inner: number, rows: number): Page[] {
  const out: Page[] = [];
  let page: Row[] = [], ids: string[] = [];
  const flush = () => { if (page.length) out.push({ ids, rows: page }); page = []; ids = []; };
  const blank: Row = { s: '', c: PAL.w, x: 0 };
  for (const sec of HELP) {
    const lines = [...((touch.on ? sec.touch : sec.keys) ?? []), ...(sec.notes ?? [])];
    const pairs = lines.filter((l): l is [string, string] => typeof l !== 'string');
    const keyW = pairs.length ? Math.max(...pairs.map((p) => textW(p[0]))) + 8 : 0;
    const head = (more: boolean): Row => ({ s: sec.title + (more ? ' (MORE)' : ''), c: PAL.a, x: 0 });
    const rowsOf = (l: Line): Row[] => typeof l !== 'string'
      ? wrap(l[1], inner - keyW).map((s, k) => ({ key: k ? undefined : l[0], s, c: PAL.w, x: keyW }))
      : wrap(l, inner).map((s) => ({ s, c: PAL.s, x: 0 }));
    // the list of what to press is kept together on one page if it can be; each paragraph of plain words is a block of its own
    const list = pairs.flatMap(rowsOf);
    const blocks: Row[][] = list.length < rows ? [...(list.length ? [list] : []), ...lines.filter((l) => typeof l === 'string').map(rowsOf)] : lines.map(rowsOf);
    blocks.forEach((para, i) => {
      // a gap before a new section, and before each block after its first
      let lead: Row[] = i === 0 ? [...(page.length ? [blank] : []), head(false)] : list.length < rows || !para[0].x ? [blank] : [];
      if (page.length + lead.length + para.length > rows) { flush(); lead = [head(i > 0)]; }
      page.push(...lead, ...para);
      if (!ids.includes(sec.id)) ids.push(sec.id);
    });
  }
  flush();
  return out;
}

type View = 'menu' | 'help' | 'tips';
/**
 * `start`: the pause menu, or (from a HELP button somewhere else) straight to the help, which then closes
 * instead of going back to the menu. `topic`: the help opens at this section.
 */
export function pauseMode(start: View = 'menu', topic?: string): Mode {
  const under = game.stack[game.stack.length - 1];
  topic ??= under?.help;
  let v: View = start, page = -1, tip = '';
  const back = () => {
    sfx('ui');
    if (v === 'menu' || start !== 'menu') removeMode(self);
    else v = 'menu';
  };
  const self: Mode = {
    overlay: true,
    update() {
      if (pressed('Escape')) back();
    },
    draw() {
      const W = view.w, H = view.h;
      setTouchBtns([]);
      rect(0, 0, W, H, 'rgba(12,13,24,0.6)');
      ui.nav = true;
      if (v === 'menu') {
        const w = Math.min(124, W - 12), h = 18 + 6 * 16 + 3, x = Math.floor((W - w) / 2), y = Math.max(2, Math.floor((H - h) / 2));
        panel(x, y, w, h, 'PAUSED');
        let by = y + 18;
        const item = (label: string, def = false) => { const hit = button(x + 8, by, w - 16, 13, label, { def }); by += 16; return hit; };
        if (item('RESUME', true)) back();
        if (item(audio.muted ? 'SOUND: OFF' : 'SOUND: ON')) { audio.muted = !audio.muted; saveSettings(); sfx('ui'); }
        if (item(audio.music ? 'MUSIC: ON' : 'MUSIC: OFF')) { audio.music = !audio.music; saveSettings(); sfx('ui'); }
        if (item(audio.synth ? 'SOUND FX: NEW' : 'SOUND FX: OLD')) { audio.synth = !audio.synth; saveSettings(); sfx('good'); } // (the new ones are made with the music's synthesizer; this plays one to hear the difference)
        if (item('HELP')) { v = 'help'; page = -1; sfx('ui'); }
        if (item('TIPS')) { v = 'tips'; tip = nextTip(); sfx('ui'); }
      } else if (v === 'tips') {
        const w = Math.min(230, W - 12), inner = w - 16, lines = wrap(tip, inner);
        const h = 18 + lines.length * LH + 6 + 13 + 6, x = Math.floor((W - w) / 2), y = Math.max(2, Math.floor((H - h) / 2));
        panel(x, y, w, h, 'TIP');
        lines.forEach((l, i) => text(l, x + 8, y + 18 + i * LH, PAL.w));
        const by = y + h - 19, half = Math.floor((inner - 4) / 2);
        if (button(x + 8, by, half, 13, 'ANOTHER TIP', { def: true })) { tip = nextTip(); sfx('ui'); }
        if (button(x + 12 + half, by, half, 13, 'BACK')) back();
      } else {
        const w = Math.min(308, W - 6), inner = w - 16, h = Math.min(H - 4, 250);
        const x = Math.floor((W - w) / 2), y = Math.max(2, Math.floor((H - h) / 2));
        const pp = pages(inner, Math.floor((h - 18 - 21) / LH));
        if (page < 0) page = Math.max(0, pp.findIndex((p) => p.ids.includes(topic ?? ''))); // (the first page a section is on is the one with its heading)
        page = Math.max(0, Math.min(pp.length - 1, page));
        const p = pp[page];
        game.dbg.help = { page, n: pp.length, ids: p.ids };
        panel(x, y, w, h, 'HELP');
        p.rows.forEach((r, i) => {
          if (r.key) text(r.key, x + 8, y + 18 + i * LH, PAL.y);
          text(r.s, x + 8 + r.x, y + 18 + i * LH, r.c);
        });
        const by = y + h - 17, bw = Math.floor((inner - 8 - 36) / 3);
        if (button(x + 8, by, bw, 13, '< PREV', { off: page <= 0 })) { page--; sfx('ui'); }
        text(`${page + 1}/${pp.length}`, x + 8 + bw + 20, by + 3, PAL.s, 1);
        if (button(x + 8 + bw + 40, by, bw, 13, 'NEXT >', { off: page >= pp.length - 1, def: true })) { page++; sfx('ui'); }
        if (button(x + w - 8 - bw, by, bw, 13, 'CLOSE')) back();
      }
    },
  };
  return self;
}

/** The small pause button a playing screen puts in its HUD (touch screens have no ESC key). */
export function pauseButton(x: number, y: number) {
  const hit = button(x, y, 11, 10, '');
  rect(x + 3, y + 3, 2, 4, PAL.w); rect(x + 6, y + 3, 2, 4, PAL.w);
  if (hit) { sfx('ui'); push(pauseMode()); }
}
