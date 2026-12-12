import { CONFIG } from '../config.js';
import { currentModal, openModal, closeModal, lockPointer, unlockPointer } from './uiState.js';
import {
    SUS_ITEMS, KOS_ITEMS, SCALE, ROLES, susScore, interpret, summarize, toCSV, fromCSV, mergeResponses, validateResponse, newId,
} from '../eval/sus.js';
import { saveTextFile } from './ownerPanel.js';

// Step 4 (F4): kuesioner "Beri Penilaian" (SUS 10 butir + 3 butir kos + peran + komentar) dan rekap di Mode Pemilik.
// Respons disimpan di localStorage (CONFIG.SUS.STORAGE_KEY) di perangkat responden; pemilik menggabungkan CSV dari
// beberapa perangkat lewat tab "Penilaian". Teks butir Indonesia = placeholder sampai diisi dari Sharfina & Santoso (2016).

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (x, d = 1) => (x === null || x === undefined || Number.isNaN(x) ? '-' : x.toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d }));
// skor SUS individu selalu kelipatan 2,5: "75" / "72,5"
const fmtScore = (x) => (x === null || x === undefined ? '-' : Number.isInteger(x) ? String(x) : fmt(x, 1));

export function loadResponses(key = CONFIG.SUS.STORAGE_KEY) {
    try {
        const a = JSON.parse(localStorage.getItem(key) || '[]');
        return Array.isArray(a) ? a.filter((r) => !validateResponse(r).length) : [];
    } catch (e) { return []; }
}
function saveResponses(list, key = CONFIG.SUS.STORAGE_KEY) {
    try {
        if (list.length) localStorage.setItem(key, JSON.stringify(list)); else localStorage.removeItem(key);
        return true;
    } catch (e) { return false; }
}

export function createSusForm({ menus, ownerPanel = null, testMode = false }) {
    let responses = loadResponses();
    let open = false, prev = null, fromPlay = false, reason = null;
    const st = { submitted: 0, lastScore: null, saveOk: true };

    const el = document.createElement('div');
    el.id = 'sus-panel';
    el.hidden = true;
    document.body.appendChild(el);

    const likertRow = (name, n, text, sub) => `
        <fieldset class="sus-item" data-item="${name}">
            <legend><b>${n}.</b> ${esc(text)}${sub ? `<small>${esc(sub)}</small>` : ''}</legend>
            <div class="sus-scale">${SCALE.map((s) => `<label title="${esc(s.label)}"><input type="radio" name="${name}" value="${s.v}"><span>${s.v}</span></label>`).join('')}</div>
        </fieldset>`;

    function renderForm() {
        el.innerHTML = `
            <div class="sus-card" role="dialog" aria-label="Beri Penilaian">
                <div class="rc-head"><span class="rm-title">Beri Penilaian</span>
                    <button type="button" class="rc-x" data-sus="close" title="Tutup (Esc)">×</button></div>
                ${reason === 'tur' ? '<p class="sus-intro"><b>Tur sinematik selesai.</b> Bantu kami dengan mengisi penilaian singkat ini (±2 menit).</p>' : ''}
                <p class="sus-intro">Nilai pernyataan berikut tentang <b>tur virtual kos ini</b>: 1 = sangat tidak setuju, 5 = sangat setuju.
                    Jawaban anonim dan tersimpan di perangkat ini.</p>
                <form data-sus="form" novalidate>
                    <div class="sus-legend"><span>1 Sangat tidak setuju</span><span>5 Sangat setuju</span></div>
                    <div class="sus-sec">Bagian A — System Usability Scale (SUS)</div>
                    ${SUS_ITEMS.map((it) => likertRow(it.id, it.n, it.id_text, `Teks asli (Brooke 1996): ${it.en}`)).join('')}
                    <div class="sus-sec">Bagian B — Tentang kos (tidak dihitung dalam skor SUS, boleh dikosongkan)</div>
                    ${KOS_ITEMS.map((it, i) => likertRow(it.id, `B${i + 1}`, it.text)).join('')}
                    <label class="sus-field">Saya adalah
                        <select name="role"><option value="">— pilih —</option>${ROLES.map((r) => `<option value="${r.v}">${esc(r.label)}</option>`).join('')}</select></label>
                    <label class="sus-field">Komentar / saran (opsional)<textarea name="comment" rows="3" maxlength="1000"></textarea></label>
                    <div class="op-msg" data-sus="msg"></div>
                    <div class="op-actions"><button type="button" data-sus="close">Batal</button><button type="submit" class="primary">Kirim penilaian</button></div>
                </form>
            </div>`;
    }
    function renderThanks(score) {
        const it = interpret(score);
        el.innerHTML = `
            <div class="sus-card" role="dialog" aria-label="Terima kasih">
                <div class="rc-head"><span class="rm-title">Terima kasih!</span>
                    <button type="button" class="rc-x" data-sus="close" title="Tutup (Esc)">×</button></div>
                <p>Skor SUS dari jawaban Anda: <b class="sus-score">${fmtScore(score)}</b> dari 100, ${esc(it.label)}.</p>
                <p class="sus-note">Skor SUS bukan persentase. Rata-rata berbagai studi ±68.</p>
                ${st.saveOk ? '' : '<p class="op-msg err">Penyimpanan perangkat penuh/diblokir: jawaban hanya tersimpan selama halaman ini terbuka.</p>'}
                <div class="op-actions"><button type="button" data-sus="again">Isi lagi (responden berikutnya)</button><button type="button" data-sus="close" class="primary">Tutup</button></div>
            </div>`;
    }

    function show({ reason: r = null } = {}) {
        if (open) return;
        reason = r;
        prev = currentModal();
        fromPlay = menus.mode === 'play' && !menus.screen;
        if (menus.mode === 'play') unlockPointer();
        open = true;
        openModal('sus');
        renderForm();
        el.hidden = false;
        el.scrollTop = 0;
    }
    function hide({ restore = true } = {}) {
        if (!open) return;
        open = false;
        el.hidden = true;
        closeModal('sus');
        if (restore && prev) openModal(prev);
        if (restore && fromPlay && !testMode && menus.mode === 'play' && !menus.screen && !currentModal()) lockPointer();
        prev = null;
    }

    // baca form → respons; daftar butir yang belum dijawab
    function readForm(f) {
        const val = (name) => { const c = f.querySelector(`input[name="${name}"]:checked`); return c ? Number(c.value) : null; };
        const sus = SUS_ITEMS.map((it) => val(it.id));
        const kos = KOS_ITEMS.map((it) => val(it.id));
        const missing = SUS_ITEMS.filter((it, i) => sus[i] === null).map((it) => it.n);
        return {
            r: { id: newId(), at: new Date().toISOString(), role: f.elements.role.value, sus, kos, comment: f.elements.comment.value.trim() },
            missing,
        };
    }
    function submit() {
        const f = el.querySelector('[data-sus="form"]');
        const { r, missing } = readForm(f);
        const msg = el.querySelector('[data-sus="msg"]');
        for (const fs of f.querySelectorAll('.sus-item')) fs.classList.remove('miss');
        const errs = [];
        if (missing.length) {
            errs.push(`Butir ${missing.join(', ')} belum dijawab.`);
            for (const n of missing) f.querySelector(`[data-item="sus${n}"]`).classList.add('miss');
        }
        if (!r.role) errs.push('Pilih "Saya adalah".');
        if (errs.length) {
            msg.textContent = errs.join(' '); msg.className = 'op-msg err';
            const first = f.querySelector('.sus-item.miss') || f.elements.role;
            if (first && first.scrollIntoView) first.scrollIntoView({ block: 'center' });
            return null;
        }
        responses = [...responses, r];
        st.saveOk = saveResponses(responses);
        st.submitted++;
        st.lastScore = susScore(r.sus);
        renderThanks(st.lastScore);
        el.scrollTop = 0;
        return r;
    }

    el.addEventListener('click', (e) => {
        if (e.target === el) { hide(); return; }
        const b = e.target.closest('button[data-sus]');
        if (!b) return;
        if (b.dataset.sus === 'close') hide();
        else if (b.dataset.sus === 'again') { reason = null; renderForm(); el.scrollTop = 0; }
    });
    el.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
    window.addEventListener('keydown', (e) => {
        if (e.code === 'Escape' && open && currentModal() === 'sus') { hide(); e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
    menus.onSus = () => show();

    // ---------------------------------------------------------------- rekap di Mode Pemilik
    let clearArmedUntil = 0;
    function renderRecap(pane) {
        const s = summarize(responses);
        const roleLabel = (v) => (ROLES.find((r) => r.v === v) || { label: v }).label;
        pane.innerHTML = `
            <div class="sus-recap">
                ${s.n ? `
                <div class="sus-kpi">
                    <div><span>Responden</span><b>${s.n}</b></div>
                    <div><span>Rata-rata SUS</span><b>${fmt(s.mean)}</b></div>
                    <div><span>SD</span><b>${fmt(s.sd)}</b></div>
                    <div><span>Min–maks</span><b>${fmtScore(s.min)}–${fmtScore(s.max)}</b></div>
                </div>
                <p class="sus-interp sus-${s.interpretation.key}">Rata-rata ${fmt(s.mean)}: ${esc(s.interpretation.label)}. Patokan: rata-rata ±68; &lt; 50 perlu perbaikan besar.${s.n < 5 ? ` <b>n = ${s.n}: terlalu sedikit untuk kesimpulan.</b>` : ''}</p>
                <table class="sus-table"><thead><tr><th>Butir</th><th>Rata-rata jawaban (1–5)</th><th>Kontribusi skor (0–4)</th></tr></thead><tbody>
                    ${s.perItem.map((it) => `<tr><td>${it.n}. <small>${esc(SUS_ITEMS[it.n - 1].en)}</small></td><td>${fmt(it.mean, 2)}</td><td>${fmt(it.contribution, 2)}</td></tr>`).join('')}
                    ${s.perKos.map((it, i) => `<tr class="sus-kos"><td>B${i + 1}. <small>${esc(KOS_ITEMS[i].text)}</small></td><td>${fmt(it.mean, 2)} <small>(n=${it.n})</small></td><td>—</td></tr>`).join('')}
                </tbody></table>
                <p class="sus-roles">Peran: ${ROLES.map((r) => `${esc(r.label)} ${s.byRole[r.v]}`).join(' · ')}</p>
                ${s.comments.length ? `<details><summary>Komentar (${s.comments.length})</summary><ul>${s.comments.map((c) => `<li><b>${esc(roleLabel(c.role))}:</b> ${esc(c.text)}</li>`).join('')}</ul></details>` : ''}
                ` : '<p>Belum ada penilaian di perangkat ini. Impor CSV dari perangkat lain, atau minta responden mengisi lewat menu <b>Beri Penilaian</b>.</p>'}
                <div class="op-actions">
                    <label class="op-file">Impor CSV… <input type="file" accept=".csv,text/csv" multiple data-sus="import"></label>
                    <button type="button" data-sus="export" ${s.n ? '' : 'disabled'} class="primary">Ekspor CSV</button>
                    <button type="button" data-sus="clear" ${s.n ? '' : 'disabled'} class="danger">Hapus semua penilaian</button>
                </div>
                <div class="op-msg" data-sus="recapmsg"></div>
            </div>`;
    }
    function recapMsg(pane, text, cls, html = false) {
        const m = pane.querySelector('[data-sus="recapmsg"]');
        if (!m) return;
        if (html) m.innerHTML = text; else m.textContent = text;
        m.className = `op-msg ${cls}`;
    }
    function exportCsv() {
        const text = '﻿' + toCSV(responses);
        api.save('penilaian_sus.csv', text, 'text/csv;charset=utf-8');
        return text;
    }
    async function importCsvFiles(files, pane) {
        let added = 0, dup = 0;
        const errors = [];
        for (const f of files) {
            const { responses: rs, errors: es } = fromCSV(await f.text());
            errors.push(...es.map((x) => `${f.name}: ${x}`));
            const m = mergeResponses(responses, rs);
            responses = m.merged; added += m.added; dup += m.duplicates;
        }
        st.saveOk = saveResponses(responses);
        const res = { added, duplicates: dup, errors };
        if (pane) {
            renderRecap(pane);
            recapMsg(pane, `${added} respons ditambahkan${dup ? `, ${dup} duplikat dilewati` : ''}.` +
                (errors.length ? `<ul>${errors.slice(0, 6).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>${errors.length > 6 ? `…dan ${errors.length - 6} lagi` : ''}` : ''),
            errors.length ? 'err' : 'ok', true);
        }
        return res;
    }
    function clearClick(pane) {
        const now = performance.now();
        const b = pane.querySelector('[data-sus="clear"]');
        if (now > clearArmedUntil) {
            clearArmedUntil = now + CONFIG.ADMIN.RESET_CONFIRM_MS;
            b.textContent = 'Yakin? Klik lagi untuk menghapus';
            return false;
        }
        clearArmedUntil = 0;
        responses = [];
        st.saveOk = saveResponses(responses);
        renderRecap(pane);
        recapMsg(pane, 'Semua penilaian di perangkat ini dihapus.', 'ok');
        return true;
    }
    const api = { save: saveTextFile };
    if (ownerPanel) {
        ownerPanel.addTab({
            key: 'penilaian', label: 'Penilaian',
            render(pane) {
                renderRecap(pane);
                pane.onclick = (e) => {
                    const b = e.target.closest('button[data-sus]');
                    if (!b) return;
                    if (b.dataset.sus === 'export') { exportCsv(); recapMsg(pane, 'Berkas penilaian_sus.csv diunduh.', 'ok'); }
                    else if (b.dataset.sus === 'clear') clearClick(pane);
                };
                pane.onchange = (e) => {
                    if (e.target.dataset.sus === 'import' && e.target.files.length) {
                        const fs = [...e.target.files];
                        e.target.value = '';
                        st.lastImport = importCsvFiles(fs, pane);
                    }
                };
            },
        });
    }

    return {
        el, show, hide, submit, exportCsv, importCsvFiles, clearClick, renderRecap, api,
        get isOpen() { return open; },
        get responses() { return responses.slice(); },
        get state() { return st; },
        summary: () => summarize(responses),
        // uji: simpan & pulihkan daftar respons
        snapshot: () => JSON.stringify(responses),
        restore(s) { responses = JSON.parse(s); st.saveOk = saveResponses(responses); },
    };
}
