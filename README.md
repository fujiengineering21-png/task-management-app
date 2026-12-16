# TaskBoard（Trello風タスク管理アプリ）

[![CI](https://github.com/fujiengineering21-png/task-management-app/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/fujiengineering21-png/task-management-app/actions/workflows/ci.yml)

タスクを「未着手 → 作業中 → 完了」の3つのカラムで見える化する、Trello風のタスク管理アプリです。
AIエンジニアコース（スクール）初級編の課題1作目として、要件定義から設計・実装・公開までを、Claude Code と一緒に進めています。

> 🚧 **開発中**です。タスクの作成・編集・削除と、ドラッグ＆ドロップでの並び替えまでできています（2026-12-04 時点。進み具合は「8. 進み具合」）。次はチェックの付け外しを作ります。
> AWS（EC2＋RDS）で動かす仕組みもできました（2026-12-16。今は自分の IP からだけ開ける。「9. AWS での構成とデプロイ」）。

![ボード画面のイメージ（モック）](mock/images/board-overview.png)

*画面のイメージ。モック（`mock/`）で作った試作品で、本物のアプリはこれを手本に作っています。*

---

## 1. このアプリでできること

| 機能 | 内容 | 状態 |
|---|---|---|
| ボード | 「仕事」と「プライベート」の2つのボードを、タブで切り替える。ボードの名前は変えられる | 切り替えは済み。名前の変更は予定 |
| カラム | 「未着手」「作業中」「完了」の3つ。カラムごとに件数を出す | 済み |
| タスク | タイトル（必須）・説明・優先度（高・中・低）・期限日を持つ。作成・編集・削除ができる | 表示・作成・編集・削除は済み |
| ドラッグ＆ドロップ | カードをドラッグして、カラムの移動と並び替えができる | 済み（キーボードでも動かせる。整列ボタン・タッチ操作は予定） |
| 完了チェック | カラムとは別に ✓ を付け外しできる（チェックしてもカードは動かない） | 予定 |
| ラベル | 6色から選べるラベル。1つのタスクに複数付けられ、ラベルで絞り込める | 表示と付け外し（作成・編集の画面）は済み。絞り込み・管理は予定 |
| キーワード検索 | タイトルと説明の文字で絞り込む。件数は「表示中／全体」で出る | 済み |
| 整列 | 優先度順・期限順に並べ直す | 予定 |
| 保存 | データベースに保存するので、ブラウザを閉じても、別の PC から開いても同じデータが見られる | 済み（読み取りと、タスクの作成・編集・削除・並び替えの保存） |
| 公開デモ | 誰でも触れるデモとして公開し、毎日 午前4時に見本データへ戻す | 予定 |

- ログイン機能はなく、全員が同じデータを見ます（公開デモのため、本物の予定や個人情報は入れません）。
- 詳しい機能とルールは [機能一覧](docs/機能一覧.md)、画面の部品と動きは [画面設計](docs/画面設計.md) にあります。

---

## 2. 技術スタック

コースの指定（**バックエンドは Java ＋ Spring Boot、フロントエンドは React、データベースは PostgreSQL**）に合わせて選びました。
版は 2026-11-19 に最新版と見比べて確かめています。

| 分野 | 主な技術 | 詳しい資料 |
|---|---|---|
| フロントエンド（画面） | React 19.3 ・ TypeScript 6.0 ・ Vite 8.3 ・ Tailwind CSS 4.3 ・ TanStack Query 5.107 ・ Zod 4.6 ・ dnd-kit 6.3（ドラッグ＆ドロップ） ・ Node.js 22.23 ・ npm 10.9 | [フロントエンド](docs/技術スタック/フロントエンド.md) |
| バックエンド（APIサーバー） | Java 25（LTS）・ Spring Boot 4.1.2 ・ Spring Data JPA（Hibernate 7.4）・ Flyway 12.4 ・ Gradle 9.8 | [バックエンド](docs/技術スタック/バックエンド.md) |
| データベース | PostgreSQL 17.11（開発中は Docker で動かす） | [データベース](docs/技術スタック/データベース.md) |
| 開発ツール | Cursor ・ Claude Code ・ Git / GitHub ・ Docker ・ Vitest ・ React Testing Library ・ MSW ・ JUnit 6 ・ Mockito ・ ESLint ・ Prettier | [開発ツール](docs/技術スタック/開発ツール.md) |

- TypeScript は 7 が出ていますが、書き方の点検の道具（typescript-eslint）がまだ対応していないので、6.0 を使っています。
- 版の一覧と選んだ理由のまとめは [技術スタック](docs/技術スタック.md) にあります。

### 2.1 しくみ（システム構成）

```mermaid
flowchart LR
    B["ブラウザ<br>React ＋ TypeScript<br>（frontend/）"]
    A["APIサーバー<br>Java 25 ＋ Spring Boot 4.1<br>（backend/）"]
    D[("PostgreSQL 17<br>（開発中は Docker）")]
    B -->|"データの取得・保存を依頼（HTTP / JSON）"| A
    A -->|"Spring Data JPA で読み書き"| D
```

- 画面はデータベースに直接つながらず、必ず APIサーバーを通します。
- 開発中は、画面の開発サーバー（Vite）が `/api` で始まる依頼を APIサーバーへ中継します。

---

## 3. フォルダ構成

```
task-management-app/
├─ README.md        この案内
├─ CLAUDE.md        Claude Code が守る開発のルール
├─ compose.yaml     開発用のデータベース（Docker の PostgreSQL）の設定
├─ .env.example     .env の見本（データベースのパスワードなど）
├─ .claude/         Claude Code の設定（許可・拒否リスト、サーバー起動の手順）
├─ docs/            仕様書（要件定義書・設計書・技術スタック）
├─ mock/            画面のモック（HTML・CSS・JavaScript だけで作った試作品）
├─ backend/         APIサーバー（Java ＋ Spring Boot）
├─ frontend/        画面（React ＋ TypeScript）
└─ infra/           AWS で動かすための設定と手順（Terraform・デプロイ用のスクリプト。「9. AWS での構成とデプロイ」）
```

---

## 4. はじめての準備（1回だけ）

必要なもの：**Docker Desktop**・**Java 25**・**Node.js 22**（Gradle は `./gradlew` が自動で用意するので、入れなくてよい）

```bash
# 1. データベースの設定ファイルを作り、POSTGRES_PASSWORD を自分だけの値に変える（英数字と _ だけ）
cp .env.example .env

# 2. 画面の部品を入れる
cd frontend
npm ci
```

- `.env` は GitHub に上げません（`.gitignore` で除外済み）。
- `.env` のパスワードは、データベースを最初に作ったときだけ使われます。あとで変えると接続できなくなります。

---

## 5. 起動のしかた

Docker Desktop を開いてから、上から順に起動します。**ポートの番号は変えません**（使われていたら、使っているものを止めてから起動する）。

| 順番 | 対象 | 場所 | コマンド | ポート | 開く URL |
|---|---|---|---|---|---|
| 1 | データベース | リポジトリ直下 | `docker compose up -d` | 5433 | （画面はない） |
| 2 | APIサーバー | `backend/` | `./gradlew bootRun` | 8080 | http://localhost:8080/actuator/health |
| 3 | 画面 | `frontend/` | `npm run dev` | 5173 | http://localhost:5173 |

- APIサーバーの health に `{"status":"UP"}` と出れば、データベースにもつながっています。
- 止めるとき：画面と APIサーバーはターミナルで `Ctrl + C`、データベースは `docker compose stop`（データは残ります）。
- どのサーバーも、この PC からだけ開けます（同じ Wi-Fi の他の機器からは開けません）。
- うまく動かないときは、[データベース](docs/技術スタック/データベース.md) の5章と [開発ツール](docs/技術スタック/開発ツール.md) を見てください。

### 5.1 テストと点検

**APIサーバーのテストは本物のデータベースを使うので、先にリポジトリ直下で `docker compose up -d` を実行します。**テスト専用のスキーマ（データベースの中の別の区画）`taskboard_test` を使うので、画面で作ったデータは変わりません。サーバーは起動していなくてもかまいません。

| 対象 | 場所 | コマンド |
|---|---|---|
| **APIサーバーの点検（全部）** | `backend/` | `./gradlew check`（コンパイラの警告・書式・Checkstyle・SpotBugs・テスト・カバレッジ 80%） |
| APIサーバーのテストだけ | `backend/` | `./gradlew test` |
| APIサーバーの書式を直す | `backend/` | `./gradlew spotlessApply` |
| **画面の点検（全部）** | `frontend/` | `npm run check`（lint・書式・型・テスト・カバレッジ 80%） |
| 画面のテストだけ | `frontend/` | `npm test` |
| 画面の書式を直す | `frontend/` | `npm run format` |
| 画面のビルド（型のチェック込み） | `frontend/` | `npm run build` |

- 道具の役割：書式は Spotless（画面は Prettier）、書き方とバグになりそうな所は Checkstyle・SpotBugs（画面は ESLint）。決まりは `backend/config/` と `frontend/eslint.config.js` にあります。
- **自動点検（GitHub Actions）**：PR を作るたび、main に反映するたびに、上の2つの点検（`./gradlew check` と `npm run check`）が GitHub 上で自動で動きます（設定は `.github/workflows/ci.yml`）。画面は `frontend`、サーバーは `backend` という名前で並行して動き、結果は PR の「Checks」に ✓（成功）か ✗（失敗）で出ます。空のデータベースから、手元と同じ手順で動かすので、「自分の PC でだけ動く」を見つけられます。✗ のときは、ログを開いて原因を直します（手順を消したり、基準を下げたりして通さない）。まだ「必須の点検」にはしていません（緑が数回続いてから決めます）。

---

## 6. 開発の進め方

GitHub での作業は、[CLAUDE.md](CLAUDE.md) のルールにしたがって、次の順で進めます。

1. **イシュー**を作る（やることと、終わりの条件を書く）
2. 最新の main から**ブランチ**を作る（名前は `feature/#イシュー番号-短い説明`）
3. **コミット**する（メッセージは日本語。例：`feat: 画面のひな型を追加する`）
4. **PR** を作る（本文に `Closes #イシュー番号` を書く）
5. 自分で確かめて**マージ**する
6. 手元の main を最新にする（`git switch main` → `git pull`）

- main へ直接プッシュしません。
- 決まりの詳しい内容は [開発ツール](docs/技術スタック/開発ツール.md) の5章にあります。

---

## 7. 資料の一覧

| 資料 | 書いてあること |
|---|---|
| [要件定義書](docs/要件定義書.md) | 何を作るか・どこまで作るか、背景と目的、決定事項、今後の進め方（最初に読む資料） |
| [機能一覧](docs/機能一覧.md) | できること、細かい動作ルール、操作の流れ、受け入れ条件 |
| [画面設計](docs/画面設計.md) | 画面の一覧、画面のつながり、各画面の部品と動き |
| [DB設計](docs/DB設計.md) | テーブルの形とつながり（ER図）、見本データ |
| [API設計](docs/API設計.md) | 画面とサーバーのやりとり（どの URL に何を送り、何が返るか） |
| [非機能要件](docs/非機能要件.md) | 対応環境、性能、セキュリティ、アクセシビリティなど |
| [技術スタック](docs/技術スタック.md) | 使う技術と版の一覧、構成図、公開先、環境変数 |
| ┗ [フロントエンド](docs/技術スタック/フロントエンド.md)・[バックエンド](docs/技術スタック/バックエンド.md)・[データベース](docs/技術スタック/データベース.md)・[開発ツール](docs/技術スタック/開発ツール.md) | 分野ごとの技術・版・設定・コマンド |
| [モック](mock/README.md) | 画面の見た目と動きを確かめる試作品と、検証用のチェックリスト |

- `.md` の資料は、Cursor で開いて `Cmd + K` → `V` を押すと、見やすい表示（プレビュー）で読めます。

---

## 8. 進み具合

| Step | やること | 状態 |
|---|---|---|
| 1〜5 | 要件定義・画面設計・データ設計・モック・技術選定 | ✅ 済み |
| 6 | 環境構築（APIサーバー・データベース・画面） | ✅ 済み |
| 7 | API設計 | 読み取り・タスクの作成・編集・削除・置き場所の変更（D&D）の API は済み。チェックなどはこれから |
| 8 | 実装 | 見本データ・読み取りの API・ボード画面の表示・キーワード検索・タスクの作成（API と画面のモーダル S-02）・タスクの編集（API と画面のモーダル S-03）・タスクの削除（API と確認ダイアログ S-04）・ドラッグ＆ドロップでの並び替え（F-20〜F-22）は済み（イシュー #7・#9・#11・#15・#17・#19）。**次はチェックの付け外し（F-30〜F-32）** |
| 9 | テスト | 実装と一緒に書いている |
| 10 | 公開 | AWS（EC2＋RDS）で動くところまで済み（イシュー #39・#41・#43）。今は自分の IP からだけ開ける。誰でも触れる公開は、書き込みの回数制限（N-13）などを作ってから |

実装の順番と、それぞれの詳しい内容は [要件定義書](docs/要件定義書.md) の5章にあります。

---

## 9. AWS での構成とデプロイ

AWS の上で TaskBoard を動かす構成と、新しい版を載せる（デプロイする）やり方です。
AWS の資源は **Terraform**（設定をファイルに書いて、そのとおりに作る道具）で作り、サーバーへの準備と配置は `infra/deploy/` のスクリプトで行います。
設定の細かい値は書き写していません。下の「見るファイル」を開いてください。

### 9.1 構成

```mermaid
flowchart LR
    U["ブラウザ<br>（今は自分の IP だけ）"]
    subgraph EC2["EC2（サーバー1台）"]
        N["Nginx（80番）<br>画面のファイルを返す"]
        A["APIサーバー<br>Spring Boot<br>（中だけで待ち受け）"]
    end
    D[("RDS<br>PostgreSQL 17<br>（外への道がない場所）")]
    S["SSM パラメータストア<br>（パスワードの保管場所）"]
    U -->|"HTTP"| N
    N -->|"/api だけ中継"| A
    A -->|"暗号化して接続<br>（相手が本物かも確認）"| D
    A -.->|"起動のときにパスワードを読む"| S
```

| 部分 | 役目 | 見るファイル |
|---|---|---|
| EC2 | 画面と APIサーバーを動かすサーバー。Nginx が画面を返し、`/api` だけを APIサーバーへ中継する | `infra/terraform/main.tf`・`user_data.sh`（最初の準備）、`infra/deploy/taskboard.nginx.conf`・`taskboard.service` |
| RDS | データベース。公開の住所を持たず、EC2 からだけ接続できる | `infra/terraform/rds.tf` |
| SSM パラメータストア | データベースのパスワードを、暗号化して保管する | `infra/terraform/rds.tf`・`iam.tf` |
| 権限（IAM） | EC2 が読めるのは、アプリ用のパスワード1つだけ | `infra/terraform/iam.tf` |
| 設定の項目と初期値 | 大きさ・自動停止までの時間・切り替えなど。地域（東京）を変えるときに合わせる場所も、`variables.tf` の `region` の上に書いてある | `infra/terraform/variables.tf`、`terraform.tfvars.example` |
| apply のあとに出る情報 | 接続先・SSH のコマンドなど | `infra/terraform/outputs.tf` |

**守りの考え方**（1つ間違えても、次で止まるように重ねる）

- 画面（80番）と SSH（22番）は、自分の IP からだけ開ける。APIサーバーはサーバーの中だけで待ち受け、外からは直接届かない。
- データベースは公開の住所を持たず、外への道がない場所に置く。接続を許すのは EC2 だけで、通信は暗号化する。
- 1回に送れるデータは 10KB まで（超えると 413）。

### 9.2 パスワードの扱い

- パスワードは **SSM パラメータストアにだけ** 置きます。Terraform が自動で作り、Terraform の記録（state）にも残りません。
- APIサーバーは、起動するときに SSM から読み、**環境変数** `TASKBOARD_DB_PASSWORD` で受け取ります（`infra/deploy/start.sh`）。ファイルにもコマンドの引数にも書きません。
- 本番用の設定 `backend/src/main/resources/application-production.yml` は、**GitHub に上げません**（`.gitignore` で除外）。見本の `application-production.yml.example` を写して作ります。パスワードの欄には値を書かず、`${TASKBOARD_DB_PASSWORD}` だけを書きます。
- アプリはアプリ専用の DB ユーザーでつなぎます。管理者のパスワードは、EC2 からはふだん読めません（管理の作業のときだけ、変数 `allow_admin_password_read` を `true` にして apply し、一時的に許す。`iam.tf` は書き換えない）。

### 9.3 デプロイのやり方

必要なもの：AWS CLI・Terraform（`aws configure` 済み）、SSH の鍵、Java 25・Node.js 22（手元で組み立てるため）。
`apply`（AWS に作る・変える）は、必ず `plan` の内容と費用を確かめてから行います。

| 順番 | やること | 使うもの |
|---|---|---|
| 1 | AWS の資源を作る（初回だけ） | `infra/terraform/` で `terraform init` → `terraform plan` → `terraform apply`。自分の IP などは `terraform.tfvars`（見本は `.example`。GitHub に上げない） |
| 2 | アプリ専用の DB ユーザーを作る（初回だけ） | `infra/deploy/create-app-db-user.sh`（使い方はファイルの先頭）。前に変数 `allow_admin_password_read` を `true` にして apply し、終わったら `false` に戻して apply する |
| 3 | サーバーの中を準備する（初回だけ） | `infra/deploy/server-setup.sh`（swap・実行用ユーザー・systemd・Nginx。何度流しても同じ結果。`--undo` で元に戻す） |
| 4 | 本番用の設定を作る（初回だけ） | `application-production.yml.example` を写して `application-production.yml` を作り、接続先を `terraform output` の値に置き換える |
| 5 | 新しい版を載せる（毎回） | `bash infra/deploy/deploy.sh <EC2のIP>`。手元で組み立てて送り、切り替えて起動する |
| 6 | 前の版に戻す（必要なとき） | `bash infra/deploy/deploy.sh <EC2のIP> --rollback` |

- 順番2より前（EC2 を作ったあと、最初に SSH するとき）に、SSH の指紋を記録します。やり方は `infra/deploy/deploy.sh` の先頭にあります。EC2 を作り直したときも、記録し直します。
- `deploy.sh` は、`backend/`・`frontend/` にコミットしていない変更があると止まります（どの版を送ったか、コミットで分かるようにするため）。
- 新しい版が起動しなければ、自動で前の版に戻ります。
- データベースへの接続の確かめ方は `infra/db-connect-test.sh` にあります。

### 9.4 費用と、止め方の注意

- **無料ではありません。** RDS は動かしている間ずっと料金がかかります（使わないときは停止か削除）。予算の上限と通知を AWS に設定してあります。
- **EC2 は、起動するたびに一定の時間で自動で停止します**（消し忘れ対策。削除ではなく停止）。時間は `variables.tf` の `auto_stop_minutes` で決めています。
- **EC2 を起動し直すと、公開の IP が変わります**（固定の IP は使っていない）。新しい IP は AWS CLI（`aws ec2 describe-instances`）で調べます（`terraform output` は、記録を取り直すまで古い IP を出す）。アプリは自動で起動します。
- SSH の接続先が本物かは、初回に記録した指紋で照合します（`deploy.sh` の先頭の説明を参照）。
