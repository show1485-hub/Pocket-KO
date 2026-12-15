import { datingVisualIdentityKey } from '../../domain/lumistry-visual.js';
import type { DatingHost } from './lumistry.js';
import type { DatingProfile, DatingState } from '../../domain/lumistry.js';
import { publicDatingProfile } from '../../domain/lumistry.js';
import { publicHighlight, publicPresentationQuotes, varietyProfile, publicProfileTips, publicEvidence, sharedConversationEvidence, localQualityReport, discoveryEstimate } from '../../domain/lumistry-experience-tools.js';
import { settingsSectionState } from '../../domain/lumistry-setup.js';
import { normalizeExperience, EXPERIENCE_PRESETS } from '../../domain/lumistry-experience.js';
import { el, button } from '../shared.js';
const act = (label: string, fn: () => void) => { const b = button(label, 'lp-button'); b.type = 'button'; b.addEventListener('click', fn); return b; };
export function browsingTools(h: DatingHost, d: DatingState, available: DatingProfile[]): HTMLElement {
    const box = el('details', 'lumistry-browsing-tools');
    box.append(el('summary', '', '둘러보는 다른 방법'));
    const last = d.decisions.at(-1);
    if (last?.status === 'passed' && last.action === 'pass')
        box.append(act('마지막 패스 실행취소', () => h.action('tools_rewind', { profileId: last.profileId })));
    box.append(act('다른 사람 고르기', () => { const current = available.find(p => p.id === h.ui.discoverPick) || available[0]; const others = available.filter(p => p.id !== current?.id); const p = varietyProfile(others, h.state.roleplayNow || h.state.roleplayClockLabel || h.owner); h.ui.discoverPick = p?.id; h.ui.discoverCollection = 'all'; h.render(); }), act(d.tools?.presentation === 'bio' ? '사진 먼저 표시' : '소개 먼저 표시', () => h.action('tools_presentation', { value: d.tools?.presentation === 'bio' ? 'photo' : 'bio' })), act(d.experiencePreferences?.paused ? '성인 테마 재개' : '성인 테마 일시정지 · 텍스트와 사진', () => h.action('tools_pause', { paused: !d.experiencePreferences?.paused })));
    const variety = [...box.querySelectorAll('button')].find(b => b.textContent === '다른 사람 고르기');
    if (variety)
        variety.disabled = available.length < 2;
    const mood = el('details');
    mood.append(el('summary', '', '새 프로필 톤'));
    const baseline = JSON.stringify(settingsSectionState(d, 'experience'));
    for (const tone of ['grounded', 'balanced', 'chaotic'] as const)
        mood.append(act(tone === 'grounded' ? '차분' : tone === 'balanced' ? '균형' : '장난스러운', () => { h.ui.moodReview = { tone, baseline }; h.render(); }));
    if (h.ui.moodReview) {
        const draft = h.ui.moodReview;
        const review = el('section', 'lp-stack');
        review.append(el('p', '', `Tone: ${d.generationSettings.experience?.tone || 'balanced'} → ${draft.tone}. Applies to future profile writing. If your saved scope is conversations only, this review also changes it to profiles and conversations. Filters, identity, adult levels and existing people stay saved. Find more remains explicit.`), act('검토된 톤 적용', () => h.action('setup_direct', { group: 'experience', baseline: draft.baseline, value: { experience: { ...normalizeExperience(d.generationSettings.experience), tone: draft.tone, scope: normalizeExperience(d.generationSettings.experience).scope === 'B' ? 'C' : normalizeExperience(d.generationSettings.experience).scope, ...EXPERIENCE_PRESETS[draft.tone] } } })), act('복원할 때까지 임시 적용', () => h.action('tools_tone', { tone: draft.tone, baseline: JSON.stringify(normalizeExperience(d.generationSettings.experience)) })), act('톤 변경 취소', () => { h.ui.moodReview = undefined; h.render(); }));
        mood.append(review);
    }
    if (d.tools?.temporaryTone)
        mood.append(act('이전 톤 복원', () => h.action('tools_restore_tone')));
    box.append(mood);
    const work = el('details'), estimate = discoveryEstimate(d);
    work.append(el('summary', '', '더 찾기가 할 일'), el('p', '', `${estimate.ready} ${estimate.ready === 1 ? 'profile is' : 'profiles are'} ready; Find more aims for ${estimate.target}. ${estimate.deficit ? `Adding ${estimate.deficit} more usually takes about ${estimate.typicalCalls.join('–')} requests per new profile to your model.` : '이미 충분히 준비돼서, 더 찾기는 새로 추가하지 않아요.'} ${estimate.note}`));
    box.append(work);
    const activity = el('details');
    activity.append(el('summary', '', '활동 요약'), el('p', '', `${d.profiles.length} saved people · ${d.decisions.filter(x => x.status === 'matched').length} matches · ${d.discoveryJob?.slots.filter(s => s.status === 'failed').length || 0} saved drafts needing attention. Counts describe retained app records, not online presence.`));
    box.append(activity);
    const blocked = d.profiles.filter(p => d.tools?.blocked.includes(p.id));
    if (blocked.length) {
        const restore = el('details');
        restore.append(el('summary', '', `Blocked dating profiles · ${blocked.length}`), el('p', '', '차단 해제는 매치나 일반 접근을 복원하지 않아요.'));
        for (const p of blocked)
            restore.append(act('차단 해제 ' + p.alias, () => h.action('tools_unblock', { profileId: p.id })));
        box.append(restore);
    }
    return box;
}
export function profileEvidenceTools(h: DatingHost, d: DatingState, p: DatingProfile): HTMLElement {
    const box = el('details', 'lumistry-evidence-tools');
    box.append(el('summary', '', '이 카드 정보'));
    const highlight = publicHighlight(p, d.profiles, h.state.roleplayClockPrecision === 'exact' || h.state.roleplayClockSource === 'manual' ? (h.state.roleplayNow || '').slice(0, 10) : '');
    if (highlight)
        box.append(el('strong', '', 'A detail from their public profile'), el('p', '', highlight.text), el('small', '', '인용 출처 ' + highlight.source + '; not a live status update.'));
    const written = publicPresentationQuotes(p);
    for (const line of [...written.flags, ...written.style])
        box.append(el('p', '', `They wrote: “${line}”`));
    const added = d.tools?.published[p.id];
    if (added)
        box.append(el('p', '', `Added to your discovery pool: ${added}. This is app publication time, not an in-world signup date.`));
    const images = el('details');
    images.append(el('summary', '', '렌더 이미지 일관성 검토'), el('p', '', 'Inspect는 선택한 이미지와 관련 외형 지침을 설정된 작성 모델에 한 번의 요청으로 보내요. 비전을 지원해야 해요. 비용은 제공자에 따라 달라요. 리포트는 참고용이며, 재렌더링하거나 정체성을 바꾸지 않아요.'));
    p.photos.forEach((photo, index) => {
        if (photo.source.kind !== 'gallery')
            return;
        const imageId = photo.source.imageId;
        const run = act(`Inspect photo ${index + 1} · one model request`, () => h.action('image_check', { profileId: p.id, index, confirm: true }));
        run.disabled = !!h.ui.profileBusy || !h.generation;
        images.append(run);
        const report = d.tools?.imageReports?.find(r => r.profileId === p.id && r.imageId === imageId);
        if (report)
            images.append(el('p', '', report.identity === datingVisualIdentityKey(p) ? '참고용 픽셀 점검; 신원 보장 아님.' : '이전 리포트: 점검 이후 외형이 바뀌었어요.'), el('pre', '', report.summary));
    });
    if (p.photos.length)
        box.append(images);
    const provenance = el('details');
    provenance.append(el('summary', '', '여기서 공개되는 것은?'), el('p', '', '여기엔 공개 프로필과 실제로 당신에게 보낸 메시지만 나와요. 관심사 매치는 동의나 비공개 정보 접근이 아니에요.'));
    for (const fact of publicEvidence(p).slice(0, 8))
        provenance.append(el('strong', '', fact.source), el('p', '', fact.text));
    const shared = sharedConversationEvidence(h.state, h.owner, p.id);
    if (shared.length) {
        provenance.append(el('h3', '', '이 데이팅 스레드에서 상대가 말한 것'));
        for (const m of shared)
            provenance.append(el('p', '', m.text));
    }
    const known = el('details');
    known.append(el('summary', '', '네 프로필이 상대에게 공유하는 것'), el('pre', '', JSON.stringify(d.self ? publicDatingProfile(d.self) : {}, null, 2)), el('p', '', '이 스레드에서 보낸 메시지와 명시적으로 승인된 연속성이 지식을 더할 수 있어요. 상대의 숨은 생각이나 다른 대화를 드러내지 않아요.'));
    provenance.append(known);
    box.append(provenance);
    if (p.id === 'self') {
        const tips = publicProfileTips(p);
        box.append(el('p', '', `Dating alias: ${p.alias}. Pocket Persona: ${h.state.pocketPersona.displayName || 'not supplied'}. These can intentionally differ; there is no automatic identity sync.`), el('strong', '', '선택 프로필 아이디어'), el('p', '', tips.join(' ') || '소개·질문·사진 설명이 있어요. 프로필 점수는 없어요.'), act('페르소나를 검토 초안으로 읽기 · 모델 요청', () => {
            if (h.generation && !h.ui.profileBusy)
                h.action('self_generate');
        }), el('p', '', 'Persona 새로고침은 검토 초안을 만들어요. 데이팅 별칭과 공개 선택은 일부러 다를 수 있어요.'));
    }
    else {
        const saved = !!d.tools?.shortlist.includes(p.id);
        box.append(act(saved ? '관심목록에서 제거' : '나중에 저장', () => h.action('tools_shortlist', { profileId: p.id, selected: !saved })));
        const block = el('details');
        block.append(el('summary', '', '데이팅 연결 차단'), el('p', '', '이 데이팅 연결을 멈추고 채팅을 보관해요. 기록을 삭제하거나 일반 Pocket 접근을 바꾸거나 확립된 이벤트를 지우지 않아요.'), act('차단 확인', () => h.action('tools_block', { profileId: p.id, confirm: true })));
        box.append(block);
    }
    return box;
}
export function qualityTools(d: DatingState): HTMLElement { const box = el('details'); box.append(el('summary', '', '로컬 인구 관찰'), el('pre', '', JSON.stringify(localQualityReport(d), null, 2))); return box; }
export function sampleProfile(): HTMLElement { const box = el('details', 'lumistry-sample'); box.append(el('summary', '', '먼저 가상 예시 보기'), el('h3', '', '예시 전용 — Rowan, 성인'), el('p', '', '보통 책 한 권, 소소한 수리 작업, 아니면 끝맺지 못한 질문과 함께 있어요. 조용한 동행을 즐기는 사람을 찾고 있어요.'), el('p', '', 'Q: A good afternoon? A shared story and no rush.'), el('p', '', '사진 설명: 단순한 방에 앉아 소매를 걷고 카메라를 바라보는 성인. 이건 예시이며, 저장된 사람·매치·세계 사실·이미지 요청이 아니에요.')); return box; }
