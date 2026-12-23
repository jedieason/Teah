import { summarize } from '../model.js';
import { getArchivedBankKeys, isArchivedSource } from '../../../shared/banks.js';
import { countStreak, groupedRows, subjectOf } from './history.js';
import { icon, control } from './icons.js';

export const number = (x) => x.toLocaleString('en-US');
export function dateLabel(at, year = false) {
    const date = new Date(at);
    return (year ? date.getFullYear() + '/' : '') + (date.getMonth() + 1) + '/' + date.getDate();
}
const percent = (value) => (value == null ? '—' : value + '%');
const escape = (str) => str.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const pageSize = 6;

export function mountLedger(el, navigate, selectDay, catalog) {
    const archived = getArchivedBankKeys(catalog);
    const activeSource = (event) => !isArchivedSource(event, archived) && !subjectOf(event).startsWith('_Archive_');
    const $ = (selector) => el.querySelector(selector);
    let tab = 0,
        page = 0,
        subject = null,
        hover = null,
        dayIndex = 0;
    let data, days, groups, peak;
    el.innerHTML = `
        <div class="strip">
            <nav aria-label="作答歷史">
                ${['每日作答', '科目表現', '測驗紀錄'].map((text, i) => `<button data-tab="${i}">${text}</button>`).join('')}
            </nav>
            <div class="dates">
                ${control('older', '上一段日期', 'prev')}
                <label class="period">
                    <select aria-label="統計區間">
                        <option value="7">7 天</option><option value="14">14 天</option><option value="30">30 天</option>
                    </select>${icon('down')}
                </label>
                ${control('newer', '下一段日期', 'next')}
            </div>
        </div>
        <div class="overview"></div>
        <div class="chart">
            <div class="plot" role="group" aria-label="每日作答次數"></div>
            <div class="inspect"><span></span><button data-act="today">回到今天</button><span class="peak"></span></div>
        </div>
        <div class="records"></div>`;

    function describe(i) {
        const { date, rows } = days[i];
        const hit = rows.filter((e) => e.isCorrect).length;
        return (
            dateLabel(date, data.offset > 0) +
            (rows.length ? `　${number(rows.length)} 次　答對 ${number(hit)} 次 · ${percent(summarize(rows).accuracy)}` : '　無作答')
        );
    }

    function inspect() {
        $('.inspect span').textContent = describe(hover ?? dayIndex);
        const latest = !data.offset && dayIndex === days.length - 1;
        $('[data-act=today]').hidden = latest;
        $('.peak').hidden = !latest || !peak;
        $('.peak').textContent = '單日最高 ' + number(peak) + ' 次';
    }

    function highlight(i) {
        dayIndex = i;
        el.querySelectorAll('.bar').forEach((b, j) => {
            b.classList.toggle('future', j > i);
            b.setAttribute('aria-pressed', j === i);
        });
        inspect();
    }

    function chart() {
        peak = Math.max(...days.map((d) => d.rows.length));
        $('.plot').innerHTML = days
            .map(({ date, rows }, i) => {
                const label = i === days.length - 1 || i % { 7: 2, 14: 3, 30: 6 }[days.length] === 0;
                const amount = rows.length ? (100 * rows.length) / peak : 0;
                return `<button class="bar ${!rows.length ? 'zero' : rows.length === peak ? 'best' : ''}"
                data-day="${i}" aria-label="${describe(i)}" style="--amount:${amount}%">
                <i></i>${label ? '<small>' + dateLabel(date) + '</small>' : ''}</button>`;
            })
            .join('');
        for (const b of el.querySelectorAll('.bar')) {
            const preview = () => {
                hover = Number(b.dataset.day);
                inspect();
            };
            b.onpointerenter = (e) => {
                if (e.pointerType === 'mouse') preview();
            };
            b.onfocus = preview;
            b.onblur = b.onpointerleave = () => {
                hover = null;
                inspect();
            };
            b.onkeydown = (e) => {
                if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
                e.preventDefault();
                const next = e.key === 'ArrowLeft' ? b.previousElementSibling : b.nextElementSibling;
                next?.focus();
                next?.click();
            };
        }
    }

    function records() {
        const pages = Math.ceil(groups.length / pageSize);
        page = Math.max(0, Math.min(page, pages - 1));
        const start = page * pageSize;
        const items = groups
            .slice(start, start + pageSize)
            .map((g, i) => {
                const name = escape(g.subject);
                if (tab === 1)
                    return `<button data-group="${start + i}" class="by-sub"><b>${name}</b>
                <span>${number(g.count)} 次</span><i style="--rate:${g.accuracy}%"></i>
                <strong>${percent(g.accuracy)}</strong><span>${g.seconds} 秒／題</span>${icon('next')}</button>`;
                const clock = new Date(g.at).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false });
                return `<div class="session"><time>${dateLabel(g.at)} <small>${clock}</small></time>
                <b>${name} · ${g.mode}</b><span>${g.hit} / ${g.count} 答對</span>
                <strong>${percent(g.accuracy)}</strong><span>${g.seconds} 秒／題</span></div>`;
            })
            .join('');
        $('.records').innerHTML = items || '<p>這段期間沒有作答紀錄</p>';
        if (pages > 1) {
            $('.records').insertAdjacentHTML(
                'beforeend',
                `<div class="pager">${control('prev', '上一頁', 'prev')}
                <span>${page + 1} / ${pages}</span>${control('next', '下一頁', 'next')}</div>`
            );
            $('[data-act=prev]').disabled = !page;
            $('[data-act=next]').disabled = page + 1 >= pages;
        }
    }

    function render() {
        hover = null;
        // Apply the same scope to the subject list, totals and day drill-down only.
        const bySubject = tab === 1 || subject !== null;
        days = bySubject
            ? data.days.map((d) => ({
                  ...d,
                  rows: d.rows.filter((e) => activeSource(e) && (subject === null || subjectOf(e) === subject))
              }))
            : data.days;
        const rows = days.flatMap((d) => d.rows);
        const stats = summarize(rows);
        const streak = countStreak(bySubject ? data.events.filter(activeSource) : data.events, days.at(-1).village.at, subject);
        const active = days.filter((d) => d.rows.length).length;
        el.querySelectorAll('[data-tab]').forEach((b, i) => b.setAttribute('aria-pressed', tab === i));
        $('.period select').value = days.length;
        $('[data-act=older]').disabled = !data.hasEarlier;
        $('[data-act=newer]').disabled = !data.offset;
        const metrics = [
            ['作答', number(stats.count), '次'],
            ['正確率', percent(stats.accuracy), ''],
            ['平均', stats.count ? stats.seconds : '—', '秒／題'],
            ['活躍', active, '天'],
            ['連續', streak, '天']
        ];
        const interval = data.offset ? `<span>${dateLabel(days[0].date, true)} – ${dateLabel(days.at(-1).date, true)}</span>` : '';
        $('.overview').innerHTML =
            interval +
            (subject !== null ? `<button data-act="clear">${escape(subject)} ${icon('close')}</button>` : '') +
            metrics.map(([label, value, unit]) => `<span>${label} <b>${value}</b>${unit}</span>`).join('');
        $('.chart').hidden = tab !== 0;
        $('.records').hidden = tab === 0;
        if (tab === 0) chart();
        else {
            groups = groupedRows(rows, tab === 2);
            records();
        }
        highlight(dayIndex);
    }

    el.onclick = (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        const d = b.dataset;
        if (d.day != null) {
            hover = null;
            selectDay(Number(d.day));
        } else if (d.tab != null || d.group != null || d.act === 'clear') {
            tab = Number(d.tab ?? 0);
            page = 0;
            subject = d.group == null ? null : groups[Number(d.group)].subject;
            render();
        } else if (d.act === 'prev' || d.act === 'next') {
            page += d.act === 'prev' ? -1 : 1;
            records();
        } else {
            const delta = d.act === 'older' ? 1 : -1;
            navigate(days.length, d.act === 'today' ? 0 : Math.max(0, data.offset + delta * days.length));
        }
    };
    $('select').onchange = (e) => navigate(Number(e.target.value), 0);

    return {
        highlight,
        show(next, index) {
            data = next;
            dayIndex = index;
            page = 0;
            render();
        },
        replay() {
            tab = page = 0;
            subject = null;
            render();
        }
    };
}
