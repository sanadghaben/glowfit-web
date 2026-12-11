// درج "منشورات المختص" بصفحة إدارة المستخدمين: إحصائيات، منشورات (إخفاء/إظهار/حذف)، إيقاف أو إرجاع التوثيق
(function () {
    const E = CM.esc;
    const POST = { live: ['ظاهر', '#ecfdf5', '#047857'], hidden: ['مخفي من الأدمن', '#f1f5f9', '#475569'], auto_hidden: ['مخفي تلقائياً (بلاغات)', '#fffbeb', '#b45309'], pending_review: ['مستني مراجعة', '#fffbeb', '#b45309'], rejected: ['مرفوض', '#fef2f2', '#be123c'] };
    let user = null;

    function shell() {
        if (document.getElementById('xd')) return;
        document.body.insertAdjacentHTML('beforeend', `<div class="xd-back" id="xd-back"></div>
            <aside class="xd" id="xd" dir="rtl"><div class="xd-head"><div><h3 id="xd-name"></h3><div id="xd-sub" style="font-size:12px;color:#64748b"></div></div>
            <button class="xd-x" id="xd-x" title="إغلاق">✕</button></div><div class="xd-body" id="xd-body"></div></aside>`);
        const close = () => { document.getElementById('xd').classList.remove('on'); document.getElementById('xd-back').classList.remove('on'); };
        document.getElementById('xd-x').onclick = close;
        document.getElementById('xd-back').onclick = close;
        document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    }

    async function open(userId) {
        shell();
        document.getElementById('xd').classList.add('on');
        document.getElementById('xd-back').classList.add('on');
        document.getElementById('xd-body').innerHTML = '<div class="xd-empty">جاري التحميل...</div>';
        try {
            const [rows, posts, stats] = await Promise.all([
                apiRequest(`/rest/v1/profiles?select=id,full_name,email,expert_type,expert_status,expert_strikes,expert_country,expert_verified_at&id=eq.${userId}`),
                CM.getPostsOf(userId),
                CM.expertStats(userId)
            ]);
            user = rows && rows[0];
            if (!user) throw new Error('not_found');
            render(posts || [], stats);
        } catch (e) {
            document.getElementById('xd-body').innerHTML = `<div class="xd-empty">${E(CM.errText(e))}</div>`;
        }
    }

    function render(posts, stats) {
        const t = CM.type(user.expert_type);
        const off = user.expert_status === 'suspended';
        document.getElementById('xd-name').textContent = user.full_name || user.email || '';
        document.getElementById('xd-sub').innerHTML = `<span class="xd-pill" style="background:${t.bg};color:${t.fg}">${E(t.label)}</span> `
            + (off ? '<span class="xd-pill" style="background:#fef2f2;color:#be123c">التوثيق موقوف</span>' : '<span class="xd-pill" style="background:#ecfdf5;color:#047857">موثّق</span>')
            + (user.expert_country ? ` · ${E(user.expert_country)}` : '');
        const live = posts.filter(p => p.status === 'live').length;
        document.getElementById('xd-body').innerHTML = `
            <div class="xd-stats">
                <div class="xd-stat"><b>${posts.length}</b><span>منشور</span></div>
                <div class="xd-stat"><b>${live}</b><span>ظاهر</span></div>
                <div class="xd-stat"><b>${stats.followers}</b><span>متابع</span></div>
                <div class="xd-stat"><b>${user.expert_strikes || 0}/3</b><span>تحذيرات</span></div>
            </div>
            <div class="xd-row">${off
                ? '<button class="xd-btn green big" id="xd-restore">↩ إرجاع التوثيق</button>'
                : '<button class="xd-btn red big" id="xd-suspend">⛔ إيقاف التوثيق</button>'}
                <span style="font-size:12px;color:#64748b;align-self:center">بلاغات على منشوراته: ${stats.reports}</span></div>
            <div class="xd-confirm" id="xd-confirm"><b>متأكد بدك توقف توثيق ${E(user.full_name || '')}؟</b>
                الشارة ومنشوراته بيختفوا من المجتمع وما بيقدر ينشر. بيوصله إشعار.
                <textarea id="xd-note" rows="2" placeholder="السبب (بيوصله مع الإشعار، اختياري)"></textarea>
                <div class="xd-row"><button class="xd-btn red" id="xd-yes">نعم، أوقف</button><button class="xd-btn" id="xd-no">تراجع</button></div></div>
            <div style="font-weight:800;font-size:15px">📝 منشوراته</div>
            ${posts.length ? posts.map(p => {
                const s = POST[p.status] || [p.status, '#f1f5f9', '#475569'];
                return `<div class="xd-post" data-id="${p.id}">
                    <div class="t">${E(p.title)}</div>
                    <div class="m">${E(CM.KINDS[p.kind] || p.kind)} · ${E(CM.timeAgo(p.created_at))} · ❤ ${p.likes_count || 0} · 🔖 ${p.saves_count || 0} · 🚩 ${p.reports_count || 0}
                        <span class="xd-pill" style="background:${s[1]};color:${s[2]}">${s[0]}</span></div>
                    ${p.body ? `<div class="b">${E(p.body)}</div>` : ''}
                    ${p.image_url ? `<img class="img" src="${E(p.image_url)}" alt="" onerror="this.remove()">` : ''}
                    ${p.video_url ? `<a class="vid" href="${E(p.video_url)}" target="_blank" rel="noopener">🎬 فتح الفيديو: ${E(p.video_url)}</a>` : ''}
                    ${p.review_note ? `<div class="m">سبب الرفض: ${E(p.review_note)}</div>` : ''}
                    <div class="xd-row">
                        ${p.status === 'live' ? '<button class="xd-btn" data-act="hidden">🙈 إخفاء</button>'
                          : ['hidden', 'auto_hidden'].includes(p.status) ? '<button class="xd-btn green" data-act="live">👁 إظهار</button>'
                          : p.status === 'pending_review' ? '<a class="xd-btn" style="display:inline-flex;align-items:center;text-decoration:none;color:inherit" href="Pending_Posts.html">راجعه</a>' : ''}
                        <button class="xd-btn red" data-act="deleted">🗑 حذف</button>
                    </div></div>`;
            }).join('') : '<div class="xd-empty">لسا ما نشر إشي</div>'}`;

        const body = document.getElementById('xd-body');
        body.querySelectorAll('[data-act]').forEach(b => b.onclick = async () => {
            const card = b.closest('.xd-post'), act = b.dataset.act;
            if (act === 'deleted' && b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'متأكد؟ اضغط كمان مرة'; return; }
            card.querySelectorAll('button').forEach(x => x.disabled = true);
            try { await CM.setPostStatus(card.dataset.id, act); open(user.id); }
            catch (e) { alert(CM.errText(e)); card.querySelectorAll('button').forEach(x => x.disabled = false); }
        });
        const setStatus = async (active, note) => {
            body.querySelectorAll('.xd-btn').forEach(x => x.disabled = true);
            try { await CM.setExpertStatus(user.id, active, note); await open(user.id); if (window.loadUsers) loadUsers(typeof currentPage !== 'undefined' ? currentPage : 1); }
            catch (e) { alert(CM.errText(e)); body.querySelectorAll('.xd-btn').forEach(x => x.disabled = false); }
        };
        if (off) document.getElementById('xd-restore').onclick = () => setStatus(true, null);
        else {
            document.getElementById('xd-suspend').onclick = () => document.getElementById('xd-confirm').classList.add('on');
            document.getElementById('xd-no').onclick = () => document.getElementById('xd-confirm').classList.remove('on');
            document.getElementById('xd-yes').onclick = () => setStatus(false, document.getElementById('xd-note').value.trim());
        }
    }

    window.openExpertDrawer = open;
})();
