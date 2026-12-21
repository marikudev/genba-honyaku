# Genba 翻訳 — Genba Honyaku

[日本語](#日本語) | [English](#english)

## 日本語

Genba 翻訳は、日本人スタッフと外国人スタッフのあいだの言葉の壁を下げるための、3つのワークスペース（朝礼 Workspace、教育 Workspace、面談 Workspace）を持つウェブアプリです。

- **朝礼 Workspace** — 朝礼の連絡や作業指示を日本語で用意し、現場で実際に使われている言語へ翻訳します。インドネシア語、ミャンマー語（ビルマ語）、ブラジルポルトガル語、アメリカ英語、ベトナム語、タガログ語、中国語（簡体字）の7言語です。
- **教育 Workspace** — 避難訓練・火災訓練などの教材をスライド形式で提示します。各スライドの文章を7言語に翻訳し、スライドの画像の内容に合わせて訳します。教材の途中や終了後には、スライドの上に通訳ポップアップを開いて質問できます。
- **面談 Workspace** — 1対1の面談（評価面談、個人的な相談、定着のための対話）のための、音声中心の通訳コンパニオンです。

3つのワークスペースは入口とAPIキーを共有します。各オペレーターが自分の OpenRouter APIキーを使う方式（BYOK）です。アカウントもデータベースもなく、サーバーには何も保存されません。作業データはオペレーターのブラウザの中にだけ残ります。

仕様の正本は [docs/PRD.md](docs/PRD.md) です（プロジェクト完了までインドネシア語で管理します）。

### 朝礼 — 使い方

オペレーターは短い連絡文を日本語で書きます（最大300文字）。モデルに文脈を渡すため、業種・部署・話題の入力が必須です（業種と部署は一つの欄にまとめて書きます）。翻訳モデルを選び、1回のリクエストで1〜4枚の大きく読みやすいパネルに翻訳します（4枚のときは2×2の格子状に並びます）。連絡文はブラウザ内の準備カードに保存できます。カードは追加・削除・並べ替えができるリスト形式（最大50枚）で、会議室の大きなモニターに全画面で表示したり、ブラウザ内蔵の音声で読み上げたりできます。入力欄を隠して表示専用にすることもでき、その場合はパネルの横に細いカード欄が残ります。安全衛生用語集（使われるのは検証済みの項目だけです）と、数字・禁止事項の自動チェックが、表示前の確認を助けます。モデルが不明確だと判断した点は「確認が必要な点」として日本語でオペレーターに示されます。

### 面談 — 使い方

日本人スタッフ1名と、7言語のいずれかを話すスタッフ1名とのセッションです。まず両者が、それぞれ自分の言語で、AI翻訳を使うことと、音声がブラウザの音声認識で処理されることに同意します。何も録音・保存されず、会話の記録はセッションのあいだだけ存在します。セッションの言語とモデルは、開始後は固定されます。各側が交代で話す（または入力する）と、音声認識がその側の入力欄に文章を入れ、確定した文章だけが「翻訳」ボタンを押したときに1回のモデル呼び出しで送られます。訳文は反対側に表示され、読み上げることもできます。日本語の音声の番では、同じ呼び出しの中で、認識された文章をセッションの文脈（部署・話題とこれまでの発言）と照らし、同音異義語の漢字の選び間違いを直します。修正には印が付き、元の表現はいつでも確認でき、話し手は修正を取り消して原文から訳し直すこともできます。発言が正式な決定（契約に影響する評価、公式な懲戒、解雇）に触れる場合、アプリは両者に両言語で、通訳者に確認するよう警告します。面談は通訳のコンパニオンであり、人間の通訳の代わりではありません。

### 教育 — 使い方

教材はスライドの集まり（デッキ）として整理します。各スライドには見出し、本文、要点、そして画像が最大1枚入ります（避難経路、緊急停止ボタン、保護具など）。オペレーターはモデルと1〜7言語を選び、スライドごとに1回のリクエストで翻訳します。スライドに画像があり、モデルが画像を受け付ける場合は画像も一緒に送られ、「このボタン」のような指示語がスライドに写っているものに照らして訳されます。翻訳のあとで元の文章が変わったスライドには再翻訳が必要な印が付き、勝手に再翻訳されることはありません。デッキはブラウザの IndexedDB にだけ保存され、JSONファイルとして書き出し・読み込みができます。発表モードではスライドを1枚ずつ全画面で表示し、訳文をスライドの文章の下に並べます。質疑応答の通訳ポップアップは、発表モードからでもスライドの一覧からでも開けます。表示中のスライドが会話の文脈になり、閉じると同じスライドに戻ります。

### 正直な制限事項（お読みください）

- これは**機械翻訳の補助であり、公式な翻訳ではありません**。監査の証跡にもなりません。
- **出力言語はいずれも母語話者の検証を受けていません**（`verified` と印された用語集の個別項目を除く）。重要な内容は、行動する前に、その言語の話者または翻訳者に必ず確認してください。
- 対応する訳語がない用語についてモデルが付ける説明は、モデルが書いたものであり、誤っている場合があります。与えられた通りに使われることが保証されるのは、検証済み用語集の用語だけです。
- **個人情報や会社の秘密は入力しないでください。** 文章は OpenRouter と、リクエストを処理するモデルプロバイダーに送られます（プロバイダーは変わる場合があります）。有料モデルでは常に `provider.data_collection: "deny"` を送りますが、プロバイダー自身のデータポリシーも適用されます。
- 翻訳コストは、使用したAPIキーの所有者にリクエストごとに課金されます（モデルテストでの実測は1回およそ $0.0001）。サービスが失敗したり、遅くなったりする場合があります。
- 数字チェックと禁止チェックは、人間の確認者のための「疑い」の合図であり、翻訳が正しい・誤っているという証明ではありません。プロンプトインジェクションの残存リスクがあり、PRDに記載されています。
- **パソコン専用です。** 幅の広い複数パネル表示、パソコン用ブラウザの音声認識、机に向かうオペレーターという使い方に合わせて設計されています。スマートフォンとタブレットにはアプリの代わりに案内が表示されます。パソコンはウィンドウの大きさに関係なく常に使えます。
- **翻訳の正確性は保証しません。**

### 現在のモデル

仕様書はモデル名を挙げません。モデルは2〜3か月ごとに見直され、入れ替えられます。この節が、アプリが現在提供しているモデルの生きた記録であり、見直しのたびに更新されます。

デフォルトのモデルはありません。選択欄は未選択の状態から始まり、オペレーターが常に自分で選びます。有料モデルは全サービス共通で、無料モデルはサービスごとに異なります。

**朝礼**

| 区分 | モデル | 備考 |
|---|---|---|
| 無料 | Nemotron 3 Ultra 550B（`nvidia/nemotron-3-ultra-550b-a55b:free`） | データ収集の拒否を送れません（エンドポイントが拒否します）。有効なあいだはアプリに警告が表示されます。ミャンマー語とタガログ語はこのモデルでは使えません。推論は無効にして送られます。 |
| 有料 | GPT-6 Luna（`openai/gpt-6-luna`） | すべてのリクエストに `provider.data_collection: "deny"` を送ります。 |
| 有料 | Fugu-Max（`sakana/fugu-max`） | 画像入力を受け付けます。すべてのリクエストに `provider.data_collection: "deny"` を送ります。 |
| カスタム | カスタムモデル（利用者がモデルIDを入力） | セッション中のみ保持。画像対応とミャンマー語・タガログ語は利用者の宣言で開けます。データポリシーと料金は選んだモデルに従います。 |

**面談** — 朝礼と同じ顔ぶれです。セッションの言語を使えないモデル（ミャンマー語・タガログ語における Nemotron Ultra）は、その言語のセッションでは選べません。

| 区分 | モデル | 備考 |
|---|---|---|
| 無料 | Nemotron 3 Ultra 550B（`nvidia/nemotron-3-ultra-550b-a55b:free`） | 朝礼と同じです。 |
| 有料 | GPT-6 Luna（`openai/gpt-6-luna`） | 朝礼と同じです。 |
| 有料 | Fugu-Max（`sakana/fugu-max`） | 画像入力を受け付けます。すべてのリクエストに `provider.data_collection: "deny"` を送ります。 |
| カスタム | カスタムモデル（利用者がモデルIDを入力） | セッション中のみ保持。画像対応とミャンマー語・タガログ語は利用者の宣言で開けます。データポリシーと料金は選んだモデルに従います。 |

**教育**

| 区分 | モデル | 備考 |
|---|---|---|
| 無料 | Nemotron 3 Ultra 550B（`nvidia/nemotron-3-ultra-550b-a55b:free`） | 画像を解析しません。文章のみを翻訳します（スライドに画像がある場合は、テキストのみの翻訳になります）。ミャンマー語とタガログ語はこのモデルでは使えません。 |
| 有料 | GPT-6 Luna（`openai/gpt-6-luna`） | 朝礼と同じです。画像入力を受け付けます。 |
| 有料 | Fugu-Max（`sakana/fugu-max`） | 画像入力を受け付けます。すべてのリクエストに `provider.data_collection: "deny"` を送ります。 |
| カスタム | カスタムモデル（利用者がモデルIDを入力） | セッション中のみ保持。画像対応とミャンマー語・タガログ語は利用者の宣言で開けます。データポリシーと料金は選んだモデルに従います。 |

有料モデルは、確認できる残り（キーの残枠など）が **$1** を超えているあいだだけ使えます。$1 に達すると、アプリはチャージするか無料モデルへの切り替えを求めます。

### プライバシーとコストの考え方

- オペレーターのキーは一度だけ確認され、その後は本人のブラウザ内の httpOnly クッキーにだけ保持されます（セッションは24時間）。サーバーがキーを保存・記録・返却することはありません。
- カードと下書きはブラウザのローカルストレージに、教育のデッキは IndexedDB に保存されます。「利用終了・端末データ消去」ボタンを押すと、キー・カード・入力内容・教材デッキがそのブラウザから消去されます。共有パソコンではこのボタンを使ってください。セッションの会話記録は一切保存されません。
- 利用状況はアプリ内解析なしで測ります。ホスティングのダッシュボードに表示される関数の実行回数を近似値として読みます（`/api/verify` ≒ 開始されたセッション数、`/api/translate` と `/api/translate-slide` ≒ 実行された翻訳の回数。`/api/usage` は使用量メーターが呼ぶため数えません）。

### 用語集

用語集は安全衛生の用語集 `data/glossary/anzen.json` のみです。**空の状態**で出荷され、項目は母語話者または翻訳者が検証した後にだけ追加されます。使用されるのは `verified` の項目だけです。

### ローカルで動かす

Node.js 26 が必要です（`.nvmrc` 参照）。

```bash
npm install
```

`.env.local` を作り、開発モード（モックLLM — キー不要・課金なし）を書きます。

```text
LLM_MODE=mock
OPENROUTER_MODEL=openai/gpt-6-luna
```

```bash
npm run dev     # 開発
npm run check   # リント + 型チェック + テスト
npm run build   # 本番ビルド
```

実際の OpenRouter 呼び出しは本番設定（`LLM_MODE=openrouter`）のときだけです。モックモードは本番ビルドでは拒否されます。評価スクリプト（`npm run eval`）は実際のクレジットを使うため、手動でのみ実行し、CIでは実行しません。

本番環境は Cloudflare Workers（OpenNext 経由）で動きます。

### ソース

ソースは公開されており、読んで学ぶことができます。

---

## English

Genba Honyaku is one web app whose products lower the language barrier between Japanese staff and foreign workers:

- **朝礼 (Chourei)** — prepares and translates morning-meeting (朝礼, *chōrei*) announcements and work instructions from Japanese into the languages the team actually speaks: Indonesian, Burmese (Myanmar), Brazilian Portuguese, American English, Vietnamese, Tagalog, and Simplified Chinese.
- **面談 (Mendan)** — a voice-first interpretation companion for one-on-one meetings (performance reviews, personal consultations, retention talks).
- **教育 (Kyouiku)** — training materials (evacuation drills, fire drills) presented as slides: each slide's text is translated into the seven languages and matched against the slide's image for context. An interactive interpretation pop-up opens over a slide for questions during or after the material.

All products share one gate and one API key: each operator uses **their own OpenRouter API key** (BYOK). The app has no accounts, no database, and stores nothing on its server — work data lives only in the operator's browser.

The full specification is [docs/PRD.md](docs/PRD.md), the single source of truth (kept in Indonesian until the project is complete).

### 朝礼 — how it works

The operator writes a short announcement in Japanese (max 300 characters), fills in the required **industry & division** （業種・部署 — one field, written together) and **topic** （話題） so the model has the context, picks a translation model, and translates into 1 to 4 large, readable panels in a single request (four panels form a 2×2 grid). Announcements can be saved to preparation cards kept in the browser — a list the operator can add to, delete from, and reorder (up to 50 cards) — shown fullscreen on the big meeting-room monitor, or read aloud with the browser's built-in voices. The input column can be hidden for display, leaving a narrow card rail beside the panels. The safety glossary (only entries marked verified are ever used) and automatic number/prohibition checks help the operator review the result before it is shown, and anything the model finds unclear is listed for the operator in Japanese under 「確認が必要な点」.

### 面談 — how it works

A one-on-one session between a Japanese staff member and one worker, in one of the seven languages. Both parties first consent — each in their own language — to AI translation and to the browser's speech recognition processing the audio; nothing is recorded or stored, and the transcript exists only while the session runs. The session's language and model are locked once it starts. Each side speaks (or types) in turn: speech recognition fills that side's preview, and only the final text is sent, in a single model call, when 翻訳 is pressed; the translation appears on the other side and can be read aloud. For Japanese speech turns, the same call checks the recognized text against the session context （部署・話題 and the previous turns) and corrects homophone kanji choices — corrections are marked, the original stays inspectable, and the speaker can revert a correction and re-translate from the original. When a turn touches a formal decision — a contract-affecting evaluation, an official reprimand, or termination — the app warns both parties, in both languages, to confirm it with a human interpreter. Mendan is an interpretation companion, not a replacement for a human interpreter.

### 教育 — how it works

Training material is organized as decks of slides. Each slide has a title, body text, and at most one image (evacuation routes, emergency-stop buttons, protective gear). The operator picks a model and 1 to 7 languages; each slide is translated in a single request, and when a slide has an image and the model accepts images, the image is sent with the text so deictic wording (「このボタン」, "this button") is resolved against what the slide shows. A slide whose source changed after translation is marked as needing re-translation; slides are never re-translated silently. Decks live only in the browser's IndexedDB and can be exported and imported as JSON files. Presentation mode shows one slide at a time, fullscreen, with the translations under the slide's text. The question-and-answer interpretation pop-up opens over the slide — from presentation mode or from the slide list — with the slide as the conversation's context; closing it returns to the same slide.

### Honest limitations (please read)

- This is a **machine-translation aid, not an official translation**, and it produces no audit evidence.
- **No output language has been validated by native speakers**, except individual glossary entries marked `verified`. Always have important content verified by a speaker or translator of that language before acting on it.
- Explanations the model adds for terms that have no equivalent in the target language are written by the model and can be wrong. Only terms in the verified glossary are guaranteed to be used exactly as given.
- **Do not enter personal information or company secrets.** Text is sent to OpenRouter and to the model provider that serves the request (providers can change); for paid models the app always sends `provider.data_collection: "deny"`, but the providers' own data policies still apply.
- Translation costs are charged per request to the owner of the API key used (measured at roughly $0.0001 per translation in model testing). Services can fail or be slow.
- The number check and prohibition check are suspicion signals for a human reviewer, not proof that a translation is right or wrong. There is a residual prompt-injection risk, documented in the PRD.
- **Desktop only.** The app is designed for PC/laptop use (wide multi-panel layout, desktop-browser speech recognition, an operator at a desk). Phones and tablets are shown a notice instead of the app; a PC is always allowed, whatever its window size.
- **No accuracy is claimed.**

### Current models

The specification never names models — they are reviewed and can be replaced every 2–3 months. This section is the living record of what the app currently offers, updated at each review:

No model is a default: the picker starts unselected and the operator always chooses. The paid model is shared by all products; the free models are per product.

**Chourei**

| Role | Model | Notes |
|---|---|---|
| Free | Nemotron 3 Ultra 550B (`nvidia/nemotron-3-ultra-550b-a55b:free`) | Cannot be sent the data-collection denial (its endpoint rejects it); a warning is shown in the app while it is active. Burmese and Tagalog are blocked for this model. Reasoning is sent disabled. |
| Paid | GPT-6 Luna (`openai/gpt-6-luna`) | Sends `provider.data_collection: "deny"` on every request. |
| Paid | Fugu-Max (`sakana/fugu-max`) | Accepts image input. Sends `provider.data_collection: "deny"` on every request. |
| Custom | Custom model (operator enters a model ID) | Kept for the session only. Vision and Burmese/Tagalog open only by operator declaration. Data policy and cost follow the chosen model. |

**Mendan** — the same lineup as Chourei. A model that blocks the session's language (Nemotron Ultra, for Burmese and Tagalog) cannot be chosen for a session in that language.

| Role | Model | Notes |
|---|---|---|
| Free | Nemotron 3 Ultra 550B (`nvidia/nemotron-3-ultra-550b-a55b:free`) | Same as Chourei. |
| Paid | GPT-6 Luna (`openai/gpt-6-luna`) | Same as Chourei. |
| Paid | Fugu-Max (`sakana/fugu-max`) | Accepts image input. Sends `provider.data_collection: "deny"` on every request. |
| Custom | Custom model (operator enters a model ID) | Kept for the session only. Vision and Burmese/Tagalog open only by operator declaration. Data policy and cost follow the chosen model. |

**Kyouiku**

| Role | Model | Notes |
|---|---|---|
| Free | Nemotron 3 Ultra 550B (`nvidia/nemotron-3-ultra-550b-a55b:free`) | Does not analyse images: it translates text only (a slide with an image is translated text-only). Burmese and Tagalog are blocked for this model. |
| Paid | GPT-6 Luna (`openai/gpt-6-luna`) | Same as Chourei; accepts image input. |
| Paid | Fugu-Max (`sakana/fugu-max`) | Accepts image input. Sends `provider.data_collection: "deny"` on every request. |
| Custom | Custom model (operator enters a model ID) | Kept for the session only. Vision and Burmese/Tagalog open only by operator declaration. Data policy and cost follow the chosen model. |

Paid models are usable only while the verifiable remainder (such as the key's remaining limit) stays above **$1**: when it reaches $1, the app asks the operator to top up or switch to a free model.

### Privacy and cost model

- The operator's key is checked once, then kept only in an httpOnly cookie in their own browser (24-hour session). The server never stores, logs, or returns it.
- Cards and drafts live in the browser's local storage; Kyouiku decks live in its IndexedDB. The 「利用終了・端末データ消去」 button wipes the key, the cards, the input, and the decks from that browser — use it on shared PCs. Session transcripts are never stored at all.
- Usage is measured without any in-app analytics: the hosting dashboard's function-invocation counts are read as approximations — `/api/verify` ≈ sessions started, `/api/translate` and `/api/translate-slide` ≈ translation actions run (`/api/usage` is ignored; the usage meter calls it).

### Glossary

The only glossary is the safety-and-health glossary at `data/glossary/anzen.json`. It ships **empty**; entries are added only after a native speaker or translator has verified them, and only `verified` entries are ever used.

### Run locally

Requires Node.js 26 (see `.nvmrc`).

```bash
npm install
```

Create `.env.local` with the development mode (mock LLM — no key, no cost):

```text
LLM_MODE=mock
OPENROUTER_MODEL=openai/gpt-6-luna
```

```bash
npm run dev     # develop
npm run check   # lint + typecheck + tests
npm run build   # production build
```

Real OpenRouter calls happen only in production configuration (`LLM_MODE=openrouter`); the mock mode is refused in production builds. The evaluation script (`npm run eval`) spends real credit, so it is run manually, never in CI.

Production runs on Cloudflare Workers (via OpenNext).

### Source

The source is published openly so it can be read and studied.
