import { useEffect, useMemo, useState } from "react";
import {
  type Broadcast, GENRE_LABEL, KIND_LABEL, KIND_COLOR, KIND_BORDER, slotLabel, shortTitle, useAutoMore,
} from "../lib/broadcast";
import { useDisplay, useTimes, TimeInfo } from "../lib/display";

const WD = ["日", "月", "火", "水", "木", "金", "土"];
const PROGRAMS = ["モーニング", "サンシャイン", "コーヒータイム", "アフタヌーン", "イブニング", "ムーン"];
const PAGE = 60;

function dateLabel(d: string) {
  const t = new Date(d + "T00:00:00");
  return `${d.replace(/-/g, "/")}（${WD[t.getDay()]}）`;
}

function Bar({ rows }: { rows: { name: string; count: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="flex flex-col gap-1.5">
      {rows.map((r) => (
        <div key={r.name} className="flex items-center gap-2 text-sm">
          <span className="w-28 shrink-0 truncate text-neutral-600 dark:text-neutral-300">{r.name}</span>
          <span className="h-2 rounded bg-sky-500/70" style={{ width: `${(r.count / max) * 100}%`, minWidth: 4 }} />
          <span className="text-xs text-neutral-400">{r.count}</span>
        </div>
      ))}
    </div>
  );
}

// GitHub の草のような年間カレンダー。1マス=1日、色の濃さ=その日の担当放送数。
// SVG 1枚（約370マス）なので軽い。年はボタンで切り替え、既定は最新の年。
function YearCalendar({ items }: { items: Broadcast[] }) {
  const byDay = useMemo(() => {
    const m = new Map<string, Broadcast[]>();
    for (const b of items) m.set(b.date, [...(m.get(b.date) || []), b]);
    return m;
  }, [items]);
  const years = useMemo(() => [...new Set(items.map((b) => b.date.slice(0, 4)))].sort(), [items]);
  const [year, setYear] = useState(() => years.at(-1) || "");
  useEffect(() => { if (!years.includes(year)) setYear(years.at(-1) || ""); }, [years, year]);
  if (!year) return null;

  const C = 11, G = 2, TOP = 14, LEFT = 18;         // マスの大きさ・間隔・月ラベル/曜日ラベルの余白
  const start = new Date(`${year}-01-01T00:00:00`);
  const offset = start.getDay();                    // 1/1 の曜日ぶん1列目を下げる
  const cells: { d: string; col: number; row: number; n: number; titles: string }[] = [];
  const months: { col: number; label: string }[] = [];
  let total = 0, activeDays = 0;
  for (let t = new Date(start); t.getFullYear() === +year; t.setDate(t.getDate() + 1)) {
    const d = `${year}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
    const idx = offset + Math.round((+t - +start) / 86400000);
    const col = Math.floor(idx / 7), row = idx % 7;
    if (t.getDate() === 1) months.push({ col, label: `${t.getMonth() + 1}月` });
    const list = byDay.get(d) || [];
    total += list.length; if (list.length) activeDays++;
    cells.push({ d, col, row, n: list.length, titles: list.map((b) => slotLabel(b)).join("・") });
  }
  const cols = Math.max(...cells.map((c) => c.col)) + 1;
  const fill = (n: number) =>
    n === 0 ? "fill-neutral-200 dark:fill-neutral-800"
    : n === 1 ? "fill-sky-300 dark:fill-sky-800"
    : n === 2 ? "fill-sky-500 dark:fill-sky-600"
    : "fill-sky-700 dark:fill-sky-400";

  return (
    <section className="mb-6 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-medium">
          出演カレンダー <span className="ml-1 text-xs font-normal text-neutral-400">{year}年 {activeDays}日・{total}放送</span>
        </h2>
        <div className="flex flex-wrap gap-1">
          {years.map((y) => (
            <button key={y} onClick={() => setYear(y)} aria-pressed={y === year}
              className={`rounded-md border px-2 py-0.5 text-xs ${y === year
                ? "border-neutral-400 bg-neutral-900 text-white dark:bg-white dark:text-neutral-900"
                : "border-neutral-200 text-neutral-600 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"}`}>{y}</button>
          ))}
        </div>
      </div>
      <div className="overflow-x-auto">
        <svg width={LEFT + cols * (C + G)} height={TOP + 7 * (C + G)} role="img" aria-label={`${year}年の出演カレンダー`}>
          {months.map((m) => (
            <text key={m.label} x={LEFT + m.col * (C + G)} y={10} className="fill-neutral-400 text-[9px]">{m.label}</text>
          ))}
          {["日", "月", "火", "水", "木", "金", "土"].map((w, i) => i % 2 === 1 && (
            <text key={w} x={0} y={TOP + i * (C + G) + 9} className="fill-neutral-400 text-[9px]">{w}</text>
          ))}
          {cells.map((c) => (
            <rect key={c.d} x={LEFT + c.col * (C + G)} y={TOP + c.row * (C + G)} width={C} height={C} rx={2} className={fill(c.n)}>
              <title>{`${c.d}  ${c.n ? `${c.n}放送（${c.titles}）` : "担当なし"}`}</title>
            </rect>
          ))}
        </svg>
      </div>
      <div className="mt-2 flex items-center justify-end gap-1 text-[10px] text-neutral-400">
        少 {[0, 1, 2, 3].map((n) => (
          <svg key={n} width={C} height={C}><rect width={C} height={C} rx={2} className={fill(n)} /></svg>
        ))} 多
      </div>
    </section>
  );
}

// このキャスターが出ているキャスターカレンダー（キャスカレ）関連動画。calendar.json から抽出。
function CalendarVideos({ name }: { name: string }) {
  const base = import.meta.env.BASE_URL;
  const [list, setList] = useState<{ id: string; title: string; date: string; ed: string }[]>([]);
  useEffect(() => {
    fetch(`${base}wn-yt/calendar.json`).then((r) => r.json())
      .then((d) => setList(d.items.filter((it: { casters?: string[] }) => it.casters?.includes(name))))
      .catch(() => {});
  }, [base, name]);
  if (!list.length) return null;
  return (
    <section className="mb-6 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 className="text-base font-medium">キャスターカレンダー関連 <span className="ml-1 text-xs font-normal text-neutral-400">{list.length}本</span></h2>
        <a href={`${base}calendar?ed=all&caster=${encodeURIComponent(name)}`} className="text-xs text-sky-700 hover:underline dark:text-sky-400">一覧で見る →</a>
      </div>
      <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-1">
        {list.map((it) => (
          <a key={it.id} href={`https://www.youtube.com/watch?v=${it.id}`} target="_blank" rel="noreferrer" className="w-44 shrink-0">
            <img loading="lazy" src={`https://i.ytimg.com/vi/${it.id}/mqdefault.jpg`} alt="" className="aspect-video w-full rounded-lg object-cover" />
            <p className="mt-1 line-clamp-2 text-xs">{it.title}</p>
            <p className="text-[11px] text-neutral-400">{it.ed}年版 · {it.date.replace(/-/g, "/")}</p>
          </a>
        ))}
      </div>
    </section>
  );
}

// タイトルにこのキャスターの名前が入っている公式YouTubeショート（build-yt の caster-shorts/）。
const SHORT_PAGE = 12;
type ShortRow = [string, string, string, number, number];   // [id, title, date, sec, 人数]
function CasterShorts({ all, copyLink, copiedId }: {
  all: ShortRow[]; copyLink: (e: React.MouseEvent, url: string, id: string) => void; copiedId: string | null;
}) {
  const [limit, setLimit] = useState(SHORT_PAGE);
  const [who, setWho] = useState("all");   // all=すべて / solo=単独 / multi=複数人
  const solo = all.filter((x) => (x[4] ?? 1) === 1).length;
  const list = who === "all" ? all : all.filter((x) => (who === "solo") === ((x[4] ?? 1) === 1));
  if (!all.length) return <p className="text-sm text-neutral-400">タイトルに名前が入ったショートはありません。</p>;
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-neutral-500">{list.length}本（タイトルに名前があるもの）</p>
        <select value={who} onChange={(e) => { setWho(e.target.value); setLimit(SHORT_PAGE); }} aria-label="出演人数で絞り込み"
          className="h-9 rounded-lg border border-neutral-200 bg-transparent px-2 text-sm text-neutral-900 outline-none dark:border-neutral-700 dark:text-neutral-100">
          <option value="all">すべて（{all.length}）</option>
          <option value="solo">単独（{solo}）</option>
          <option value="multi">複数人（{all.length - solo}）</option>
        </select>
      </div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        {list.slice(0, limit).map(([id, title, date]) => {
          const url = `https://www.youtube.com/shorts/${id}`;
          return (
          <a key={id} href={url} target="_blank" rel="noreferrer" title={title}>
            <div className="relative">
              <img loading="lazy" src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt=""
                className="aspect-[9/16] w-full rounded-lg bg-neutral-100 object-cover dark:bg-neutral-800" />
              <button type="button" onClick={(e) => copyLink(e, url, id)} title="リンクをコピー"
                className="absolute right-1 top-1 rounded-md bg-black/65 px-1.5 py-0.5 text-[10px] text-white transition-colors hover:bg-black/80">
                {copiedId === id ? "コピー済み" : "🔗 コピー"}
              </button>
            </div>
            <p className="mt-1 line-clamp-2 text-[11px] leading-snug">{title}</p>
            <p className="text-[10px] text-neutral-400">{date.replace(/-/g, "/")}</p>
          </a>
          );
        })}
      </div>
      {limit < list.length && (
        <div className="mt-3 text-center">
          <button onClick={() => setLimit((l) => l + SHORT_PAGE * 2)}
            className="rounded-lg border border-neutral-300 px-4 py-1.5 text-sm hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800">
            もっと見る（残り {list.length - limit} 本）
          </button>
        </div>
      )}
    </section>
  );
}

type Profile = {
  code?: string; name?: string; kana?: string; photo?: string;
  birthday?: string; blood?: string; birthplace?: string; hobby?: string;
  url?: string; sns?: { x?: string; instagram?: string; tiktok?: string; youtube?: string };
};

const SNS_META: Record<string, { label: string; cls: string }> = {
  x: { label: "X", cls: "bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900" },
  instagram: { label: "Instagram", cls: "bg-pink-100 text-pink-800 dark:bg-pink-950 dark:text-pink-300" },
  tiktok: { label: "TikTok", cls: "bg-neutral-200 text-neutral-800 dark:bg-neutral-700 dark:text-neutral-100" },
  youtube: { label: "YouTube", cls: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300" },
};

function age(birthday?: string) {
  if (!birthday) return "";
  const b = new Date(birthday.replace(/\//g, "-"));
  if (isNaN(+b)) return "";
  const now = new Date();
  let a = now.getFullYear() - b.getFullYear();
  if (now.getMonth() < b.getMonth() || (now.getMonth() === b.getMonth() && now.getDate() < b.getDate())) a--;
  return `${a}歳`;
}

export default function CasterDetail({ name, profile = {} }: { name: string; profile?: Profile }) {
  const [all, setAll] = useState<Broadcast[]>([]);
  const [loading, setLoading] = useState(true);
  const [limit, setLimit] = useState(PAGE);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [display] = useDisplay();
  const times = useTimes(import.meta.env.BASE_URL, display.pub || display.live || display.dur);
  const [shorts, setShorts] = useState<ShortRow[]>([]);
  // 「担当した放送」「ショート動画」の切替。#shorts で開く・切り替えると URL も変わる（共有・戻る対応）
  const [tab, setTab] = useState<"broadcasts" | "shorts">("broadcasts");
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}wn-yt/caster-shorts/${encodeURIComponent(name.replace(/\s/g, ""))}.json`)
      .then((r) => (r.ok ? r.json() : [])).then(setShorts).catch(() => {});
    const sync = () => {
      const t = window.location.hash === "#shorts" ? "shorts" : "broadcasts";
      setTab(t);
      if (window.location.hash) document.getElementById("tabs")?.scrollIntoView({ block: "start" });
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [name]);
  const pickTab = (t: "broadcasts" | "shorts") => {
    window.history.replaceState(null, "", t === "shorts" ? "#shorts" : window.location.pathname + window.location.search);
    setTab(t);
  };

  const markCopied = (id: string) => {
    setCopiedId(id);
    setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1500);
  };

  const copyLink = (e: React.MouseEvent, url: string, id: string) => {
    e.preventDefault();
    e.stopPropagation();
    navigator.clipboard.writeText(url).then(
      () => markCopied(id),
      () => {
        // Clipboard API が使えない環境向けのフォールバック（古いブラウザ・権限制限時）。
        const ta = document.createElement("textarea");
        ta.value = url;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        try {
          document.execCommand("copy");
          markCopied(id);
        } catch {
          // それでも失敗したら諦める（クリック自体は無害なので何もしない）。
        }
        document.body.removeChild(ta);
      }
    );
  };

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}broadcasts.json`)
      .then((r) => r.json())
      .then((d: Broadcast[]) => { setAll(d); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  const mine = useMemo(() => all.filter((b) => b.caster === name), [all, name]);

  const stats = useMemo(() => {
    const prog: Record<string, number> = {};
    const fore: Record<string, number> = {};
    for (const b of mine) {
      if (b.program) prog[b.program] = (prog[b.program] || 0) + 1;
      if (b.weather) fore[b.weather] = (fore[b.weather] || 0) + 1;
    }
    const progRows = PROGRAMS.filter((p) => prog[p]).map((p) => ({ name: p, count: prog[p] }));
    const foreRows = Object.entries(fore).sort((a, b) => b[1] - a[1]).slice(0, 8)
      .map(([n, c]) => ({ name: n, count: c }));
    const days = new Set(mine.map((b) => b.date)).size;
    const first = mine.length ? mine[mine.length - 1].date : "";
    const last = mine.length ? mine[0].date : "";
    return { progRows, foreRows, days, first, last };
  }, [mine]);

  const shown = mine.slice(0, limit);
  const hasMore = limit < mine.length;
  const more = () => setLimit((l) => Math.min(l + PAGE, mine.length));
  const sentinel = useAutoMore(more, hasMore && tab === "broadcasts");  // タブを戻したとき監視し直す

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 text-neutral-900 dark:text-neutral-100">
      <nav className="flex items-center gap-1 text-sm text-neutral-500">
        <a href={`${import.meta.env.BASE_URL}caster/`} className="hover:text-sky-700 hover:underline dark:hover:text-sky-400">キャスター一覧</a>
        <span className="text-neutral-300 dark:text-neutral-600">/</span>
        <span className="text-neutral-700 dark:text-neutral-300">{name}</span>
      </nav>

      <header className="mt-3 mb-6 overflow-hidden rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center">
          {profile.photo && (
            <img src={profile.photo} alt={name}
                 className="h-28 w-28 shrink-0 rounded-full border border-neutral-200 object-cover dark:border-neutral-700" />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h1 className="text-2xl font-medium">{name}</h1>
              {profile.kana && <span className="text-sm text-neutral-400">{profile.kana}</span>}
            </div>
            <p className="mt-1 text-sm text-neutral-500">
              {loading ? "読み込み中…" : `担当 ${mine.length.toLocaleString()} 放送 ・ ${stats.first?.slice(0, 4)}〜${stats.last?.slice(0, 4)}年`}
            </p>

            {(profile.birthday || profile.birthplace || profile.blood || profile.hobby) && (
              <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
                {profile.birthday && (
                  <div><dt className="inline text-neutral-400">生年月日 </dt>
                    <dd className="inline">{profile.birthday}{age(profile.birthday) && <span className="text-neutral-400">（{age(profile.birthday)}）</span>}</dd></div>
                )}
                {profile.birthplace && <div><dt className="inline text-neutral-400">出身 </dt><dd className="inline">{profile.birthplace}</dd></div>}
                {profile.blood && <div><dt className="inline text-neutral-400">血液型 </dt><dd className="inline">{profile.blood}</dd></div>}
                {profile.hobby && <div className="w-full"><dt className="inline text-neutral-400">趣味・特技 </dt><dd className="inline">{profile.hobby}</dd></div>}
              </dl>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {profile.sns && Object.entries(profile.sns).map(([k, url]) => url && SNS_META[k] && (
                <a key={k} href={url} target="_blank" rel="noreferrer"
                   className={`rounded-lg px-3 py-1 text-xs font-medium ${SNS_META[k].cls}`}>{SNS_META[k].label}</a>
              ))}
              {profile.url && (
                <a href={profile.url} target="_blank" rel="noreferrer"
                   className="rounded-lg border border-neutral-200 px-3 py-1 text-xs text-neutral-500 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800">公式プロフィール</a>
              )}
              <a href="#shorts" onClick={(e) => { e.preventDefault(); pickTab("shorts"); document.getElementById("tabs")?.scrollIntoView({ block: "start" }); }}
                 className="rounded-lg border border-pink-200 px-3 py-1 text-xs text-pink-700 hover:bg-pink-50 dark:border-pink-900 dark:text-pink-300 dark:hover:bg-pink-950">ショート動画 ↓</a>
            </div>
          </div>
        </div>
      </header>

      {!loading && mine.length > 0 && (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: "担当放送", value: mine.length.toLocaleString() },
              { label: "担当日数", value: stats.days.toLocaleString() },
              { label: "最初の担当", value: stats.first || "—" },
              { label: "最新の担当", value: stats.last || "—" },
            ].map((s) => (
              <div key={s.label} className="rounded-lg bg-neutral-100 px-4 py-3 dark:bg-neutral-800/60">
                <div className="text-xs text-neutral-500">{s.label}</div>
                <div className="text-lg font-medium">{s.value}</div>
              </div>
            ))}
          </div>

          <div className="mb-6 grid grid-cols-1 gap-6 sm:grid-cols-2">
            <section className="rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
              <h2 className="mb-3 text-base font-medium">番組別</h2>
              <Bar rows={stats.progRows} />
            </section>
            <section className="rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
              <h2 className="mb-3 text-base font-medium">共演した予報士</h2>
              {stats.foreRows.length ? <Bar rows={stats.foreRows} /> : <p className="text-sm text-neutral-400">記録なし</p>}
            </section>
          </div>

          <YearCalendar items={mine} />
          <CalendarVideos name={name} />

          <div id="tabs" role="tablist" className="mb-4 flex scroll-mt-20 flex-wrap gap-2">
            {([["broadcasts", "担当した放送", mine.length], ["shorts", "ショート動画", shorts.length]] as const).map(([k, label, n]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => pickTab(k)}
                className={`rounded-lg border px-3 py-1.5 text-sm ${tab === k
                  ? "border-neutral-400 bg-neutral-900 text-white dark:bg-white dark:text-neutral-900"
                  : "border-neutral-200 text-neutral-600 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"}`}>
                {label}<span className="ml-1 text-xs opacity-60">{n.toLocaleString()}</span>
              </button>
            ))}
          </div>

          {tab === "shorts" && <CasterShorts all={shorts} copyLink={copyLink} copiedId={copiedId} />}
          {tab === "broadcasts" && (<>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((b) => {
              const short = shortTitle(b.title);
              const id = b.video + b.date + b.slot;
              const url = `https://www.youtube.com/watch?v=${b.video}`;
              return (
                <a key={id}
                   href={url}
                   target="_blank" rel="noreferrer"
                   className={`overflow-hidden rounded-xl border bg-white hover:border-neutral-400 dark:bg-neutral-900 dark:hover:border-neutral-600 ${KIND_BORDER[b.kind] ?? "border-neutral-200 dark:border-neutral-800"}`}>
                  <div className="relative aspect-video bg-neutral-100 dark:bg-neutral-800">
                    <img loading="lazy" src={`https://i.ytimg.com/vi/${b.video}/mqdefault.jpg`} alt="" className="h-full w-full object-cover" />
                    <span className="absolute left-2 top-2 rounded-md bg-black/65 px-2 py-0.5 text-xs text-white">{slotLabel(b)}</span>
                    <button
                      type="button"
                      onClick={(e) => copyLink(e, url, id)}
                      title="リンクをコピー"
                      className="absolute right-2 top-2 rounded-md bg-black/65 px-2 py-0.5 text-xs text-white transition-colors hover:bg-black/80"
                    >
                      {copiedId === id ? "コピー済み" : "🔗 コピー"}
                    </button>
                  </div>
                  <div className="flex flex-col gap-1.5 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-neutral-500">{dateLabel(b.date)}</span>
                      <span className={`rounded-md px-2 py-0.5 text-xs ${KIND_COLOR[b.kind] ?? KIND_COLOR.live}`}>
                        {(b.kind === "special" && b.genre && GENRE_LABEL[b.genre]) || KIND_LABEL[b.kind] || "LIVE"}
                      </span>
                    </div>
                    {short && <p title={b.title} className="line-clamp-2 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">{short}</p>}
                    <TimeInfo id={b.video} d={display} times={times} />
                  </div>
                </a>
              );
            })}
          </div>

          {hasMore && (
            <div ref={sentinel} className="mt-6 text-center">
              <button onClick={more}
                className="rounded-lg border border-neutral-300 px-5 py-2 text-sm hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800">
                もっと見る（残り {(mine.length - limit).toLocaleString()} 件）
              </button>
            </div>
          )}
          </>)}
        </>
      )}
    </div>
  );
}
