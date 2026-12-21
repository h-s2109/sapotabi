// Jリーグ遠征掲示板 公開版MVP フロントエンド（ハッシュルーティングSPA）
// すべてのユーザー入力は esc() でエスケープしてから表示する（XSS対策）
const app = document.getElementById('app');
const CATEGORY_LABELS = { review: '観戦レポート', access: 'アクセス', food: 'スタグル', restaurant: '周辺グルメ', hotel: '宿泊' };

// クラブカラー（色のみ。エンブレム・ロゴは使用しない）: [メイン, サブ]
const CLUB_COLORS = {
  '浦和レッドダイヤモンズ': ['#d7000f', '#1a1a1a'],
  'FC東京': ['#003da5', '#e60012'],
  '横浜F・マリノス': ['#005bac', '#e60012'],
  '鹿島アントラーズ': ['#a50034', '#001e41'],
  '名古屋グランパス': ['#e60012', '#f39800'],
  'アルビレックス新潟': ['#f08300', '#003da5'],
  '清水エスパルス': ['#f08300', '#005bac'],
  'ガンバ大阪': ['#004b8d', '#111111'],
  'セレッソ大阪': ['#e4007f', '#001e41'],
  'ヴィッセル神戸': ['#a50034', '#111111'],
  'サンフレッチェ広島': ['#5b2c83', '#8e6bbf'],
  'ベガルタ仙台': ['#e6b800', '#005bac'],
  '北海道コンサドーレ札幌': ['#d7000f', '#111111'],
  'サガン鳥栖': ['#009fe8', '#e4007f'],
  'AC長野パルセイロ': ['#f08300', '#003da5'],
  'ガイナーレ鳥取': ['#009944', '#005bac'],
  '水戸ホーリーホック': ['#005bac', '#00a0e9'],
  'ジェフユナイテッド市原・千葉': ['#e6b800', '#009944'],
  '柏レイソル': ['#e6b800', '#111111'],
  '東京ヴェルディ': ['#009944', '#006837'],
  'FC町田ゼルビア': ['#004b8d', '#7fb2e5'],
  '川崎フロンターレ': ['#00a0e9', '#111111'],
  '京都サンガF.C.': ['#7b1e7a', '#e4007f'],
  'ファジアーノ岡山': ['#8c1d40', '#f39800'],
  'アビスパ福岡': ['#001e41', '#5b9bd5'],
  'V・ファーレン長崎': ['#003da5', '#f39800'],
};
// クラブ公式サイト（2026-12-17確認）
const CLUB_OFFICIAL_URLS = {
  '浦和レッドダイヤモンズ': 'https://www.urawa-reds.co.jp/',
  'FC東京': 'https://www.fctokyo.co.jp/',
  '横浜F・マリノス': 'https://www.f-marinos.com/',
  '鹿島アントラーズ': 'https://www.antlers.co.jp/',
  '名古屋グランパス': 'https://nagoya-grampus.jp/',
  'アルビレックス新潟': 'https://www.albirex.co.jp/',
  '清水エスパルス': 'https://www.s-pulse.co.jp/',
  'ガンバ大阪': 'https://www.gamba-osaka.net/',
  'セレッソ大阪': 'https://www.cerezo.jp/',
  'ヴィッセル神戸': 'https://www.vissel-kobe.co.jp/',
  'サンフレッチェ広島': 'https://www.sanfrecce.co.jp/',
  'ベガルタ仙台': 'https://www.vegalta.co.jp/',
  '北海道コンサドーレ札幌': 'https://www.consadole-sapporo.jp/',
  'サガン鳥栖': 'https://www.sagan-tosu.net/',
  'AC長野パルセイロ': 'https://parceiro.co.jp/',
  'ガイナーレ鳥取': 'https://www.gainare.co.jp/',
  '水戸ホーリーホック': 'https://www.mito-hollyhock.net/',
  'ジェフユナイテッド市原・千葉': 'https://jefunited.co.jp/',
  '柏レイソル': 'https://www.reysol.co.jp/',
  '東京ヴェルディ': 'https://www.verdy.co.jp/',
  'FC町田ゼルビア': 'https://www.zelvia.co.jp/',
  '川崎フロンターレ': 'https://www.frontale.co.jp/',
  '京都サンガF.C.': 'https://www.sanga-fc.jp/',
  'ファジアーノ岡山': 'https://www.fagiano-okayama.com/',
  'アビスパ福岡': 'https://www.avispa.co.jp/',
  'V・ファーレン長崎': 'https://www.v-varen.com/',
};
const DEFAULT_COLORS = ['#0b3d91', '#0b6e4f'];
function clubColors(club) { return CLUB_COLORS[club] || DEFAULT_COLORS; }
function clubStyle(club) {
  const [c1, c2] = clubColors(club);
  return `--club1:${c1};--club2:${c2}`;
}
function colorDots(club) {
  const [c1, c2] = clubColors(club);
  return `<span class="color-dots" aria-hidden="true"><span style="background:${c1}"></span><span style="background:${c2}"></span></span>`;
}

// 投稿カードの色付け用に stadium_id -> club をキャッシュ
let stadiumClubMap = null;
async function ensureStadiumClubMap() {
  if (stadiumClubMap) return stadiumClubMap;
  try {
    const { stadiums } = await api('/api/stadiums');
    stadiumClubMap = Object.fromEntries(stadiums.map(s => [s.id, s.club]));
  } catch { stadiumClubMap = {}; }
  return stadiumClubMap;
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function stars(r) {
  if (!r) return '';
  const n = Math.round(r);
  return `<span class="stars">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</span>`;
}
// いいねを1人1回にするための訪問者トークン（初回に生成して localStorage に保存）
function visitorToken() {
  try {
    let t = localStorage.getItem('visitor_token');
    if (!t) {
      t = (crypto.randomUUID ? crypto.randomUUID()
        : Array.from(crypto.getRandomValues(new Uint8Array(16)),
            b => b.toString(16).padStart(2, '0')).join(''));
      localStorage.setItem('visitor_token', t);
    }
    return t;
  } catch { return ''; }
}

async function api(path, opts = {}) {
  const headers = { ...(opts.headers || {}), 'x-visitor-token': visitorToken() };
  const res = await fetch(path, { ...opts, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'エラーが発生しました');
  return data;
}

// 投稿者のサポーター所属クラブチップ（例：FC東京サポ）。未選択なら表示しない。
function authorClubChip(p) {
  if (!p.author_club) return '';
  if (p.author_club === 'その他／中立') {
    return '<span class="badge author-badge neutral">その他／中立</span>';
  }
  const dots = CLUB_COLORS[p.author_club] ? colorDots(p.author_club) : '';
  return `<span class="badge author-badge${dots ? '' : ' neutral'}">${dots}${esc(p.author_club)}サポ</span>`;
}

function postCard(p, showStadium, club) {
  const clubName = club || (stadiumClubMap && stadiumClubMap[p.stadium_id]) || '';
  return `<article class="card post-card clickable" style="${clubStyle(clubName)}" data-post-link="${p.id}">
    <div class="badge-row">
      <span class="badge">${esc(CATEGORY_LABELS[p.category] || p.category)}</span>
      ${p.is_sample ? '<span class="badge sample">サンプル投稿</span>' : ''}
      ${showStadium && p.stadium_name ? `<a class="badge stadium-badge" href="#/stadium/${p.stadium_id}">${colorDots(clubName)}${esc(p.stadium_name)}</a>` : ''}
    </div>
    <h3><a class="post-title-link" href="#/posts/${p.id}">${esc(p.title)}</a></h3>
    <div class="meta"><span class="nickname">${esc(p.nickname)}</span> ${authorClubChip(p)}${p.visit_date ? '・' + esc(p.visit_date) + '訪問' : ''} ${stars(p.rating)}</div>
    <p class="post-body">${esc(p.body).replace(/\n/g, '<br>')}</p>
    <div class="post-actions">
      <button data-like="${p.id}" class="${p.liked ? 'liked' : ''}" aria-pressed="${p.liked ? 'true' : 'false'}" title="${p.liked ? 'いいねを取り消す' : 'いいね'}">♥ <span>${p.likes}</span></button>
      <button class="report" data-report="${p.id}">通報</button>
    </div>
  </article>`;
}

// 投稿カード全体を押したら詳細画面へ。カード内のリンク・ボタン
// （スタジアム名、いいね、通報、削除）はそれぞれの動作を優先する。
function bindPostCardLinks(root = app) {
  root.querySelectorAll('[data-post-link]').forEach(card => {
    card.onclick = e => {
      if (e.target.closest('a, button')) return;
      location.hash = '#/posts/' + card.dataset.postLink;
    };
  });
}

function bindPostActions() {
  bindPostCardLinks();
  app.querySelectorAll('[data-like]').forEach(btn => {
    btn.onclick = async () => {
      if (btn.disabled) return;
      btn.disabled = true;
      try {
        const r = await api(`/api/posts/${btn.dataset.like}/like`, { method: 'POST' });
        btn.querySelector('span').textContent = r.likes;
        btn.classList.toggle('liked', !!r.liked);
        btn.setAttribute('aria-pressed', r.liked ? 'true' : 'false');
        btn.title = r.liked ? 'いいねを取り消す' : 'いいね';
      } catch (e) { alert(e.message); }
      btn.disabled = false;
    };
  });
  app.querySelectorAll('[data-report]').forEach(btn => {
    btn.onclick = async () => {
      if (!confirm('この投稿を通報しますか？')) return;
      try {
        await api(`/api/posts/${btn.dataset.report}/report`, { method: 'POST' });
        alert('通報を受け付けました。ありがとうございます。');
      } catch (e) { alert(e.message); }
    };
  });
}

// 投稿一覧の並べ替え（新着順／いいね順）と、投稿者の応援クラブでの絞り込み。
// サポーターは自分と同じクラブのサポーターの声を大事にしたい、という気づきから。
function postControlsHtml(posts) {
  const clubs = [...new Set(posts.map(p => p.author_club).filter(Boolean))];
  let saved = '';
  try { saved = localStorage.getItem('author_club') || ''; } catch {}
  const mine = saved && clubs.includes(saved) ? saved : '';
  return `<div class="post-controls">
    <label>並べ替え
      <select id="post-sort">
        <option value="new">新着順</option>
        <option value="likes">いいね順</option>
      </select>
    </label>
    <label>投稿者の応援クラブ
      <select id="post-club-filter">
        <option value="">すべて</option>
        ${mine ? `<option value="${esc(mine)}">自分のクラブ（${esc(mine)}）</option>` : ''}
        ${clubs.filter(c => c !== mine).map(c => `<option value="${esc(c)}">${esc(c)}サポ</option>`).join('')}
      </select>
    </label>
  </div>
  <div id="post-list"></div>`;
}
function bindPostControls(posts, showStadium, club) {
  const list = document.getElementById('post-list');
  const render = () => {
    const sort = document.getElementById('post-sort').value;
    const filter = document.getElementById('post-club-filter').value;
    let shown = filter ? posts.filter(p => p.author_club === filter) : [...posts];
    if (sort === 'likes') shown.sort((a, b) => (b.likes - a.likes) || (b.id - a.id));
    else shown.sort((a, b) => b.id - a.id);
    list.innerHTML = shown.length
      ? shown.map(p => postCard(p, showStadium, club)).join('')
      : '<p>この条件の投稿はまだありません。</p>';
    bindPostActions();
  };
  document.getElementById('post-sort').onchange = render;
  document.getElementById('post-club-filter').onchange = render;
  render();
}

async function viewHome() {
  app.innerHTML = `
    <section class="hero">
      <div class="hero-stripes" aria-hidden="true"></div>
      <h1>アウェイ遠征の悩みをゼロに。</h1>
      <p>Jリーグサポーターのための、遠征に特化した掲示板です。実際に現地へ行ったサポーターの声を集めています。あなたの遠征の声も、ぜひ書き込んでみてください。</p>
      <div class="hero-actions">
        <a class="hero-btn" href="#/stadiums">スタジアムを探す</a>
        <a class="hero-btn ghost" href="#/teams">チームから探す</a>
        <a class="hero-btn ghost" href="#/post">行った声を投稿する</a>
      </div>
    </section>
    <form class="search-box" id="search-form">
      <input id="search-input" type="search" placeholder="スタジアム名・クラブ名・地域で検索" aria-label="検索">
      <button type="submit">検索</button>
    </form>
    <h2>みんなの声（新着）</h2>
    <div id="feed">読み込み中…</div>`;
  document.getElementById('search-form').onsubmit = e => {
    e.preventDefault();
    location.hash = '#/stadiums?q=' + encodeURIComponent(document.getElementById('search-input').value.trim());
  };
  await ensureStadiumClubMap();
  const { posts } = await api('/api/posts');
  if (!posts.length) {
    document.getElementById('feed').innerHTML = '<p>まだ投稿がありません。最初の声を届けてみませんか？</p>';
    return;
  }
  document.getElementById('feed').innerHTML = postControlsHtml(posts);
  bindPostControls(posts, true);
}

// 都道府県の北→南の順序（JIS都道府県コード順）
const PREFECTURE_ORDER = [
  '北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県',
  '茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県',
  '新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県', '岐阜県',
  '静岡県', '愛知県', '三重県', '滋賀県', '京都府', '大阪府', '兵庫県',
  '奈良県', '和歌山県', '鳥取県', '島根県', '岡山県', '広島県', '山口県',
  '徳島県', '香川県', '愛媛県', '高知県', '福岡県', '佐賀県', '長崎県',
  '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県',
];
function prefectureIndex(p) {
  const i = PREFECTURE_ORDER.indexOf(p);
  return i === -1 ? 99 : i;
}
// 並び順の個別指定（H.S指定 2026-12-17）
// 東京: FC東京→東京ヴェルディ→FC町田ゼルビア / 神奈川: 横浜F・マリノス→川崎フロンターレ
// 九州: V・ファーレン長崎→アビスパ福岡（都道府県順を上書きして長崎を福岡の位置に置く）
const CLUB_SORT_PRIORITY = {
  'FC東京': 0, '東京ヴェルディ': 1, 'FC町田ゼルビア': 2,
  '横浜F・マリノス': 0, '川崎フロンターレ': 1,
  'V・ファーレン長崎': 0, 'アビスパ福岡': 1,
};
function sortPrefectureIndex(s) {
  if (s.club === 'V・ファーレン長崎') return prefectureIndex('福岡県');
  return prefectureIndex(s.prefecture);
}
// 北（北海道）→南（沖縄）の順に並べ替える。同県内は個別指定→クラブ名順。
function sortNorthSouth(list) {
  return [...list].sort((a, b) =>
    sortPrefectureIndex(a) - sortPrefectureIndex(b) ||
    (CLUB_SORT_PRIORITY[a.club] ?? 50) - (CLUB_SORT_PRIORITY[b.club] ?? 50) ||
    String(a.club).localeCompare(String(b.club), 'ja') ||
    String(a.name).localeCompare(String(b.name), 'ja'));
}

// リーグ絞り込みチップ（全て / J1 / J2 / J3）
const LEAGUE_FILTERS = [['all', '全て'], ['J1', 'J1'], ['J2', 'J2'], ['J3', 'J3']];
function leagueFilterChips(active) {
  return `<div class="league-filter" role="group" aria-label="リーグで絞り込む">` +
    LEAGUE_FILTERS.map(([value, label]) =>
      `<button type="button" class="league-chip${value === active ? ' active' : ''}" data-league="${value}" aria-pressed="${value === active ? 'true' : 'false'}">${label}</button>`
    ).join('') + `</div>`;
}
function bindLeagueFilter(onChange) {
  app.querySelectorAll('.league-chip').forEach(chip => {
    chip.onclick = () => {
      app.querySelectorAll('.league-chip').forEach(c => {
        const on = c === chip;
        c.classList.toggle('active', on);
        c.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      onChange(chip.dataset.league);
    };
  });
}

// スタジアム／チームの探し方を切り替えるタブ
function searchTabs(active) {
  return `<nav class="search-tabs" aria-label="探し方">
      <a href="#/stadiums" class="${active === 'stadiums' ? 'active' : ''}" ${active === 'stadiums' ? 'aria-current="page"' : ''}>スタジアムから探す</a>
      <a href="#/teams" class="${active === 'teams' ? 'active' : ''}" ${active === 'teams' ? 'aria-current="page"' : ''}>チームから探す</a>
    </nav>`;
}

async function viewStadiums(params) {
  const q = params.get('q') || '';
  app.innerHTML = `
    <h2>スタジアムを探す</h2>
    ${searchTabs('stadiums')}
    <form class="search-box" id="search-form">
      <input id="search-input" type="search" placeholder="例：味スタ、ヨドコウ、関東" value="${esc(q)}" aria-label="検索">
      <button type="submit">検索</button>
    </form>
    ${leagueFilterChips('all')}
    <div id="list">読み込み中…</div>`;
  document.getElementById('search-form').onsubmit = e => {
    e.preventDefault();
    location.hash = '#/stadiums?q=' + encodeURIComponent(document.getElementById('search-input').value.trim());
  };
  const { stadiums } = await api('/api/stadiums' + (q ? '?q=' + encodeURIComponent(q) : ''));
  const sorted = sortNorthSouth(stadiums);
  const renderList = league => {
    const filtered = league === 'all' ? sorted : sorted.filter(s => s.league === league);
    document.getElementById('list').innerHTML = filtered.length
      ? filtered.map(s => `<article class="card stadium-card" style="${clubStyle(s.club)}">
        <a class="stadium-card-head" href="#/stadium/${s.id}">
          <span class="stadium-card-club">${colorDots(s.club)}${esc(s.club)}<span class="league-tag">${esc(s.league)}</span></span>
          <span class="stadium-card-name">${esc(s.name)}</span>
        </a>
        <div class="stadium-card-body">
          <div class="meta">📍 ${esc(s.prefecture)}　🚉 ${esc(s.nearest_station)}${s.walk_minutes ? ` 徒歩約${s.walk_minutes}分` : ''}</div>
          <div class="meta">収容 ${s.capacity ? s.capacity.toLocaleString() + '人' : '—'}</div>
        </div>
      </article>`).join('')
      : '<p>見つかりませんでした。検索の言葉やリーグの絞り込みを変えてみてください。</p>';
  };
  renderList('all');
  bindLeagueFilter(renderList);
}

async function viewTeams() {
  app.innerHTML = `
    <h2>チームから探す</h2>
    ${searchTabs('teams')}
    <p class="meta">チームを選ぶと、そのホームスタジアムのページへ移動します。</p>
    ${leagueFilterChips('all')}
    <div id="list">読み込み中…</div>`;
  const { stadiums } = await api('/api/stadiums');
  // リーグ別にグループ化（J1 → J2 → J3 → その他）。同一スタジアムを共有する
  // クラブ（味の素スタジアムのFC東京／東京ヴェルディ等）は各行をそのまま出す。
  // 各リーグ内は北（北海道）→南（沖縄）の順。
  const LEAGUE_ORDER = ['J1', 'J2', 'J3'];
  const leagues = [...new Set(stadiums.map(s => s.league))].sort((a, b) => {
    const ia = LEAGUE_ORDER.indexOf(a), ib = LEAGUE_ORDER.indexOf(b);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    return String(a).localeCompare(String(b), 'ja');
  });
  const renderList = filter => {
    const shown = filter === 'all' ? leagues : leagues.filter(l => l === filter);
    document.getElementById('list').innerHTML = stadiums.length && shown.length
      ? shown.map(league => {
          const teams = sortNorthSouth(stadiums.filter(s => s.league === league));
          return `<h3 class="league-heading">${esc(league)}<span>${teams.length}チーム</span></h3>` +
            teams.map(s => `<a class="card team-card" style="${clubStyle(s.club)}" href="#/stadium/${s.id}">
            <span class="team-card-head">
              <span class="team-card-club">${colorDots(s.club)}${esc(s.club)}</span>
              <span class="team-card-arrow" aria-hidden="true">›</span>
            </span>
            <span class="team-card-body">
              <span class="team-card-stadium">🏟 ${esc(s.name)}</span>
              <span class="meta">📍 ${esc(s.prefecture)}</span>
            </span>
          </a>`).join('');
        }).join('')
      : '<p>チームが見つかりませんでした。</p>';
  };
  renderList('all');
  bindLeagueFilter(renderList);
}

function infoRow(label, value) {
  return value ? `<tr><th>${esc(label)}</th><td>${esc(value)}</td></tr>` : '';
}

async function viewStadium(id) {
  const { stadium: s, posts } = await api('/api/stadiums/' + id);
  app.innerHTML = `
    <section class="stadium-hero" style="${clubStyle(s.club)}">
      <div class="hero-stripes" aria-hidden="true"></div>
      <div class="stadium-hero-club">${colorDots(s.club)}${esc(s.club)}<span class="league-tag light">${esc(s.league)}</span></div>
      <h2>${esc(s.name)}</h2>
      <div class="stadium-hero-meta">${esc(s.address || '')}</div>
      <div class="hero-pills">
        <span>🚉 ${esc(s.nearest_station)}${s.walk_minutes ? ` 徒歩約${s.walk_minutes}分` : ''}</span>
        ${s.capacity ? `<span>収容 ${s.capacity.toLocaleString()}人</span>` : ''}
        ${CLUB_OFFICIAL_URLS[s.club] ? `<a class="official-link" href="${CLUB_OFFICIAL_URLS[s.club]}" target="_blank" rel="noopener noreferrer">${esc(s.club)}公式サイト ↗</a>` : ''}
      </div>
    </section>
    <section class="card" style="${clubStyle(s.club)}">
      <table class="info-table">
        ${infoRow('最寄り駅', s.nearest_station + (s.walk_minutes ? `（徒歩約${s.walk_minutes}分）` : ''))}
        ${infoRow('収容人数', s.capacity ? s.capacity.toLocaleString() + '人' : '')}
        ${infoRow('アクセス', s.access_note)}
        ${infoRow('アウェイ入場ゲート', s.away_gate)}
        ${infoRow('ビジター席', s.visitor_seat)}
        ${infoRow('ユニフォーム着用', s.uniform_area)}
        ${infoRow('再入場', s.reentry_note)}
        ${infoRow('手荷物', s.baggage_note)}
        ${infoRow('キャッシュレス', s.cashless_note)}
        ${infoRow('帰りの情報', s.return_note)}
        ${infoRow('混雑メモ', s.crowd_note)}
        ${infoRow('宿泊エリア', s.hotel_area)}
      </table>
      ${s.info_verified_at ? `<p class="meta">公式情報の確認日：${esc(s.info_verified_at)}（変更される場合があります。最新情報は公式サイトでご確認ください）</p>` : ''}
    </section>
    <p><a class="btn club-btn" style="${clubStyle(s.club)}" href="#/post?stadium=${s.id}">このスタジアムの声を投稿する</a></p>
    <h2 class="section-title" style="${clubStyle(s.club)}">行った人の声（${posts.length}件）</h2>
    <div id="stadium-posts">${posts.length ? postControlsHtml(posts) : '<p>まだ投稿がありません。</p>'}</div>`;
  if (posts.length) bindPostControls(posts, false, s.club);
}

async function viewPostDetail(id) {
  let p;
  try {
    ({ post: p } = await api('/api/posts/' + encodeURIComponent(id)));
  } catch (e) {
    app.innerHTML = `
      <p><a class="back-link" href="#/">← フィードへ戻る</a></p>
      <div class="error">${esc(e.message)}</div>
      <p><a class="btn" href="#/">トップへ戻る</a></p>`;
    return;
  }
  const clubName = p.stadium_club || '';
  app.innerHTML = `
    <p><a class="back-link" href="#/">← フィードへ戻る</a></p>
    <article class="card post-card post-detail" style="${clubStyle(clubName)}">
      <div class="badge-row">
        <span class="badge">${esc(CATEGORY_LABELS[p.category] || p.category)}</span>
        ${p.is_sample ? '<span class="badge sample">サンプル投稿</span>' : ''}
        ${p.stadium_name ? `<a class="badge stadium-badge" href="#/stadium/${p.stadium_id}">${colorDots(clubName)}${esc(p.stadium_name)}</a>` : ''}
      </div>
      <h2>${esc(p.title)}</h2>
      <div class="meta"><span class="nickname">${esc(p.nickname)}</span> ${authorClubChip(p)}${p.visit_date ? '・' + esc(p.visit_date) + '訪問' : ''} ${stars(p.rating)}</div>
      <p class="post-body">${esc(p.body).replace(/\n/g, '<br>')}</p>
      <div class="post-actions">
        <button data-like="${p.id}" class="${p.liked ? 'liked' : ''}" aria-pressed="${p.liked ? 'true' : 'false'}" title="${p.liked ? 'いいねを取り消す' : 'いいね'}">♥ <span>${p.likes}</span></button>
        <button class="report" data-report="${p.id}">通報</button>
      </div>
    </article>
    ${p.stadium_name ? `<p><a class="btn club-btn" style="${clubStyle(clubName)}" href="#/stadium/${p.stadium_id}">${esc(p.stadium_name)}のページを見る</a></p>` : ''}`;
  bindPostActions();
}

async function viewPost(params) {
  const preselect = params.get('stadium') || '';
  const { stadiums } = await api('/api/stadiums');
  // サポーター所属クラブの選択肢（リーグ別）。前回選んだクラブを覚えておく。
  let savedClub = '';
  try { savedClub = localStorage.getItem('author_club') || ''; } catch {}
  const clubOptions = ['J1', 'J2', 'J3'].map(league => {
    const clubs = stadiums.filter(s => s.league === league).map(s => s.club);
    if (!clubs.length) return '';
    return `<optgroup label="${league}">${clubs.map(c =>
      `<option value="${esc(c)}" ${c === savedClub ? 'selected' : ''}>${esc(c)}</option>`).join('')}</optgroup>`;
  }).join('');
  app.innerHTML = `
    <h2>行った人の声を投稿する</h2>
    <p class="meta">アカウント登録は不要です。ニックネームだけで投稿できます。個人が特定される情報（本名・住所・電話番号など）は書かないでください。</p>
    <div id="form-error"></div>
    <form id="post-form">
      <label>ニックネーム（20文字まで）</label>
      <input name="nickname" maxlength="20" required placeholder="例：青赤旅人">
      <label>どこのサポーターですか？（任意）</label>
      <select name="author_club">
        <option value="" ${savedClub ? '' : 'selected'}>選択しない</option>
        ${clubOptions}
        <option value="その他／中立" ${savedClub === 'その他／中立' ? 'selected' : ''}>その他／中立</option>
      </select>
      <label>スタジアム</label>
      <select name="stadium_id" required>
        <option value="">選択してください</option>
        ${stadiums.map(s => `<option value="${s.id}" ${String(s.id) === preselect ? 'selected' : ''}>${esc(s.name)}（${esc(s.club)}）</option>`).join('')}
      </select>
      <label>カテゴリ</label>
      <select name="category">
        ${Object.entries(CATEGORY_LABELS).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}
      </select>
      <label>タイトル（60文字まで）</label>
      <input name="title" maxlength="60" required placeholder="例：ビジター席からの見え方と帰りの混雑">
      <label>本文（2000文字まで）</label>
      <textarea name="body" maxlength="2000" required placeholder="実際に観戦に行って分かったことを教えてください。入場ゲートの場所、スタグルのおすすめ、帰りの混雑具合など。"></textarea>
      <label>評価（任意）</label>
      <select name="rating">
        <option value="">評価しない</option>
        <option value="5">★★★★★</option><option value="4">★★★★☆</option>
        <option value="3">★★★☆☆</option><option value="2">★★☆☆☆</option><option value="1">★☆☆☆☆</option>
      </select>
      <label>訪問日（任意）</label>
      <input name="visit_date" type="date">
      <p style="margin-top:20px"><button type="submit">投稿する</button></p>
    </form>`;
  document.getElementById('post-form').onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const payload = Object.fromEntries(f.entries());
    try {
      if (payload.author_club) localStorage.setItem('author_club', payload.author_club);
      else localStorage.removeItem('author_club');
    } catch {}
    try {
      const { post } = await api('/api/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      location.hash = '#/stadium/' + post.stadium_id;
    } catch (err) {
      document.getElementById('form-error').innerHTML = `<div class="error">${esc(err.message)}</div>`;
      window.scrollTo(0, 0);
    }
  };
}

// ---- 管理画面（#/admin） ----
// トークンは sessionStorage にだけ保持し、同一オリジンへの x-admin-token ヘッダー以外では送らない。
// URLには決して含めない。タブを閉じれば sessionStorage は消える。
const ADMIN_TOKEN_KEY = 'sapotabi_admin_token';

async function adminApi(path, opts = {}) {
  const token = sessionStorage.getItem(ADMIN_TOKEN_KEY) || '';
  const res = await fetch(path, {
    ...opts,
    headers: { ...(opts.headers || {}), 'x-admin-token': token },
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 403) throw new Error('トークンが違います。RenderのEnvironment画面でADMIN_TOKENの値を確認してください。');
  if (!res.ok) throw new Error(data.error || 'エラーが発生しました。少し時間をおいて試してください。');
  return data;
}

function adminPostCard(p) {
  const clubName = (stadiumClubMap && stadiumClubMap[p.stadium_id]) || '';
  return `<article class="card post-card clickable" style="${clubStyle(clubName)}" data-admin-card="${p.id}" data-post-link="${p.id}">
    <div>
      <span class="badge">${esc(CATEGORY_LABELS[p.category] || p.category)}</span>
      ${p.is_sample ? '<span class="badge sample">サンプル投稿</span>' : ''}
      ${p.stadium_name ? `<span class="badge blue">${esc(p.stadium_name)}</span>` : ''}
      ${p.reports ? `<span class="badge danger-badge">通報 ${p.reports}件</span>` : ''}
    </div>
    <h3><a class="post-title-link" href="#/posts/${p.id}">${esc(p.title)}</a></h3>
    <div class="meta">ID: ${p.id}・${esc(p.nickname)} ${authorClubChip(p)}${p.visit_date ? '・' + esc(p.visit_date) + '訪問' : ''} ${stars(p.rating)}・♥ ${p.likes}</div>
    <p>${esc(p.body).replace(/\n/g, '<br>')}</p>
    <div class="post-actions">
      <button type="button" class="danger" data-admin-delete="${p.id}" data-title="${esc(p.title)}">この投稿を削除</button>
    </div>
  </article>`;
}

function viewAdmin() {
  ensureStadiumClubMap();
  const saved = sessionStorage.getItem(ADMIN_TOKEN_KEY) || '';
  app.innerHTML = `
    <h2>管理画面</h2>
    <p class="meta">運営者専用です。RenderのEnvironment画面にあるADMIN_TOKENの値を入力してください。トークンはこのタブの中だけに保存され、タブを閉じると消えます。</p>
    <div id="admin-message"></div>
    <form id="admin-form">
      <label for="admin-token">ADMIN_TOKEN</label>
      <input id="admin-token" type="password" autocomplete="current-password" value="${esc(saved)}" placeholder="トークンを貼り付け">
      <div class="admin-actions">
        <button type="submit" id="admin-load-reports">通報された投稿を表示</button>
        <button type="button" class="secondary" id="admin-load-recent">最近の投稿を表示</button>
        <button type="button" class="secondary" id="admin-clear-token">トークンを消去</button>
      </div>
    </form>
    <div id="admin-list"></div>`;

  const message = document.getElementById('admin-message');
  const list = document.getElementById('admin-list');
  const showMessage = (text, ok) => {
    message.innerHTML = `<div class="${ok ? 'notice' : 'error'}">${esc(text)}</div>`;
  };
  const saveToken = () => {
    const token = document.getElementById('admin-token').value.trim();
    if (token) sessionStorage.setItem(ADMIN_TOKEN_KEY, token);
    else sessionStorage.removeItem(ADMIN_TOKEN_KEY);
    return token;
  };
  const renderList = (posts, emptyText) => {
    list.innerHTML = posts.length ? posts.map(adminPostCard).join('') : `<p>${esc(emptyText)}</p>`;
    bindPostCardLinks(list);
    list.querySelectorAll('[data-admin-delete]').forEach(btn => {
      btn.onclick = async () => {
        if (!saveToken()) { showMessage('先にADMIN_TOKENを入力してください。', false); return; }
        if (!confirm(`「${btn.dataset.title}」を削除しますか？\nこの操作は取り消せません。`)) return;
        btn.disabled = true;
        try {
          await adminApi(`/api/posts/${btn.dataset.adminDelete}`, { method: 'DELETE' });
          const card = list.querySelector(`[data-admin-card="${btn.dataset.adminDelete}"]`);
          if (card) card.remove();
          showMessage('投稿を削除しました。', true);
        } catch (e) {
          btn.disabled = false;
          showMessage(e.message, false);
        }
      };
    });
  };

  document.getElementById('admin-form').onsubmit = async e => {
    e.preventDefault();
    if (!saveToken()) { showMessage('ADMIN_TOKENを入力してください。', false); return; }
    list.innerHTML = '<p>読み込み中…</p>';
    try {
      const { posts } = await adminApi('/api/admin/reports');
      showMessage(posts.length ? `通報された投稿が${posts.length}件あります。` : '通報された投稿はありません。', true);
      renderList(posts, '通報された投稿はありません。');
    } catch (err) {
      list.innerHTML = '';
      showMessage(err.message, false);
    }
  };

  document.getElementById('admin-load-recent').onclick = async () => {
    saveToken();
    list.innerHTML = '<p>読み込み中…</p>';
    try {
      const { posts } = await api('/api/posts');
      showMessage(`最近の投稿を${posts.length}件表示しています。削除にはADMIN_TOKENが必要です。`, true);
      renderList(posts, '投稿がありません。');
    } catch (err) {
      list.innerHTML = '';
      showMessage(err.message, false);
    }
  };

  document.getElementById('admin-clear-token').onclick = () => {
    sessionStorage.removeItem(ADMIN_TOKEN_KEY);
    document.getElementById('admin-token').value = '';
    showMessage('トークンを消去しました。', true);
  };
}

const CONTACT_FORM_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSegF4n8lMg59Q9EG6a0Ti02gq5rEKsj1wlQe9o0YeTzfcl0Sw/viewform';

const TERMS = `
  <h2>利用規約</h2>
  <div class="card">
  <h3>1. サービスについて</h3>
  <p>Jリーグ遠征掲示板は、サッカー観戦に行った人の体験談を共有する、個人運営の非公式サイトです。Jリーグおよび各クラブとは関係ありません。掲載情報の正確性は保証されません。公式情報は各クラブ・Jリーグ公式サイトでご確認ください。</p>
  <h3>2. 投稿について</h3>
  <p>投稿はニックネームのみで匿名で行えます。以下の投稿は禁止します。</p>
  <ul>
    <li>他人を誹謗中傷する内容、差別的な内容</li>
    <li>個人情報（本名・住所・電話番号・メールアドレス等）を含む内容</li>
    <li>宣伝・勧誘・スパム、外部サイトへの誘導</li>
    <li>チケットの転売・譲渡の勧誘</li>
    <li>法令に違反する内容</li>
  </ul>
  <h3>3. 投稿の削除</h3>
  <p>運営者は、規約に違反する投稿を通告なく削除できるものとします。通報機能から問題のある投稿をお知らせください。投稿の削除依頼は、<a href="${CONTACT_FORM_URL}" target="_blank" rel="noopener noreferrer">お問い合わせフォーム</a>からも受け付けています。</p>
  <h3>4. 免責</h3>
  <p>本サービスの利用により生じた損害について、運営者は責任を負いません。サービスは予告なく変更・終了する場合があります。</p>
  <h3>5. お問い合わせ</h3>
  <p>投稿の削除依頼、その他のお問い合わせは、<a href="${CONTACT_FORM_URL}" target="_blank" rel="noopener noreferrer">お問い合わせフォーム</a>からご連絡ください。個人運営のため、対応までお時間をいただく場合があります。すべてのお問い合わせへの返信をお約束するものではありません。</p>
  <p>制定日：2026年12月18日</p>
  </div>`;

const PRIVACY = `
  <h2>プライバシーポリシー</h2>
  <div class="card">
  <h3>収集する情報</h3>
  <p>本サービスはアカウント登録を必要としません。投稿時に保存されるのは、ニックネーム・サポーターのクラブ（任意）・投稿内容・評価・訪問日（任意）のみです。荒らし対策のため、投稿時のIPアドレスを一時的に（サーバーのメモリ上でのみ）利用しますが、データベースには保存しません。</p>
  <p>いいねの重複防止のため、ブラウザのlocalStorageにランダムな訪問者トークンを保存し、いいねした投稿と紐付けてデータベースに保存します。このトークンには個人を特定する情報は含まれません。</p>
  <h3>利用目的</h3>
  <p>収集した情報は、投稿の表示とサービスの健全な運営（不正投稿の防止・削除）のためにのみ利用します。第三者に販売・提供することはありません。</p>
  <h3>お問い合わせフォームについて</h3>
  <p>お問い合わせフォームはGoogleフォームを利用しており、送信内容はGoogleのサービス上に保存されます。返信先メールアドレスの記入は任意で、記入いただいた場合は返信のためにのみ利用します。</p>
  <h3>投稿の削除依頼</h3>
  <p>ご自身の投稿や、個人情報を含む投稿の削除を希望される場合は、<a href="${CONTACT_FORM_URL}" target="_blank" rel="noopener noreferrer">お問い合わせフォーム</a>からご連絡ください。通報機能からお知らせいただくこともできます。</p>
  <p>制定日：2026年12月18日</p>
  </div>`;

async function route() {
  const hash = location.hash.slice(1) || '/';
  const [pathPart, queryPart] = hash.split('?');
  const params = new URLSearchParams(queryPart || '');
  window.scrollTo(0, 0);
  try {
    if (pathPart === '/' || pathPart === '') await viewHome();
    else if (pathPart === '/stadiums') await viewStadiums(params);
    else if (pathPart === '/teams') await viewTeams();
    else if (pathPart.startsWith('/stadium/')) await viewStadium(pathPart.split('/')[2]);
    else if (pathPart === '/post') await viewPost(params);
    else if (pathPart.startsWith('/posts/')) await viewPostDetail(pathPart.split('/')[2]);
    else if (pathPart === '/admin') viewAdmin();
    else if (pathPart === '/terms') app.innerHTML = TERMS;
    else if (pathPart === '/privacy') app.innerHTML = PRIVACY;
    else app.innerHTML = '<p>ページが見つかりませんでした。</p>';
  } catch (e) {
    app.innerHTML = `<div class="error">${esc(e.message)}</div>`;
  }
}
window.addEventListener('hashchange', route);
route();
