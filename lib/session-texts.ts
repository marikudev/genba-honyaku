import type { LanguageCode } from "@/lib/languages";

// The session texts that must reach BOTH parties of a
// conversation session (PRD section 7): the consent notice
// (SES-01), the formal-decision warning (SES-03), and the
// status-strip notices (SES-06) — each in Japanese and in the
// session's worker language. The operator-only labels live in
// lib/i18n/ja.ts as usual; this table exists because these
// particular texts are addressed to the worker as well, and
// the worker's language is one of the seven in
// lib/languages.ts.
//
// The non-Japanese texts are working translations kept short
// and plain on purpose; they carry the same draft status as
// the app's other unreviewed wording.
export type SessionTextLang = LanguageCode | "ja";

export interface SessionTexts {
  consentTitle: string;
  // The SES-01 facts: AI translation, voice processed by the
  // browser/Microsoft service for speech recognition, nothing
  // recorded or stored — plus the SES-02 framing: a support
  // tool, never a replacement for a human interpreter in
  // formal matters.
  consentBody: string;
  // The product-specific nature sentence shown inside the
  // consent for 面談 (MND-P1): the session may cover personal
  // matters such as evaluations and personal consultations.
  mendanNote: string;
  agreeLabel: string;
  formalWarningTitle: string;
  formalWarningBody: string;
  correctedNotice: string;
  unresolvedNotice: string;
  recognitionFailed: string;
  translationFailed: string;
}

export const SESSION_TEXTS: Record<SessionTextLang, SessionTexts> = {
  ja: {
    consentTitle: "セッション開始前の確認",
    consentBody:
      "この会話はAIが翻訳します。音声は、音声認識のためにブラウザ（Microsoft）のサービスで処理されます。このアプリは、会話を録音・保存しません。この仕組みは通訳の補助であり、正式な手続きでは人間の通訳に代わるものではありません。",
    mendanNote:
      "この面談では、仕事の評価や個人的な相談など、個人的な内容を扱います。",
    agreeLabel: "同意します",
    formalWarningTitle: "正式な決定に関する確認",
    formalWarningBody:
      "契約や雇用に関わる正式な決定は、人間の通訳を交えて確認してください。",
    correctedNotice: "音声の文が自動で修正されました",
    unresolvedNotice:
      "文の意味が確定できませんでした。話した方に確認してください。",
    recognitionFailed: "音声を認識できませんでした",
    translationFailed: "翻訳できませんでした。もう一度お試しください。",
  },
  id: {
    consentTitle: "Sebelum memulai",
    consentBody:
      "Percakapan ini akan diterjemahkan oleh AI. Suara Anda diproses oleh layanan peramban (Microsoft) untuk pengenalan suara. Aplikasi ini tidak merekam atau menyimpan percakapan. Alat ini membantu penerjemahan; untuk urusan resmi, alat ini tidak menggantikan juru bahasa manusia.",
    mendanNote:
      "Pertemuan ini dapat membahas hal pribadi, seperti penilaian kerja dan konsultasi pribadi.",
    agreeLabel: "Saya setuju",
    formalWarningTitle: "Keputusan resmi — mohon dikonfirmasi",
    formalWarningBody:
      "Untuk keputusan resmi tentang kontrak atau pekerjaan, mohon konfirmasi dengan juru bahasa manusia.",
    correctedNotice: "Teks suara telah dikoreksi secara otomatis.",
    unresolvedNotice:
      "Sebagian kalimat tidak dapat dipastikan. Mohon periksa kepada penutur.",
    recognitionFailed: "Suara tidak dapat dikenali.",
    translationFailed: "Terjemahan gagal. Silakan coba lagi.",
  },
  my: {
    consentTitle: "မစတင်မီ အတည်ပြုရန်",
    consentBody:
      "ဤစကားဝိုင်းကို AI က ဘာသာပြန်ပေးမည်။ သင့်အသံကို အသံမှတ်မိရန် ဘရောက်ဇာ (Microsoft) ဝန်ဆောင်မှုက လုပ်ဆောင်မည်။ ဤအက်ပ်သည် စကားဝိုင်းကို မှတ်တမ်းတင် သို့မဟုတ် သိမ်းဆည်းခြင်း မပြုပါ။ ဤကိရိယာသည် ဘာသာပြန်ရာတွင် အထောက်အကူပြုသည်။ တရားဝင်ကိစ္စများတွင် လူသား စကားပြန်ကို အစားမထိုးနိုင်ပါ။",
    mendanNote:
      "ဤတွေ့ဆုံမှုတွင် အလုပ်အကဲဖြတ်ခြင်းနှင့် ကိုယ်ရေးကိုယ်တာ တိုင်ပင်ခြင်းကဲ့သို့ ကိုယ်ရေးကိုယ်တာ ကိစ္စများ ပါဝင်နိုင်သည်။",
    agreeLabel: "သဘောတူပါသည်",
    formalWarningTitle: "တရားဝင် ဆုံးဖြတ်ချက် — အတည်ပြုပါ",
    formalWarningBody:
      "စာချုပ် သို့မဟုတ် အလုပ်အကိုင်ဆိုင်ရာ တရားဝင် ဆုံးဖြတ်ချက်များအတွက် လူသား စကားပြန်နှင့် အတည်ပြုပါ။",
    correctedNotice: "အသံစာသားကို အလိုအလျောက် ပြင်ဆင်ပြီးပါပြီ။",
    unresolvedNotice:
      "ဝါကျ၏ အစိတ်အပိုင်းတစ်ခုကို အတည်မပြုနိုင်ပါ။ ပြောသူကို မေးမြန်းအတည်ပြုပါ။",
    recognitionFailed: "အသံကို မမှတ်မိနိုင်ပါ။",
    translationFailed: "ဘာသာပြန် မအောင်မြင်ပါ။ ထပ်စမ်းကြည့်ပါ။",
  },
  pt: {
    consentTitle: "Antes de começar",
    consentBody:
      "Esta conversa será traduzida por IA. A sua voz é processada pelo serviço do navegador (Microsoft) para reconhecimento de fala. Este aplicativo não grava nem salva a conversa. Esta ferramenta auxilia a interpretação; em assuntos formais, ela não substitui um intérprete humano.",
    mendanNote:
      "Esta reunião pode tratar de assuntos pessoais, como avaliações de trabalho e consultas pessoais.",
    agreeLabel: "Concordo",
    formalWarningTitle: "Decisão formal — confirme, por favor",
    formalWarningBody:
      "Para decisões formais sobre contratos ou emprego, confirme com um intérprete humano.",
    correctedNotice: "O texto falado foi corrigido automaticamente.",
    unresolvedNotice:
      "Parte da frase não pôde ser confirmada. Verifique com quem falou.",
    recognitionFailed: "Não foi possível reconhecer a fala.",
    translationFailed: "A tradução falhou. Tente novamente.",
  },
  en: {
    consentTitle: "Before we start",
    consentBody:
      "This conversation will be translated by AI. Your voice is processed by the browser (Microsoft) service for speech recognition. This app does not record or save the conversation. This tool supports interpretation; it does not replace a human interpreter for formal procedures.",
    mendanNote:
      "This meeting may cover personal matters, such as work evaluations and personal consultations.",
    agreeLabel: "I agree",
    formalWarningTitle: "Formal decision — please confirm",
    formalWarningBody:
      "For formal decisions about contracts or employment, please confirm with a human interpreter.",
    correctedNotice: "The spoken text was corrected automatically.",
    unresolvedNotice:
      "Part of the sentence could not be confirmed. Please check it with the speaker.",
    recognitionFailed: "Speech could not be recognized.",
    translationFailed: "Translation failed. Please try again.",
  },
  vi: {
    consentTitle: "Trước khi bắt đầu",
    consentBody:
      "Cuộc trò chuyện này sẽ được dịch bởi AI. Giọng nói của bạn được xử lý bởi dịch vụ của trình duyệt (Microsoft) để nhận dạng giọng nói. Ứng dụng này không ghi âm và không lưu cuộc trò chuyện. Công cụ này hỗ trợ phiên dịch; đối với các thủ tục chính thức, nó không thay thế phiên dịch viên con người.",
    mendanNote:
      "Buổi gặp này có thể đề cập đến các vấn đề cá nhân, như đánh giá công việc và tư vấn cá nhân.",
    agreeLabel: "Tôi đồng ý",
    formalWarningTitle: "Quyết định chính thức — vui lòng xác nhận",
    formalWarningBody:
      "Đối với các quyết định chính thức về hợp đồng hoặc việc làm, vui lòng xác nhận với phiên dịch viên con người.",
    correctedNotice: "Văn bản giọng nói đã được tự động sửa.",
    unresolvedNotice:
      "Một phần của câu chưa thể xác định. Vui lòng kiểm tra với người nói.",
    recognitionFailed: "Không nhận dạng được giọng nói.",
    translationFailed: "Dịch thất bại. Vui lòng thử lại.",
  },
  fil: {
    consentTitle: "Bago magsimula",
    consentBody:
      "Isasalin ng AI ang pag-uusap na ito. Pinoproseso ng serbisyo ng browser (Microsoft) ang iyong boses para sa pagkilala ng pagsasalita. Hindi nagre-record o nagse-save ang app na ito ng pag-uusap. Tumutulong ang tool na ito sa interpretasyon; para sa mga pormal na usapin, hindi ito kapalit ng isang taong interpreter.",
    mendanNote:
      "Maaaring talakayin sa pulong na ito ang mga personal na bagay, tulad ng pagsusuri sa trabaho at personal na konsultasyon.",
    agreeLabel: "Sumasang-ayon ako",
    formalWarningTitle: "Pormal na desisyon — pakikumpirma",
    formalWarningBody:
      "Para sa mga pormal na desisyon tungkol sa kontrata o trabaho, pakikumpirma sa isang taong interpreter.",
    correctedNotice: "Awtomatikong naitama ang teksto ng boses.",
    unresolvedNotice:
      "Hindi matiyak ang bahagi ng pangungusap. Pakisuri sa nagsalita.",
    recognitionFailed: "Hindi makilala ang boses.",
    translationFailed: "Nabigo ang pagsasalin. Pakisubukan muli.",
  },
  zh: {
    consentTitle: "开始前确认",
    consentBody:
      "本次对话将由 AI 翻译。您的语音将由浏览器（Microsoft）的服务进行语音识别处理。本应用不会录音，也不会保存对话内容。本工具用于辅助翻译；在正式手续中，它不能代替人工翻译人员。",
    mendanNote: "本次面谈可能涉及个人内容，例如工作评价和个人咨询。",
    agreeLabel: "我同意",
    formalWarningTitle: "正式决定 — 请确认",
    formalWarningBody:
      "关于合同或雇用的正式决定，请与人工翻译人员一起确认。",
    correctedNotice: "语音文本已被自动修正。",
    unresolvedNotice: "句子的一部分无法确定。请向说话人确认。",
    recognitionFailed: "无法识别语音。",
    translationFailed: "翻译失败。请重试。",
  },
};

export function getSessionTexts(lang: SessionTextLang): SessionTexts {
  return SESSION_TEXTS[lang];
}
