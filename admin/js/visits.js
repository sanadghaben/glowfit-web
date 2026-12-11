// زيارات صفحة الهبوط: أرقام بفترات ثابتة + مقارنة + رسم 30 يوم + مصادر الزيارات
(function () {
    const DAY = 86400000;
    const fmt = n => Number(n).toLocaleString('ar-u-nu-latn');
    const startOfDay = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
    const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

    // كل الزيارات من سنة لهلأ (بدفعات 1000)
    async function fetchRows(since) {
        const out = [];
        for (let off = 0; off < 50000; off += 1000) {
            const rows = await apiRequest(`/rest/v1/page_views?select=created_at,referrer&created_at=gte.${since.toISOString()}&order=created_at.asc&limit=1000&offset=${off}`);
            out.push(...(rows || []));
            if (!rows || rows.length < 1000) break;
        }
        return out;
    }

    function source(ref) {
        if (!ref) return 'مباشر';
        let h = '';
        try { h = new URL(ref).hostname.replace(/^www\.|^m\.|^l\./, ''); } catch (e) { return 'غير ذلك'; }
        if (/glowfit/.test(h) || h === location.hostname) return 'مباشر';
        if (/instagram/.test(h)) return 'إنستغرام';
        if (/tiktok/.test(h)) return 'تيك توك';
        if (/google\./.test(h)) return 'جوجل';
        if (/facebook|fb\./.test(h)) return 'فيسبوك';
        if (/t\.co$|twitter|x\.com/.test(h)) return 'إكس (تويتر)';
        if (/whatsapp|wa\.me/.test(h)) return 'واتساب';
        if (/youtube|youtu\.be/.test(h)) return 'يوتيوب';
        if (/snapchat/.test(h)) return 'سناب شات';
        if (/apple\.com|apps\.apple/.test(h)) return 'App Store';
        if (/bing|duckduckgo|yahoo/.test(h)) return 'محركات بحث ثانية';
        return h;
    }

    function delta(cur, prev) {
        if (!prev && !cur) return '<span class="vz-d vz-flat">— بدون تغيير</span>';
        if (!prev) return '<span class="vz-d vz-up">⬆️ جديد</span>';
        const p = Math.round((cur - prev) / prev * 100);
        if (p === 0) return '<span class="vz-d vz-flat">= نفس الشي</span>';
        return `<span class="vz-d ${p > 0 ? 'vz-up' : 'vz-down'}">${p > 0 ? '⬆️' : '⬇️'} ${Math.abs(p)}%</span>`;
    }

    async function load() {
        const box = document.getElementById('vz');
        if (!box) return;
        const now = new Date(), today = startOfDay(now);
        let rows, total;
        try {
            [rows, total] = await Promise.all([
                fetchRows(addDays(today, -365)),
                getCount('/rest/v1/page_views').then(r => r[0].count)
            ]);
        } catch (e) { box.querySelector('.vz-body').innerHTML = '<p class="vz-err">تعذّر تحميل الزيارات</p>'; return; }
        const ts = rows.map(r => new Date(r.created_at).getTime());
        const count = (from, to) => ts.filter(t => t >= from.getTime() && t < to.getTime()).length;
        const tomorrow = addDays(today, 1);
        const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
        const prevMonthStart = new Date(today.getFullYear(), today.getMonth() - 1, 1);
        // نفس عدد الأيام من الشهر الماضي (لو اليوم 6 بنقارن بـ 1-6 من الشهر الماضي)
        const prevMonthSame = new Date(Math.min(addDays(prevMonthStart, today.getDate()).getTime(), monthStart.getTime()));

        const P = [
            ['اليوم', count(today, tomorrow), count(addDays(today, -1), today), 'مقابل أمس'],
            ['أمس', count(addDays(today, -1), today), count(addDays(today, -2), addDays(today, -1)), 'مقابل اليوم اللي قبله'],
            ['آخر 7 أيام', count(addDays(tomorrow, -7), tomorrow), count(addDays(tomorrow, -14), addDays(tomorrow, -7)), 'مقابل الـ 7 اللي قبلهم'],
            ['هالشهر', count(monthStart, tomorrow), count(prevMonthStart, prevMonthSame), 'مقابل نفس الأيام من الشهر الماضي'],
            ['آخر 3 شهور', count(addDays(tomorrow, -90), tomorrow), count(addDays(tomorrow, -180), addDays(tomorrow, -90)), 'مقابل الـ 3 شهور اللي قبلهم'],
            ['آخر 6 شهور', count(addDays(tomorrow, -180), tomorrow), count(addDays(tomorrow, -360), addDays(tomorrow, -180)), 'مقابل الـ 6 شهور اللي قبلهم']
        ];
        const tiles = P.map(([label, cur, prev, vs]) => `<div class="vz-tile"><span class="vz-l">${label}</span><b>${fmt(cur)}</b>
            ${delta(cur, prev)}<span class="vz-vs">${vs}: ${fmt(prev)}</span></div>`).join('')
            + `<div class="vz-tile vz-total"><span class="vz-l">الإجمالي من البداية</span><b>${fmt(total)}</b><span class="vz-vs">كل الزيارات المسجلة</span></div>`;

        // آخر 30 يوم
        const days = [];
        for (let i = 29; i >= 0; i--) { const d = addDays(today, -i); days.push({ d, n: count(d, addDays(d, 1)) }); }
        const max = Math.max(1, ...days.map(x => x.n));
        const bars = days.map(x => `<div class="vz-bar" title="${x.d.toLocaleDateString('ar-SA-u-nu-latn', { day: 'numeric', month: 'short' })}: ${x.n}">
            <span class="vz-n">${x.n || ''}</span><i style="height:${Math.max(2, x.n / max * 100)}%"></i></div>`).join('');
        const lbl = d => d.toLocaleDateString('ar-SA-u-nu-latn', { day: 'numeric', month: 'short' });

        // المصادر: آخر 30 يوم
        const from30 = addDays(tomorrow, -30).getTime();
        const src = {};
        rows.forEach((r, i) => { if (ts[i] >= from30) { const s = source(r.referrer); src[s] = (src[s] || 0) + 1; } });
        const srcArr = Object.entries(src).sort((a, b) => b[1] - a[1]);
        const srcSum = srcArr.reduce((n, x) => n + x[1], 0) || 1;
        const srcHtml = srcArr.length ? srcArr.slice(0, 8).map(([k, n]) => `<div class="vz-src"><span>${CM ? CM.esc(k) : k}</span>
            <div class="vz-track"><i style="width:${n / srcSum * 100}%"></i></div><b>${fmt(n)}</b></div>`).join('') : '<p class="vz-err">ما في زيارات بآخر 30 يوم</p>';

        box.querySelector('.vz-body').innerHTML = `<div class="vz-tiles">${tiles}</div>
            <div class="vz-row">
                <div class="vz-chart"><div class="vz-h">آخر 30 يوم، يوم بيوم</div><div class="vz-bars">${bars}</div>
                    <div class="vz-axis"><span>${lbl(days[0].d)}</span><span>اليوم</span></div></div>
                <div class="vz-sources"><div class="vz-h">من وين إجت الزيارات (آخر 30 يوم)</div>${srcHtml}</div>
            </div>`;

        // الكرت الصغير فوق: زيارات اليوم مع المقارنة بأمس
        const small = document.getElementById('page-views-count');
        if (small) small.innerText = fmt(P[0][1]);
        // مصادر زيارات اليوم تحت الرقم الصغير
        if (small) {
            const tSrc = {};
            rows.forEach((r, i) => { if (ts[i] >= today.getTime()) { const k = source(r.referrer); tSrc[k] = (tSrc[k] || 0) + 1; } });
            const line = Object.entries(tSrc).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${fmt(n)}`).join(' · ');
            let el = document.getElementById('page-views-sources');
            if (!el) {
                el = document.createElement('span');
                el.id = 'page-views-sources';
                el.style.cssText = 'display:block;font-size:12px;color:#7e22ce;font-weight:700;margin-top:4px;line-height:1.6';
                small.parentElement.appendChild(el);
            }
            el.textContent = line ? 'من: ' + line : 'ما في زيارات لليوم';
        }
        const badge = document.getElementById('page-views-change');
        if (badge) { const [, c, p] = P[0]; badge.textContent = c >= p ? `⬆️ أمس ${fmt(p)}` : `⬇️ أمس ${fmt(p)}`; badge.className = 'stat-change ' + (c >= p ? 'change-up' : 'change-down'); }
    }
    window.loadVisits = load;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load); else load();
})();
