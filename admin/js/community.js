// =============================================
// GlowFit Admin - المجتمع (المختصين، المنشورات، البلاغات، المحادثات)
// بيعتمد على api.js (apiRequest, getCount, SUPABASE_URL, SUPABASE_ANON_KEY)
// =============================================

const CM = {
    // عرض آمن لأي نص جاي من المستخدمين
    esc(v) {
        return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    },

    timeAgo(dateStr) {
        if (!dateStr) return '';
        const mins = Math.max(0, Math.floor((Date.now() - new Date(dateStr).getTime()) / 60000));
        if (mins < 1) return 'هلأ';
        if (mins < 60) return `قبل ${mins} دقيقة`;
        const hrs = Math.floor(mins / 60);
        if (hrs < 24) return `قبل ${hrs} ساعة`;
        const days = Math.floor(hrs / 24);
        if (days < 30) return `قبل ${days} يوم`;
        return new Date(dateStr).toLocaleDateString('ar-SA-u-nu-latn');
    },

    clock(dateStr) {
        const d = new Date(dateStr);
        const today = new Date();
        if (d.toDateString() === today.toDateString()) {
            return d.toLocaleTimeString('ar-SA-u-nu-latn', { hour: 'numeric', minute: '2-digit' });
        }
        return d.toLocaleDateString('ar-SA-u-nu-latn', { day: 'numeric', month: 'short' });
    },

    initial(name) { return (String(name || '؟').trim().replace(/^د\.\s*/, '') || '؟').charAt(0); },

    // الشارات: طبيبة جلدية (أزرق)، أخصائية تجميل (وردي)، صيدلانية (أخضر)
    TYPES: {
        derm:   { label: 'طبيبة جلدية',   short: '🩺 جلدية',  badge: 'طبيبة جلدية موثّقة',   bg: '#eff6ff', fg: '#2563eb' },
        beauty: { label: 'أخصائية تجميل', short: '💄 تجميل',  badge: 'أخصائية تجميل موثّقة', bg: '#fdf2f8', fg: '#db2777' },
        pharm:  { label: 'صيدلانية',      short: '💊 صيدلانية', badge: 'صيدلانية موثّقة',      bg: '#ecfdf5', fg: '#059669' },
        other:  { label: 'غير ذلك',       short: 'غير ذلك',   badge: 'ما في شارة مناسبة',    bg: '#fef2f2', fg: '#e11d48' },
        user:   { label: 'مستخدم عادي',   short: 'مستخدم',    badge: '',                     bg: '#f1f5f9', fg: '#475569' }
    },
    type(t) { return CM.TYPES[t] || CM.TYPES.user; },

    KINDS: { tip: 'نصيحة', article: 'مقال', video: 'فيديو' },
    REASONS: { selling: 'بيع أو ترويج', wrong_medical: 'معلومة طبية غلط', offensive: 'محتوى مسيء', other: 'غير ذلك' },

    // ترجمة أخطاء الخادم لجمل مفهومة
    errText(e) {
        const m = String(e && e.message || e || '');
        const map = {
            not_pending: 'هاد الطلب انحسم قبل.',
            not_found: 'ما لقيناه، يمكن انحذف.',
            no_badge_for_other: 'ما في شارة لنوع "غير ذلك"، فما بنقدر نوثّقه. ارفضه مع السبب.',
            reason_required: 'لازم تكتب سبب الرفض.',
            forbidden: 'حسابك ما عنده صلاحية لهالإشي.',
            bad_action: 'إجراء مش معروف.'
        };
        for (const k in map) if (m.includes(k)) return map[k];
        return 'صار خطأ: ' + m;
    },

    async rpc(name, args) {
        return await apiRequest(`/rest/v1/rpc/${name}`, { method: 'POST', body: JSON.stringify(args || {}) });
    },

    async count(endpoint) {
        const r = await getCount(endpoint).catch(() => [{ count: 0 }]);
        return r?.[0]?.count ?? 0;
    },

    // --- طلبات التوثيق ---
    async getApplications(status) {
        const filter = status ? `&status=eq.${status}` : '';
        const order = status === 'pending' ? 'created_at.asc' : 'created_at.desc';
        return await apiRequest(`/rest/v1/expert_applications?select=*,profiles!expert_applications_user_id_fkey(email,avatar_url)${filter}&order=${order}&limit=100`);
    },

    async decideApplication(id, approve, reason) {
        return await CM.rpc('admin_decide_application', { p_app: id, p_approve: approve, p_reason: reason || null });
    },

    // رابط مؤقت (10 دقايق) لوثيقة بالمخزن الخاص
    async signedDocUrl(path) {
        await ensureFreshToken();
        const token = localStorage.getItem('admin_token');
        const res = await fetch(`${SUPABASE_URL}/storage/v1/object/sign/expert-docs/${path.split('/').map(encodeURIComponent).join('/')}`, {
            method: 'POST',
            headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ expiresIn: 600 })
        });
        if (!res.ok) throw new Error('doc_not_found');
        const data = await res.json();
        return `${SUPABASE_URL}/storage/v1${data.signedURL}`;
    },

    // بعد القرار: نحذف الوثائق من المخزن ونعلّم الطلب
    async deleteDocs(app) {
        const paths = [app.certificate_path, app.license_path].filter(Boolean);
        if (paths.length) {
            await ensureFreshToken();
            const token = localStorage.getItem('admin_token');
            await fetch(`${SUPABASE_URL}/storage/v1/object/expert-docs`, {
                method: 'DELETE',
                headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ prefixes: paths })
            }).catch(() => {});
        }
        await CM.rpc('admin_mark_docs_deleted', { p_app: app.id });
    },

    // --- صور المختصين الجديدة ---
    async getPendingAvatars() {
        return await apiRequest(`/rest/v1/profiles?select=id,full_name,email,avatar_url,pending_avatar_url,expert_type&pending_avatar_url=not.is.null&order=created_at.desc`);
    },
    async decideAvatar(userId, approve) {
        return await CM.rpc('admin_decide_avatar', { p_user: userId, p_approve: approve });
    },

    // --- البلاغات ---
    async getReports(status) {
        const filter = status === 'open' ? '&status=eq.open' : '&status=neq.open';
        return await apiRequest(`/rest/v1/post_reports?select=*,community_posts!inner(id,title,body,kind,status,video_url,image_url,reports_count,created_at,author_id,profiles!community_posts_author_id_fkey(full_name,expert_type,expert_strikes,expert_status))${filter}&order=created_at.desc&limit=300`);
    },
    async resolveReport(postId, action, note) {
        return await CM.rpc('admin_resolve_report', { p_post: postId, p_action: action, p_note: note || null });
    },
    // بلاغات على الحساب نفسه (مش على منشور)
    async closeAccountReports(expertId, status) {
        const me = JSON.parse(localStorage.getItem('admin_user') || '{}');
        return await apiRequest(`/rest/v1/post_reports?expert_id=eq.${expertId}&post_id=is.null&status=eq.open`, {
            method: 'PATCH', headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({ status, resolved_by: me.id || null, resolved_at: new Date().toISOString() })
        });
    },
    async getAccountReports(status) {
        const filter = status === 'open' ? '&status=eq.open' : '&status=neq.open';
        return await apiRequest(`/rest/v1/post_reports?select=*,expert:profiles!post_reports_expert_id_fkey(id,full_name,avatar_url,expert_type,expert_strikes,expert_status)&post_id=is.null${filter}&order=created_at.desc&limit=300`);
    },
    async setExpertStatus(userId, active, note) {
        return await CM.rpc('admin_set_expert_status', { p_user: userId, p_active: active, p_note: note || null });
    },

    // --- منشورات للمراجعة (أول 3 منشورات لكل مختص) ---
    REVIEW_REASONS: { promo: 'ترويج أو كود خصم', wrong_info: 'معلومة غير دقيقة', cure_claim: 'وعد علاج أو تشخيص', unclear: 'غير واضح' },
    async getPendingPosts() {
        return await apiRequest(`/rest/v1/community_posts?select=*,profiles!community_posts_author_id_fkey(full_name,avatar_url,expert_type,expert_status)&status=eq.pending_review&order=created_at.asc&limit=200`);
    },
    // كم منشور انقبل/انرفض لكل مختص (عشان "المنشور 2 من 3")
    async reviewHistory(authorIds) {
        if (!authorIds.length) return {};
        const rows = await apiRequest(`/rest/v1/community_posts?select=author_id,approved_at,status&author_id=in.(${authorIds.join(',')})&or=(approved_at.not.is.null,status.eq.rejected)`).catch(() => []);
        const h = {};
        for (const r of rows || []) {
            const x = h[r.author_id] || (h[r.author_id] = { approved: 0, rejected: 0 });
            if (r.approved_at) x.approved++; else x.rejected++;
        }
        return h;
    },
    async reviewPost(postId, approve, reason, note) {
        return await CM.rpc('admin_review_post', { p_post: postId, p_approve: approve, p_reason: reason || null, p_note: note || null });
    },

    // --- منشورات المختص ---
    async getPostsOf(authorId) {
        return await apiRequest(`/rest/v1/community_posts?select=*&author_id=eq.${authorId}&status=neq.deleted&order=created_at.desc`);
    },
    async setPostStatus(postId, status) {
        return await apiRequest(`/rest/v1/community_posts?id=eq.${postId}`, {
            method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status })
        });
    },
    async expertStats(userId) {
        const [followers, reports] = await Promise.all([
            CM.count(`/rest/v1/expert_follows?expert_id=eq.${userId}`),
            apiRequest(`/rest/v1/community_posts?select=reports_count&author_id=eq.${userId}`).catch(() => [])
        ]);
        return { followers, reports: (reports || []).reduce((n, p) => n + (p.reports_count || 0), 0) };
    },

    // --- المحادثات ---
    async getThreads() {
        return await apiRequest(`/rest/v1/support_threads?select=*,profiles(full_name,email,avatar_url,expert_type,expert_status,expert_country,skin_type)&order=last_message_at.desc&limit=200`);
    },
    async getMessages(threadId) {
        return await apiRequest(`/rest/v1/support_messages?select=*&thread_id=eq.${threadId}&order=created_at.asc&limit=500`);
    },
    async sendMessage(threadId, body) {
        const me = JSON.parse(localStorage.getItem('admin_user') || '{}');
        return await apiRequest('/rest/v1/support_messages', {
            method: 'POST', headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({ thread_id: threadId, sender_id: me.id, from_admin: true, body })
        });
    },
    async markRead(threadId) {
        return await CM.rpc('support_mark_read', { p_thread: threadId }).catch(() => null);
    },

    // --- عدّادات القائمة والملخص ---
    async counts() {
        const [pendingApps, openReports, pendingAvatars, unreadChats, experts, livePosts, pendingPosts] = await Promise.all([
            CM.count('/rest/v1/expert_applications?status=eq.pending'),
            CM.count('/rest/v1/post_reports?status=eq.open'),
            CM.count('/rest/v1/profiles?pending_avatar_url=not.is.null'),
            CM.count('/rest/v1/support_threads?unread_admin=gt.0'),
            CM.count('/rest/v1/profiles?expert_status=eq.active'),
            CM.count('/rest/v1/community_posts?status=eq.live'),
            CM.count('/rest/v1/community_posts?status=eq.pending_review')
        ]);
        return { pendingApps, openReports, pendingAvatars, unreadChats, experts, livePosts, pendingPosts };
    }
};

// --- روابط المجتمع بالقائمة الجانبية + عدّادات حمرا (بتنضاف لحالها بكل صفحة) ---
CM.decorateNav = async function () {
    const menu = document.querySelector('.nav-menu');
    if (!menu) return;
    if (!document.getElementById('cm-nav-style')) {
        const st = document.createElement('style');
        st.id = 'cm-nav-style';
        st.textContent = '.sidebar{overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.2) transparent}.sidebar>*,.sidebar .nav-item{flex-shrink:0}.cm-badge{margin-inline-start:auto;background:#ec4899;color:#fff;border-radius:999px;font-size:11px;font-weight:800;min-width:20px;height:20px;padding:0 6px;display:none;align-items:center;justify-content:center}.cm-badge.on{display:inline-flex}';
        document.head.appendChild(st);
    }
    const page = location.pathname.split('/').pop();
    const links = [
        ['Expert_Requests.html', '🌸 طلبات التوثيق', 'apps'],
        ['Pending_Posts.html', '📝 منشورات للمراجعة', 'pending'],
        ['Community_Reports.html', '🚩 بلاغات المجتمع', 'reports']
    ];
    const support = [...menu.querySelectorAll('a.nav-item')].find(a => a.textContent.includes('المحادثات والدعم'));
    let after = support || menu.lastElementChild;
    for (const [href, label, key] of links) {
        let a = menu.querySelector(`a[href="${href}"]`);
        if (!a) {
            a = document.createElement('a');
            a.href = href; a.className = 'nav-item' + (page === href ? ' active' : '');
            a.textContent = label;
            after.insertAdjacentElement('afterend', a);
        }
        if (!a.querySelector('.cm-badge')) a.insertAdjacentHTML('beforeend', `<span class="cm-badge" data-cm="${key}"></span>`);
        after = a;
    }
    if (support && !support.querySelector('.cm-badge')) support.insertAdjacentHTML('beforeend', '<span class="cm-badge" data-cm="chats"></span>');
    try {
        const c = await CM.counts();
        CM.lastCounts = c;
        const set = (key, n) => document.querySelectorAll(`.cm-badge[data-cm="${key}"]`).forEach(b => { b.textContent = n; b.classList.toggle('on', n > 0); });
        set('apps', c.pendingApps + c.pendingAvatars);
        set('reports', c.openReports);
        set('pending', c.pendingPosts);
        set('chats', c.unreadChats);
        document.dispatchEvent(new CustomEvent('cm-counts', { detail: c }));
    } catch (e) { /* الجداول لسا مش موجودة: ما في عدّادات */ }
};

window.CM = CM;
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => CM.decorateNav());
else CM.decorateNav();
