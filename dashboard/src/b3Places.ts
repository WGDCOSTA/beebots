// Where the exchanges are, and what the map and its clocks need to know of the time and of the sun.

export interface Place {
  id: string;
  name: string;
  tz: string;
  lat: number;
  lon: number;
  /** The ids of its indexes. */
  markets: string[];
}
type Row = [id: string, name: string, tz: string, lat: number, lon: number, markets: string];
const rows: Row[] = [
  ["mexico", "Cidade do México", "America/Mexico_City", 19.4, -99.1, "ipc"],
  ["toronto", "Toronto", "America/Toronto", 43.7, -79.4, "tsx"],
  ["novayork", "Nova York", "America/New_York", 40.7, -74, "sp500 nasdaq dow russell"],
  ["saopaulo", "São Paulo", "America/Sao_Paulo", -23.5, -46.6, "ibovespa"],
  ["lisboa", "Lisboa", "Europe/Lisbon", 38.7, -9.1, "psi"],
  ["dublin", "Dublin", "Europe/Dublin", 53.3, -6.3, "iseq"],
  ["madri", "Madri", "Europe/Madrid", 40.4, -3.7, "ibex"],
  ["londres", "Londres", "Europe/London", 51.5, -0.1, "ftse"],
  ["paris", "Paris", "Europe/Paris", 48.9, 2.4, "cac"],
  ["bruxelas", "Bruxelas", "Europe/Brussels", 50.8, 4.4, "bel20"],
  ["amsterda", "Amsterdã", "Europe/Amsterdam", 52.4, 4.9, "aex"],
  ["zurique", "Zurique", "Europe/Zurich", 47.4, 8.5, "smi"],
  ["frankfurt", "Frankfurt", "Europe/Berlin", 50.1, 8.7, "dax stoxx50"],
  ["milao", "Milão", "Europe/Rome", 45.5, 9.2, "mib"],
  ["oslo", "Oslo", "Europe/Oslo", 59.9, 10.8, "obx"],
  ["copenhague", "Copenhague", "Europe/Copenhagen", 55.7, 12.6, "omxc25"],
  ["viena", "Viena", "Europe/Vienna", 48.2, 16.4, "atx"],
  ["estocolmo", "Estocolmo", "Europe/Stockholm", 59.3, 18.1, "omxs30"],
  ["varsovia", "Varsóvia", "Europe/Warsaw", 52.2, 21, "wig20"],
  ["atenas", "Atenas", "Europe/Athens", 38, 23.7, "atenas"],
  ["helsinque", "Helsinque", "Europe/Helsinki", 60.2, 24.9, "omxh25"],
  ["joanesburgo", "Joanesburgo", "Africa/Johannesburg", -26.2, 28, "jse"],
  ["istambul", "Istambul", "Europe/Istanbul", 41, 29, "bist"],
  ["cairo", "Cairo", "Africa/Cairo", 30, 31.2, "egx30"],
  ["telaviv", "Tel Aviv", "Asia/Jerusalem", 32.1, 34.8, "ta35"],
  ["riade", "Riade", "Asia/Riyadh", 24.7, 46.7, "tasi"],
  ["mumbai", "Mumbai", "Asia/Kolkata", 19.1, 72.9, "nifty sensex"],
  ["bangcoc", "Bangcoc", "Asia/Bangkok", 13.8, 100.5, "set"],
  ["kualalumpur", "Kuala Lumpur", "Asia/Kuala_Lumpur", 3.1, 101.7, "klci"],
  ["singapura", "Singapura", "Asia/Singapore", 1.4, 103.8, "sti"],
  ["hochiminh", "Ho Chi Minh", "Asia/Bangkok", 10.8, 106.7, "vnindex"],
  ["jacarta", "Jacarta", "Asia/Jakarta", -6.2, 106.8, "jci"],
  ["shenzhen", "Shenzhen", "Asia/Shanghai", 22.6, 114.1, "shenzhen"],
  ["hongkong", "Hong Kong", "Asia/Hong_Kong", 22.3, 114.2, "hangseng"],
  ["manila", "Manila", "Asia/Manila", 14.6, 121, "psei"],
  ["xangai", "Xangai", "Asia/Shanghai", 31.2, 121.5, "xangai"],
  ["taipe", "Taipé", "Asia/Taipei", 25, 121.6, "taiex"],
  ["seul", "Seul", "Asia/Seoul", 37.6, 127, "kospi"],
  ["toquio", "Tóquio", "Asia/Tokyo", 35.7, 139.7, "nikkei"],
  ["sydney", "Sydney", "Australia/Sydney", -33.9, 151.2, "asx"],
  ["auckland", "Auckland", "Pacific/Auckland", -36.8, 174.8, "nzx"],
];
/** From west to east. */
export const PLACES: readonly Place[] = rows.map(([id, name, tz, lat, lon, markets]) => ({ id, name, tz, lat, lon, markets: markets.split(" ") }));
/** The ones with a name on the map, and with a clock before asking for the others. */
export const FEATURED = ["saopaulo", "novayork", "londres", "frankfurt", "joanesburgo", "riade", "mumbai", "singapura", "hongkong", "xangai", "toquio", "sydney"];

// ---- The map: one unit a degree, from 180° W and 80° N to 56° S

export const [WIDE, TALL, TOP] = [360, 136, 80];
export const xOf = (lon: number) => lon + 180;
export const yOf = (lat: number) => TOP - lat;

const RAD = Math.PI / 180;
const DAY = 86_400_000;
/** The point of the Earth with the sun overhead, right to about a quarter of a degree. */
function sunAt(ts: number): { lat: number; lon: number } {
  const days = ts / DAY - 10957.5; // since noon of 2000-01-01
  const g = (357.529 + 0.98560028 * days) * RAD;
  const q = 280.459 + 0.98564736 * days;
  const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = 23.439 * RAD;
  const ascension = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) / RAD;
  const lon = ascension - (280.46062 + 360.98564737 * days);
  return { lat: Math.asin(Math.sin(e) * Math.sin(l)) / RAD, lon: ((((lon + 180) % 360) + 360) % 360) - 180 };
}
export function nightOf(ts: number, lon: number, lat: number): boolean {
  const s = sunAt(ts);
  return Math.sin(lat * RAD) * Math.sin(s.lat * RAD) + Math.cos(lat * RAD) * Math.cos(s.lat * RAD) * Math.cos((lon - s.lon) * RAD) < 0;
}
/** The dark side: from the pole that the sun does not reach to where it is setting or rising. */
export function nightPath(ts: number): string {
  const s = sunAt(ts);
  // At the equinox the edge goes through both poles, and the formula divides by zero.
  const tilt = Math.tan((Math.abs(s.lat) < 0.01 ? (s.lat < 0 ? -0.01 : 0.01) : s.lat) * RAD);
  const pole = s.lat < 0 ? 0 : TALL;
  let edge = "";
  for (let x = 0; x <= WIDE; x += 3) {
    const lat = Math.atan(-Math.cos((x - 180 - s.lon) * RAD) / tilt) / RAD;
    edge += `L${x} ${Math.min(TALL, Math.max(0, yOf(lat))).toFixed(1)}`;
  }
  return `M0 ${pole}${edge}L${WIDE} ${pole}z`;
}

// ---- The clocks

const two = (n: number) => String(n).padStart(2, "0");
/** "2 d 03:04:05" */
export function leftOf(until: number, now: number): string {
  const s = Math.max(0, Math.ceil((until - now) / 1000));
  const days = Math.floor(s / 86_400);
  return `${days ? `${days} d ` : ""}${two(Math.floor(s / 3600) % 24)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}

const formats = new Map<string, Intl.DateTimeFormat>();
/** The time in a city, and how far each hand has turned since midnight: counted in turns, so that no hand goes back. */
export function turnOf(ts: number, tz: string): { text: string; hour: number; minute: number; second: number } {
  let f = formats.get(tz);
  if (!f) formats.set(tz, (f = new Intl.DateTimeFormat("pt-BR", { timeZone: tz, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })));
  const [h, m, s] = f.format(ts).split(":").map(Number) as [number, number, number];
  const all = h * 3600 + m * 60 + s;
  return { text: `${two(h)}:${two(m)}`, hour: all / 120, minute: all / 10, second: all * 6 };
}
