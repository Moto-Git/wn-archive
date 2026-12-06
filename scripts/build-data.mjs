// wn-broadcasts.csv → src/data/broadcasts.json（+ 集計）に変換するビルドスクリプト。
// 使い方: node scripts/build-data.mjs [CSVパス]
//   省略時は WN_CSV 環境変数 → ClaudeOps の既定パスの順で探す。
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dir = dirname(fileURLToPath(import.meta.url));
const CSV =
  process.argv[2] ||
  process.env.WN_CSV ||
  "/Users/unknown1/ClaudeOps/roles/publisher/output/watch-digest/wn-broadcasts.csv";

// CSVが無い環境（CIなど）ではコミット済みの生成データをそのまま使う。
if (!existsSync(CSV)) {
  console.log(`! CSVが見つかりません (${CSV})。コミット済みデータを使用します。`);
  process.exit(0);
}

// 最小CSVパーサ（カンマ区切り・ダブルクオート対応）
function parseCsv(text) {
  const rows = [];
  let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (c !== "\r") field += c;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows;
}

// WN_FULL=1 のときだけ minorin 由来のキャスター対応を含む「フル版」を別ファイルに出す（ローカル専用）。
// 既定（公開ビルド）は一次情報源のみ: 動画タイトル(YouTube)＋公式取得(timetable.json)由来のキャスターだけ。
const FULL = process.env.WN_FULL === "1";

// ウェザーニュースの公式キャスター（公開情報）。動画タイトルからの抽出に使う。
const CASTERS = ["駒木 結衣", "戸北 美月", "小林 李衣奈", "小川 千奈", "魚住 茉由", "山岸 愛梨",
  "青原 桃香", "大島 璃音", "岡本 結子 リサ", "松雪 彩花", "高山 奈々", "江川 清音", "川畑 玲",
  "檜山 沙耶", "白井 ゆかり", "松本 真央", "内田 侑希", "田辺 真南葉", "福吉 貴文",
  "角田 奈緒子", "武藤 彩芽", "眞家 泉"];
const CASTER_NS = CASTERS.map((n) => [n.replace(/\s/g, ""), n]).sort((a, b) => b[0].length - a[0].length);

// タイトル(YouTube)に含まれる公式キャスター名を抽出（一次情報源）。無ければ空。
function casterFromTitle(title) {
  const t = (title || "").replace(/\s/g, "");
  for (const [ns, name] of CASTER_NS) if (t.includes(ns)) return name;
  return "";
}

const raw = readFileSync(CSV, "utf8");
const [header, ...lines] = parseCsv(raw);
const idx = Object.fromEntries(header.map((h, i) => [h, i]));
let broadcasts = lines
  .filter((r) => r[idx.video_id])
  .map((r) => {
    const source = r[idx.source];
    const rawCaster = r[idx.caster];
    // 公開: タイトル抽出 → 公式取得(official)のみ採用。minorin由来は出さない。
    const pubCaster = casterFromTitle(r[idx.title]) || (source === "official" ? rawCaster : "");
    const pubWeather = source === "official" ? r[idx.weather_caster] : "";
    return {
      date: r[idx.date],
      slot: r[idx.slot],
      program: r[idx.program],
      caster: FULL ? rawCaster : pubCaster,
      weather: FULL ? r[idx.weather_caster] : pubWeather,
      kind: r[idx.kind] || "live",
      video: r[idx.video_id],
      title: r[idx.title],
      _source: source, // 重複排除用（出力前に削除）
    };
  });

// 同じ放送（日付・枠・動画）が複数行あれば1行にする。CSV は取込元が2系統（クラウド/Mac）あり、
// git の行単位統合で取得時刻だけ違う同じ行が2つ残ったことがある（2026-10-14 二重表示）。
// 取込側は放送単位のマージドライバで対策済みだが、ここでも必ず1行にしてから出す。
{
  const seen = new Set();
  broadcasts = broadcasts.filter((b) => {
    const k = `${b.date}|${b.slot}|${b.video}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// 防御的重複排除: 深夜まで続く配信をライブ取得(official)が「（深夜）」枠として再記録すると
// 同じ動画がアーカイブに二重表示される。取得側(watch-digest)でもガード済みだが、CSV に
// 混入しても配信されないようここでも除外する（2026-07-06 重複表示バグの対策）。
// ※minorin の同一動画・複数番組行（2022年頃の長時間配信は &t= 違いで正当）は残す。
{
  const confirmed = new Set(
    broadcasts.filter((b) => b._source !== "official").map((b) => b.video));
  const seenOfficial = new Set();
  broadcasts = broadcasts.filter((b) => {
    // 深夜の無人配信（番組名「（深夜）」でキャスター不在）は表示しない。24時間ループ映像を
    // 日跨ぎで毎日拾った中身のない「—」カードで、アーカイブ本来の目的(キャスター出演記録)に不要。
    if (b.program === "（深夜）" && !b.caster) return false;
    if (b._source !== "official") return true;
    if (confirmed.has(b.video)) return false;    // 確定ソースがある動画のofficial行は暫定＝除外
    if (seenOfficial.has(b.video)) return false; // official同士は最初(=早い枠)の1行のみ
    seenOfficial.add(b.video);
    return true;
  });
  for (const b of broadcasts) delete b._source;
}

// specials.json（天体ライブ / 花火中継 / コラボ）をマージ
const specialsPath = resolve(__dir, "../src/data/specials.json");
if (existsSync(specialsPath)) {
  const specials = JSON.parse(readFileSync(specialsPath, "utf8"));
  const existingIds = new Set(broadcasts.map((b) => b.video));
  for (const s of specials) {
    if (existingIds.has(s.video)) {
      // CSV済みの動画は重複除外。ただし種別(コラボ/天体/花火)は手でキュレーションした specials を優先する
      // （minorin の特番セルを拾うようになり、コラボ動画が special として先に入るため・2026-09-14）
      // 公開版では非公開(minorin由来)specialsの種別は反映しない。
      if (s.source === "official") for (const b of broadcasts) if (b.video === s.video) b.kind = s.kind;
      continue;
    }
    if (!FULL && s.source !== "official") continue; // 公開はofficial(天体/花火)のみ
    broadcasts.push({
      date: s.date,
      slot: s.slot || "",
      program: s.program,
      caster: casterFromTitle(s.title),
      weather: "",
      kind: s.kind,
      video: s.video,
      title: s.title,
    });
  }
}

// 特別番組（kind=special）を中身で分類する（2026-12-06）。664件が「特別番組」1つにまとまり探しにくかった。
// 上から順に最初に当たったものを採る。どれにも当たらなければ other。表示名は BroadcastArchive の GENRE_LABEL。
const GENRES = [
  ["quake",   "地震解説",       /週[刊間]\s*地震|地震解説|【地震】|南海トラフ|震度[0-9０-９]|地震発生|津波|能登半島地震|群発地震|活断層/],
  ["climate", "気候変動",       /気候変動|100年天気予報/],
  ["sky",     "空・宇宙",       /流星群|日食|月食|満月|スーパームーン|ロケット|打上げ|打ち上げ|彗星|オーロラ|星空|天体|皆既|名月|ISS|宇宙/],
  ["oneesan", "お天気お姉さん", /お天気お姉さん/],
  ["season",  "季節・行事",     /桜|花見|紅葉|クリスマス|イルミネーション|ハロウィン|旧正月|新年|正月|大晦日|年越し|総まとめ|振り返|避暑|夏休み|GW|ゴールデンウィーク|七夕|バレンタイン|節分|お盆|花火|梅雨|初日の出|防災/],
  ["tieup",   "コラボ・企画",   /コラボ|タイアップ|TORQUE|Ponta|JR東日本|星野リゾート|ドラ割|NEXCO|TVC|トップバリュ|乃木坂|ポケモン|プレゼンツ|×|✕|販売|カレンダー/],
  ["learn",   "天気と暮らし",   /熱中症|快眠|熱帯夜|妖怪|蛍光ランプ|LED|プロ野球|予報士試験|予報士特集|天気予報最前線|アメダス|水害|災害リスク|気象激変|猛暑|ペット|旬の食材|採れたて|ウェザーリポート|イラスト天気予報|天気大予想/],
  ["caster",  "キャスター企画", /キャスター|Vlog|vlog|青空さんぽ|さんぽ|Special|旬食ハンター|ウオズミ|休日|誕生日|卒業|デビュー|晴れのち|実況|ロケ|メイキング|探し|配信|感謝|登録者|運試し|鍋|グランピング|クローバー|バシLiVE|あじさい|100カメ|天気回復|大感謝祭|おせち|タカラダニ|前髪|クロストーク|ゲーム|クイズ/],
  ["disaster","台風・大雨",     /台風|大雨|線状降水帯|特別警報|氾濫|大雪|雪情報|雨情報|暴風|竜巻|噴火|熱帯低気圧|後発地震/],
];
function specialGenre(title = "") {
  for (const [k, , re] of GENRES) if (re.test(title)) return k;
  return "other";
}
for (const b of broadcasts) if (b.kind === "special") b.genre = specialGenre(b.title);

// 実際の開始時刻（分）で並べる。枠の文字列だけだと、同じ20:00枠の2本（中断→21:30再開）の
// 順が定まらず、「特番」が時刻に関係なく日の先頭に来ていた（2026-09-13）。
// タイトルの「21:30〜」は枠の中（枠の時刻〜3時間以内）のときだけ採用する。長時間の通し配信
// （「5:00〜17:00」が複数枠に載る）や前夜1:00〜の動画まで時刻で動かすと、逆に順が崩れるため。
// 23:00枠は翌1:00〜の深夜配信なので日の最後、時刻の分からない特番（週刊地震情報など）は最下段。
function startMin(b) {
  if (b.slot === "23:00") return 25 * 60;
  const tm = (b.title || "").match(/(\d{1,2}):(\d{2})\s*[〜~～]/);
  const t = tm ? +tm[1] * 60 + +tm[2] : null;
  const sm = (b.slot || "").match(/^(\d{2}):(\d{2})$/);
  if (!sm) return t ?? -1;                       // 特番: タイトル時刻があれば使う
  const s = +sm[1] * 60 + +sm[2];
  return t !== null && t >= s && t < s + 180 ? t : s;
}
const cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
broadcasts.sort((a, b) => cmp(b.date, a.date) || startMin(b) - startMin(a) || cmp(b.slot, a.slot) || cmp(a.video, b.video));

// 集計（キャスター出演数・予報士出演数・年一覧）
const casterCount = {};
const foreCount = {};
const years = new Set();
for (const b of broadcasts) {
  if (b.caster) casterCount[b.caster] = (casterCount[b.caster] || 0) + 1;
  if (b.weather) foreCount[b.weather] = (foreCount[b.weather] || 0) + 1;
  years.add(b.date.slice(0, 4));
}
const rank = (obj) =>
  Object.entries(obj)
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({ name, count, slug: name.replace(/\s/g, "") }));
const meta = {
  total: broadcasts.length,
  days: new Set(broadcasts.map((b) => b.date)).size,
  rugby: broadcasts.filter((b) => b.kind === "rugby").length,
  event: broadcasts.filter((b) => b.kind === "event").length,
  hanabi: broadcasts.filter((b) => b.kind === "hanabi").length,
  special: broadcasts.filter((b) => b.kind === "special").length,
  collab: broadcasts.filter((b) => b.kind === "collab").length,
  years: [...years].sort().reverse(),
  casters: rank(casterCount),
  forecasters: rank(foreCount),
  updated: new Date().toISOString().slice(0, 10),
};

// 公開ビルド: broadcasts.json / meta.json（一次情報源のみ・コミット対象）
// フルビルド(WN_FULL=1): broadcasts-full.json / meta-full.json（minorin込み・gitignore・ローカル専用）
const dataOut = resolve(__dir, FULL ? "../public/broadcasts-full.json" : "../public/broadcasts.json");
const metaOut = resolve(__dir, FULL ? "../src/data/meta-full.json" : "../src/data/meta.json");
mkdirSync(dirname(dataOut), { recursive: true });
mkdirSync(dirname(metaOut), { recursive: true });
writeFileSync(dataOut, JSON.stringify(broadcasts));
writeFileSync(metaOut, JSON.stringify(meta));
console.log(`✓ ${FULL ? "[フル/ローカル専用] " : "[公開] "}${broadcasts.length} 件 / ${meta.days} 日 / キャスター${meta.casters.length}名`);
console.log(`  → ${dataOut}`);
console.log(`  → ${metaOut}`);
