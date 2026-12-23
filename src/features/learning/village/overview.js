import { ARRIVAL, STAGES, attemptsInOrder, calendar, districtCount, level, shiftDay } from './history.js';
import { daylight, watchDaylight } from './daylight.js';
import { control, icon, svg } from './icons.js';
import { mountLedger, dateLabel, number } from './ledger.js';

const residents = ['米洛', '艾拉', '阿洛', '妮可', '伊恩', '希爾', '凱伊', '茉莉', '羅恩', '蘿拉', '可可', '布魯'];
const residentName = (i) => residents[i % residents.length] + (i >= residents.length ? ' ' + (Math.floor(i / residents.length) + 1) : '');

function mapFallback(host, v) {
    // Keep a growing, camera-free version of the outpost for devices without WebGL.
    const stage = level(v.count);
    const plots = [
        [225, 184], [366, 208], [157, 214], [407, 166], [313, 164, 1.44],
        [203, 137], [129, 159], [458, 217], [98, 190], [500, 176],
        [254, 127], [358, 117], [519, 227], [68, 221], [471, 140],
        [399, 246], [175, 254], [37, 172], [558, 195], [209, 260], [96, 257]
    ];
    const houses = plots.slice(0, 2 + stage + districtCount(v.count)).sort((a, b) => a[1] - b[1]);
    const figures = Array.from({ length: Math.min(20, v.population) + v.bodies }, (_, i) => {
        const cell = (i * 17 + 8) % 36;
        return [239 + (cell % 6) * 19 + (i % 3), 191 + Math.floor(cell / 6) * 17 + (i % 2)];
    });
    host.innerHTML = `<svg class="flat-map" viewBox="0 0 600 310" preserveAspectRatio="xMidYMid slice" aria-label="村莊平面圖" role="img">
        <defs>
            <linearGradient id="sunset" x2="0" y2="1">
                <stop stop-color="#ad86a5"/><stop offset=".36" stop-color="#ffc494"/><stop offset="1" stop-color="#e79865"/>
            </linearGradient>
            <linearGradient id="adobe">
                <stop stop-color="#b77152"/><stop offset=".74" stop-color="#f4bf8e"/><stop offset="1" stop-color="#ffe2a7"/>
            </linearGradient>
        </defs>
        <path fill="url(#sunset)" d="M0 0H600V310H0z"/>
        <g class="flat-suns" fill="#fff6a3"><circle cx="436" cy="55" r="15"/><circle cx="468" cy="71" r="9"/></g>
        <path fill="#d78973" d="M0 106L32 98 46 63 129 60 153 104 227 114 297 101 423 110 502 98 522 68 600 62V144H0Z"/>
        <path fill="#b86550" d="M0 85L66 89 89 134 202 152H0M600 104L512 132 495 155H600"/>
        ${houses.map(([x, y, scale = 1], i) => `<g transform="translate(${x} ${y}) scale(${scale})">
            <ellipse cx="-10" cy="1" rx="39" ry="7" fill="#8f453c" opacity=".34"/>
            <path d="M-21 -18v-32m0 15v13" stroke="#714539" stroke-width="2"/>
            <path fill="url(#adobe)" d="M-22 -23a22 21 0 0 1 44 0Z"/>
            <path fill="url(#adobe)" d="M-26 -25Q0 -20 26 -25L30 0Q0 7 -30 0Z"/>
            <path d="M-9 2v-11a9 9 0 0 1 18 0V2" fill="#713f36" stroke="#cb885c" stroke-width="3"/>
            <path d="M-22 -6v-7a3.5 3.5 0 0 1 7 0v7ZM16 -6v-7a3.5 3.5 0 0 1 7 0v7Z" fill="#ffdf71" stroke="#9a5232"/>
            ${i % 2 ? '<path d="M7 -21V5M38 -21V6" stroke="#784837" stroke-width="2"/><path fill="#b8452c" d="M6 -22q17 7 33 0v8q-16 7 -33 0Z"/>' : ''}
        </g>`).join('')}
        ${figures.map(([x, y], i) => `<g transform="translate(${x} ${y}) rotate(${i < v.bodies ? 90 : 0}) scale(.78)">
            <path fill="#8e5034" d="M-3 -9h6l2 10h-10Z"/>
            <circle cy="-10" r="5" fill="#b36c46"/><circle cy="-10" r="3" fill="#503330"/>
        </g>`).join('')}
    </svg>`;
}

export function mountVillage(host, attempts, home, catalog) {
    const el = document.createElement('article');
    el.className = 'village';
    el.innerHTML = `<div class="map">
        <div class="scenery"><canvas tabindex="-1" aria-label="村莊地圖，可拖曳旋轉或點選村民"></canvas></div>
        <header>
            <div class="identity">${svg('crest')}<div><small>學習總覽</small><h2></h2></div></div>
            <div class="actions">${control('light', '日照資訊', 'moon')}${control('motion', '環境動畫', 'motion')}${control('rules', '村莊規則', 'info')}</div>
        </header>
        <div class="resources">${[
            ['food', '糧草'],
            ['people', '村民'],
            ['book', '累計作答']
        ]
            .map(([id, label]) => `<button type="button" data-act="${id}">${svg(id)}<span><small>${label}</small><strong></strong></span></button>`)
            .join('')}</div>
        <div class="camera">${control('plus', '拉近', 'plus')}${control('minus', '拉遠', 'minus')}${control('perspective', '切換第一人稱', 'eye')}${control('center', '重設視角', 'center')}${control('leave', '領地俯瞰', 'overview')}</div>
        <div class="walk-controls">
            <button type="button" data-stick aria-label="移動搖桿"><span></span></button>
            <span class="walk-keys"></span>
            <button type="button" data-jump aria-label="跳躍">${icon('jump')}</button>
        </div>
        <div class="overlay">
            <div class="stamp"></div><div class="person" hidden></div><aside class="details" hidden></aside>
            <div class="harvest" hidden></div>
            <div class="fallback" role="status">載入村莊中</div>
        </div>
    </div>
    <div class="village-tools">
        <button data-act="home">${icon('prev')}返回題庫</button>
        <button data-act="view" disabled>${icon('walk')}進入村莊</button>
        <button class="replay" data-act="replay"></button>
    </div>
    <div class="ledger"></div>`;
    host.append(el);
    const $ = (selector) => el.querySelector(selector);
    const action = (key) => $('[data-act=' + key + ']');
    const fields = el.querySelectorAll('.resources strong');
    const state = {
        motion: !matchMedia('(prefers-reduced-motion: reduce)').matches,
        light: daylight(Date.now()),
        walking: false,
        third: true,
        zoom: 1,
        track: null,
        feed: false,
        leave: () => enter(false),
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
    const sunlight = watchDaylight((light) => {
        state.light = light;
        syncLight();
        world?.update();
        if (!$('.details').hidden && $('.details').querySelector('[data-solar]')) solarStatus();
    });
    const ledger = mountLedger(
        $('.ledger'),
        navigate,
        (i) => {
            stop();
            show(i);
        },
        catalog
    );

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
        state.zoom = i === null ? 1 : 2.14;
        if (i !== null) {
            const v = state.v;
            const status = i < v.bodies ? '已餓死' : !v.food ? '缺糧' : i % 3 === 0 ? '搬運糧草' : '村民';
            person.innerHTML = `<span>${residentName(i)}　${status}</span>${control('release', '停止跟隨', 'close')}`;
        }
        updateCamera();
    }
    function syncLight() {
        const night = state.light.night > 0.5;
        el.classList.toggle('night', night);
        setIcon('light', night ? 'moon' : 'sun', '日照資訊');
    }
    function updateCamera() {
        el.classList.toggle('walking', state.walking);
        const canvas = $('canvas');
        if (canvas)
            canvas.setAttribute(
                'aria-label',
                state.walking ? '村莊漫遊，WASD 移動，滑鼠移動、觸控拖曳或 Q 與 E 轉頭，空白鍵跳躍，V 切換視角，Esc 返回俯瞰' : '村莊地圖，可拖曳旋轉或點選村民'
            );
        action('plus').disabled = state.zoom >= 2.5;
        action('minus').disabled = state.zoom <= 0.65;
        setIcon('motion', state.motion ? 'motion' : 'still', state.motion ? '關閉環境動畫' : '開啟環境動畫');
        setIcon('center', 'center', state.walking ? '回到廣場' : '重設視角');
        setIcon('perspective', state.third ? 'eye' : 'walk', state.third ? '切換第一人稱' : '切換第三人稱');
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
        const v = data.days[i].village;
        if (state.walking && v.count !== state.v.count) state.walking = false;
        state.v = v;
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

    function solarStatus() {
        const light = state.light;
        $('[data-solar]').textContent =
            light.label +
            ' · ' +
            new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false }) +
            ' · ' +
            light.phase;
        const current = light.located;
        action('locate').hidden = current;
        action('forget').hidden = !current;
    }
    function info(key) {
        const v = state.v;
        const sections = {
            light: ['即時日照'],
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
        if (key === 'light') {
            panel.insertAdjacentHTML(
                'beforeend',
                '<p data-solar></p><p>依裝置時間自動更新。位置僅供本機計算，離開總覽即清除。</p><button type="button" data-act="locate">使用目前位置</button><button type="button" data-act="forget">使用預設日照</button><p role="status"></p>'
            );
            solarStatus();
        }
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

    function enter(walking, touch = false) {
        if (!world || state.walking === walking) return;
        state.walking = walking;
        $('.details').hidden = true;
        if (walking) {
            state.third = true;
            $('.harvest').hidden = true;
            world.enter(touch);
        }
        follow(null);
    }
    el.onclick = (e) => {
        const b = e.target.closest('button');
        if (!b || b.closest('.ledger')) return;
        const key = b.dataset.act;
        if (!key) return;
        if (key === 'home') {
            home();
            return;
        }
        if (key === 'locate') {
            const status = $('.details [role=status]');
            status.textContent = '正在取得位置…';
            b.disabled = true;
            sunlight.locate((success) => {
                b.disabled = false;
                status.textContent = success ? '' : '無法取得位置，沿用預設日照。';
            });
            return;
        }
        if (key === 'forget') {
            sunlight.reset();
            return;
        }
        if (['food', 'people', 'book', 'rules', 'light'].includes(key)) {
            if (playing) {
                stop();
                show(index);
            }
            info(key);
            return;
        }
        $('.details').hidden = true;
        if (key === 'dismiss' && state.walking) $('canvas').focus({ preventScroll: true });
        if (key === 'replay') {
            if (state.walking) enter(false);
            replay();
            return;
        }
        if (key === 'view' || key === 'leave') {
            enter(key === 'view', e.pointerType === 'touch' || (!e.pointerType && matchMedia('(pointer: coarse)').matches));
            return;
        }
        if (key === 'center' || key === 'release') {
            follow(null);
            world?.reset();
        }
        if (key === 'perspective') state.third = !state.third;
        if (state.walking && ['motion', 'center', 'perspective'].includes(key)) $('canvas').focus({ preventScroll: true });
        if (key === 'motion') state[key] = !state[key];
        if (key === 'plus' || key === 'minus') state.zoom = Math.max(0.65, Math.min(2.5, state.zoom + (key === 'plus' ? 0.25 : -0.25)));
        updateCamera();
    };
    el.onkeydown = (e) => {
        if (state.walking && e.code === 'KeyV' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && e.target === $('canvas')) {
            e.preventDefault();
            action('perspective').click();
            return;
        }
        if (e.key === 'Escape') {
            if (!$('.details').hidden) {
                action('dismiss').click();
                return;
            }
            if (state.walking) {
                enter(false);
                return;
            }
            follow(null);
            world?.reset();
        }
    };

    function fallback() {
        if (disposed) return;
        state.walking = false;
        el.classList.remove('walking');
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
            action('view').disabled = false;
            $('.fallback').hidden = true;
            harvest();
        } catch (error) {
            console.warn('Village rendering unavailable', error);
            fallback();
        }
    }
    syncLight();
    refresh();
    void init();
    return () => {
        disposed = true;
        sunlight.dispose();
        stop();
        clearTimeout(mealTimer);
        clearTimeout(harvestTimer);
        world?.dispose();
        el.remove();
    };
}
