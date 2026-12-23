import { ARRIVAL, STAGES, attemptsInOrder, calendar, districtCount, level, shiftDay } from './history.js';
import { control, icon, svg } from './icons.js';
import { mountLedger, dateLabel, number } from './ledger.js';

const residents = ['米洛', '艾拉', '阿洛', '妮可', '伊恩', '希爾', '凱伊', '茉莉', '羅恩', '蘿拉', '可可', '布魯'];
const residentName = (i) => residents[i % residents.length] + (i >= residents.length ? ' ' + (Math.floor(i / residents.length) + 1) : '');

function mapFallback(host, v) {
    // A lightweight settlement map still grows when WebGL is unavailable.
    const plots = [
        [276, 134],
        [344, 118],
        [373, 204],
        [209, 217],
        [215, 101],
        [324, 72],
        [140, 138],
        [437, 126],
        [457, 212],
        [107, 211],
        [255, 252],
        [352, 244],
        [180, 266],
        [500, 161],
        [62, 133],
        [67, 244],
        [538, 217],
        [266, 56],
        [401, 75],
        [154, 72],
        [219, 53]
    ];
    const houses = plots.slice(0, 1 + level(v.count) + districtCount(v.count));
    host.innerHTML = `<svg class="flat-map" viewBox="0 0 600 310" aria-label="村莊平面圖" role="img">
        <path d="M110 -10Q200 55 111 141T94 330" fill="none" stroke="#61c7c6" stroke-width="42"/>
        <path d="M0 175H600M307 0V310" stroke="#edc479" stroke-width="21"/>
        <path d="M53 175h82" stroke="#985a30" stroke-width="29"/>
        ${houses
            .map(
                ([x, y], i) => `<g transform="translate(${x} ${y})">
            <rect x="-20" y="-8" width="40" height="31" fill="#ffdf9d" stroke="#714224" stroke-width="3"/>
            <path d="M-29 -4 0 -32 29 -4Z" fill="${i % 3 ? '#c94b23' : '#285774'}"/>
            <rect x="-6" y="4" width="12" height="19" fill="#63341e"/>
        </g>`
            )
            .join('')}
        ${Array.from({ length: Math.min(20, v.population) }, (_, i) => `<circle cx="${173 + i * 15}" cy="${168 + (i % 2) * 12}" r="5" fill="#8a371e"/>`).join('')}
    </svg>`;
}

export function mountVillage(host, attempts, home) {
    const el = document.createElement('article');
    el.className = 'village';
    el.innerHTML = `<div class="map">
        <div class="scenery"><canvas aria-label="村莊地圖，可拖曳旋轉或點選村民"></canvas></div>
        <header>
            <div class="identity">${svg('crest')}<div><small>學習總覽</small><h2></h2></div></div>
            <div class="actions">${control('night', '夜景', 'moon')}${control('motion', '環境動畫', 'motion')}${control('rules', '村莊規則', 'info')}</div>
        </header>
        <div class="resources">${[
            ['food', '糧草'],
            ['people', '村民'],
            ['book', '累計作答']
        ]
            .map(([id, label]) => `<button type="button" data-act="${id}">${svg(id)}<span><small>${label}</small><strong></strong></span></button>`)
            .join('')}</div>
        <div class="camera">${control('plus', '拉近', 'plus')}${control('minus', '拉遠', 'minus')}${control('center', '重設視角', 'center')}</div>
        <div class="overlay">
            <div class="stamp"></div><div class="person" hidden></div><aside class="details" hidden></aside>
            <div class="harvest" hidden></div>
            <div class="fallback" role="status">載入村莊中</div>
        </div>
    </div>
    <div class="village-tools">
        <button data-act="home">${icon('prev')}返回題庫</button>
        <button data-act="view" aria-pressed="false"></button>
        <button class="replay" data-act="replay"></button>
    </div>
    <div class="ledger"></div>`;
    host.append(el);
    const $ = (selector) => el.querySelector(selector);
    const action = (key) => $('[data-act=' + key + ']');
    const fields = el.querySelectorAll('.resources strong');
    const state = {
        motion: !matchMedia('(prefers-reduced-motion: reduce)').matches,
        night: document.documentElement.classList.contains('dark-mode'),
        close: false,
        zoom: 1,
        track: null,
        feed: false,
        person: follow
    };
    let world,
        range = 30,
        offset = 0,
        index,
        data,
        playing = false,
        replayTimer,
        mealTimer,
        harvestTimer,
        disposed = false,
        flat = false;
    const ledger = mountLedger($('.ledger'), navigate, (i) => {
        stop();
        show(i);
    });

    function navigate(length, back) {
        stop();
        range = length;
        offset = back;
        refresh();
    }

    function refresh(preserve = false) {
        const now = Date.now();
        const events = attemptsInOrder(attempts, now);
        data = { ...calendar(events, now, range, offset), offset, events };
        state.total = events.length;
        const i = preserve ? index : range - 1;
        ledger.show(data, i);
        show(i);
        const next = data.days.at(-1).village.nextMeal;
        clearTimeout(mealTimer);
        if (!offset) {
            const updateAt = Math.min(shiftDay(now, 1), next ?? Infinity);
            mealTimer = setTimeout(() => refresh(true), Math.max(50, updateAt - Date.now() + 10));
        }
    }

    function setIcon(key, sym, text) {
        const b = action(key);
        b.setAttribute('aria-label', text);
        b.title = text;
        b.innerHTML = icon(sym);
    }
    function follow(i) {
        if (playing) {
            stop();
            show(index);
        }
        state.track = i;
        const person = $('.person');
        person.hidden = i === null;
        state.zoom = i === null ? 1 : state.close ? 1.4 : 2.14;
        if (i !== null) {
            const v = state.v;
            const status = i < v.bodies ? '已餓死' : !v.food ? '缺糧' : i % 3 === 0 ? '搬運糧草' : '村民';
            person.innerHTML = `<span>${residentName(i)}　${status}</span>${control('release', '停止跟隨', 'close')}`;
        }
        updateCamera();
    }
    function updateCamera() {
        el.classList.toggle('street', state.close);
        el.classList.toggle('night', state.night);
        action('view').innerHTML = icon('eye') + (state.close ? '領地俯瞰' : '村民視角');
        action('view').setAttribute('aria-pressed', state.close);
        action('plus').disabled = state.zoom >= 2.5;
        action('minus').disabled = state.zoom <= 0.65;
        setIcon('motion', state.motion ? 'motion' : 'still', state.motion ? '關閉環境動畫' : '開啟環境動畫');
        setIcon('night', state.night ? 'sun' : 'moon', state.night ? '切換日景' : '切換夜景');
        world?.update();
    }
    function harvest() {
        const count = data.days[index].rows.length;
        if (!count || !world) return;
        const label = $('.harvest');
        label.textContent = (offset || index < range - 1 ? '當日入糧 +' : '今日入糧 +') + number(count);
        label.hidden = false;
        clearTimeout(harvestTimer);
        harvestTimer = setTimeout(() => (label.hidden = true), playing ? 460 : 2300);
        if (state.motion) {
            state.feed = true;
            world.burst();
        }
    }
    function show(i) {
        index = i;
        const v = (state.v = data.days[i].village);
        if (state.track != null) state.zoom = 1;
        state.track = null;
        state.feed = false;
        $('.harvest').hidden = true;
        $('.person').hidden = true;
        $('.details').hidden = true;
        el.classList.toggle('starving', v.count > 0 && !v.food);
        $('h2').textContent = STAGES[level(v.count)][1];
        fields.forEach((field, j) => (field.textContent = number([v.food, v.population, v.count][j])));
        const status = !v.count
            ? '尚無作答'
            : !v.population
              ? '全村餓死'
              : v.bodies
                ? '累計餓死 ' + v.lost + ' 人'
                : !v.food
                  ? '糧倉已空'
                  : '每半天 −' + v.population + ' 糧';
        $('.stamp').innerHTML = `<span>${dateLabel(v.at, !!offset)}</span><b>${status}</b>`;
        const replay = action('replay');
        replay.disabled = !state.total;
        replay.innerHTML = icon(playing ? 'pause' : 'play') + (playing ? '暫停回放' : index < range - 1 ? '繼續回放' : '村莊回放');
        ledger.highlight(i);
        updateCamera();
        if (flat) mapFallback($('.scenery'), v);
        if (playing) harvest();
    }

    function info(key) {
        const v = state.v;
        const sections = {
            food: ['糧倉', `存糧 ${number(v.food)} 份。每次作答增加一份，答錯也計入。從首次作答起，每 12 小時每人吃一份。`],
            people: [
                '村民',
                `現有 ${number(v.population)} 人，累計餓死 ${number(v.lost)} 人。每累積 ${ARRIVAL} 次作答，新增一名居民。全村無人時，下次作答會有新居民遷入。`
            ],
            book: ['累計作答', `截至 ${dateLabel(v.at, true)}，共作答 ${number(v.count)} 次，答對 ${number(v.hit)} 次。村莊依全部作答擴建。`],
            rules: [
                '村莊規則',
                `六名村民與 30 份糧草起家。每答一題加一份糧，每人每 12 小時吃一份。連續兩餐糧食不足後，每餐缺糧者的五分之一會餓死，無條件進位。`,
                `每 ${ARRIVAL} 題有一人遷入。地圖最多顯示 64 名居民與近兩天倒下的 16 人。點選日期可看當天村莊，科目篩選只影響統計。`
            ]
        };
        const [title, ...lines] = sections[key];
        const panel = $('.details');
        panel.innerHTML = control('dismiss', '關閉', 'close') + `<h3>${title}</h3>` + lines.map((t) => `<p>${t}</p>`).join('');
        panel.hidden = false;
        action('dismiss').focus({ preventScroll: true });
    }

    function stop() {
        playing = false;
        clearTimeout(replayTimer);
    }
    function replay() {
        if (playing) {
            stop();
            show(index);
            return;
        }
        ledger.replay();
        playing = true;
        state.zoom = 1;
        show(index === range - 1 ? 0 : index);
        const step = () => {
            if (index === range - 1) {
                stop();
                show(index);
                return;
            }
            show(index + 1);
            replayTimer = setTimeout(step, range === 30 ? 480 : 760);
        };
        replayTimer = setTimeout(step, 650);
    }

    el.onclick = (e) => {
        const b = e.target.closest('button');
        if (!b || b.closest('.ledger')) return;
        const key = b.dataset.act;
        if (key === 'home') {
            home();
            return;
        }
        if (['food', 'people', 'book', 'rules'].includes(key)) {
            if (playing) {
                stop();
                show(index);
            }
            info(key);
            return;
        }
        $('.details').hidden = true;
        if (key === 'replay') {
            replay();
            return;
        }
        if (key === 'view') {
            state.close = !state.close;
            follow(null);
        }
        if (key === 'center' || key === 'release') {
            follow(null);
            world?.reset();
        }
        if (key === 'motion' || key === 'night') state[key] = !state[key];
        if (key === 'plus' || key === 'minus') state.zoom = Math.max(0.65, Math.min(2.5, state.zoom + (key === 'plus' ? 0.25 : -0.25)));
        updateCamera();
    };
    el.onkeydown = (e) => {
        if (e.key === 'Escape') {
            $('.details').hidden = true;
            follow(null);
            world?.reset();
        }
    };

    function fallback() {
        if (disposed) return;
        world?.dispose();
        world = null;
        flat = true;
        $('.person').hidden = true;
        $('.scenery').classList.add('flat');
        $('.fallback').textContent = '平面地圖';
        $('.fallback').hidden = false;
        action('view').hidden = true;
        mapFallback($('.scenery'), state.v);
    }
    async function init() {
        const canvas = $('canvas');
        try {
            const { renderVillage } = await import('./renderer.js');
            if (disposed) return;
            const context = canvas.getContext('webgl2', { antialias: true, powerPreference: 'low-power' });
            if (!context) {
                fallback();
                return;
            }
            world = renderVillage(canvas, state, context, fallback);
            $('.fallback').hidden = true;
            harvest();
        } catch (error) {
            console.warn('Village rendering unavailable', error);
            fallback();
        }
    }
    refresh();
    void init();
    return () => {
        disposed = true;
        stop();
        clearTimeout(mealTimer);
        clearTimeout(harvestTimer);
        world?.dispose();
        el.remove();
    };
}
