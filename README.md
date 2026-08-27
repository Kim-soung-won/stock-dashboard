# STOCK ARCADE

키움증권 OpenAPI 기반 **실시간 시세 대시보드 + 계좌/주문 연동 + 모의투자 경쟁**(여러 명이
각자 100만원 시드로 실시간 시세로 겨루는 페이퍼 트레이딩). pnpm 워크스페이스 모노레포.

```
apps/api        NestJS BFF (토큰·REST 프록시·단일 WS 세션·주문 저널) + Prisma/Postgres — :4000
apps/web        React + Vite 대시보드 (FSD 4계층) — :5173
packages/*      BFF↔web 공용 zod 계약 · 키움 코드 카탈로그
```

## 요구사항

- **Node ≥ 20**, **pnpm 10** (`corepack enable` 로 활성화 가능)
- **Supabase(또는 PostgreSQL)** — 경쟁·주문 저널·관심종목 등 저장소
- **키움 OpenAPI 자격증명** — https://openapi.kiwoom.com 에서 발급(실전/모의 앱키가 다름).
  `KIWOOM_ENV=mock` 이라도 모의투자용 앱키·시크릿이 필요하다.

## 빠른 시작

```bash
# 1) 의존성 설치
pnpm install

# 2) 환경변수 — 루트에 .env 하나만 쓴다
cp .env.example .env
#   KIWOOM_APP_KEY / KIWOOM_SECRET_KEY (필수)
#   DATABASE_URL / DIRECT_URL          (필수, Supabase Connection string)
#   나머지는 기본값으로 동작

# 3) DB 스키마 적용 (최초 1회, 이후 스키마 변경 시)
pnpm db:migrate

# 4) 개발 서버 실행 — 공용 패키지 빌드 후 api(4000) + web(5173) 동시 기동
pnpm dev
```

브라우저에서 **http://localhost:5173** 접속.

| 주소 | 설명 |
| --- | --- |
| http://localhost:5173 | 웹 대시보드 |
| http://localhost:4000 | BFF (API) |
| http://localhost:4000/docs | Swagger UI (API 계약) |

> **다른 기기(폰 등)에서 접속**: dev 서버가 LAN 에도 바인딩되어 있어(`vite server.host`),
> `pnpm dev` 실행 시 콘솔에 찍히는 `Network: http://<IP>:5173` 주소로 같은 네트워크의
> 기기에서 열 수 있다. macOS 방화벽이 node 수신 연결을 물으면 허용한다.

## 배포 (Docker · 리눅스 서버)

외부에 여는 포트는 **10888 하나**다. nginx(web)가 정적 산출물을 서빙하고 같은 오리진의
`/api`·`/ws` 를 내부 api 컨테이너로 리버스 프록시한다. DB 는 외부(Supabase Postgres)라
컨테이너로 띄우지 않고 `.env` 의 URL 로 붙는다.

```bash
# 1) 환경변수 (서버에서도 루트 .env 하나만 쓴다)
cp .env.example .env    # 키움 키 · SESSION_SECRET · DATABASE_URL/DIRECT_URL 채우기

# 2) 빌드 후 기동 (마이그레이션은 api 컨테이너 시작 시 자동 적용)
docker compose up -d --build

# 접속: http://<서버IP>:10888
```

### 패치 배포 (이미지 버전 교체)

이미지 태그는 `docker-compose.yml` 에서 `${TAG:-latest}` 로 매긴다. 패치마다 버전을 올려
그 버전으로 이미지를 다시 빌드·기동하려면 `release` 스크립트를 쓴다 — **버전은 루트
`package.json` 의 semver** 를 기준으로 한다.

```bash
pnpm release          # 패치 bump (0.1.0 → 0.1.1) 후 그 태그로 빌드·재기동, latest 갱신
pnpm release:minor    # 0.1.x → 0.2.0
pnpm release:major    # → 1.0.0
TAG=0.3.0 pnpm release # bump 없이 명시한 버전으로

# 롤백: 이전 버전 태그로 다시 올린다(이미지가 남아 있으면 재빌드 없이)
TAG=0.1.0 docker compose up -d
```

- 스크립트는 `package.json` 버전만 올린다(git 커밋·태그는 만들지 않는다) — **버전 bump 는
  직접 커밋**해서 배포된 버전을 이력에 남긴다.
- 이미지는 `stock-api:<버전>`·`stock-web:<버전>` 로 태깅되고, `latest` 도 최신으로 갱신된다.

| 파일 | 역할 |
| --- | --- |
| `Dockerfile.api` | 패키지→BFF 빌드, 런타임에 `prisma migrate deploy` 후 기동 (내부 :4000) |
| `Dockerfile.web` | 프론트 빌드 → nginx 로 정적 서빙 (:10888) |
| `docker/nginx.conf` | SPA 폴백 + `/api`·`/ws`(WebSocket) 프록시 |
| `docker-compose.yml` | web(10888 공개) + api(내부) 두 서비스 |

> 운영 도메인이 있으면 `.env` 의 `WEB_ORIGIN` 을 그 주소(예: `https://stock.example.com`)로
> 두는 것을 권장한다. 프록시로 같은 오리진이라 CORS 상 필수는 아니다. HTTPS 는 이 앞단에
> 별도 리버스 프록시(Caddy/Traefik 등)를 두거나 `nginx.conf` 에 인증서를 추가해 처리한다.

## 명령

```bash
pnpm dev            # 패키지 빌드 후 api + web 동시 실행
pnpm dev:api        # BFF 만 (:4000)
pnpm dev:web        # 웹 만 (:5173)

pnpm build          # 패키지 → 앱 순서로 빌드
pnpm typecheck      # 전체 워크스페이스 타입체크
pnpm test           # vitest (api / web)

pnpm db:migrate     # Prisma 마이그레이션 (루트 .env 필요)
pnpm db:generate    # Prisma 클라이언트 재생성
```

## 환경변수

루트 `.env` 하나만 쓰고 커밋하지 않는다(`.env.example` 만 커밋). 전체 목록은 `.env.example` 참고.

| 변수 | 필수 | 설명 |
| --- | --- | --- |
| `KIWOOM_APP_KEY`·`KIWOOM_SECRET_KEY` | ✅ | 키움 OpenAPI 자격증명 |
| `DATABASE_URL`·`DIRECT_URL` | ✅ | Supabase Postgres (앱 런타임 / 마이그레이션) |
| `KIWOOM_ENV` | | `mock`(기본) / `real`. **real 은 실제 주문이 체결된다** |
| `ACCOUNT_ENABLED` | | 실계좌 조회(잔고·미체결) 스위치. `false` 면 끔(기본 활성) |
| `SESSION_SECRET` | | 경쟁 로그인 토큰(HMAC) 서명 키. 운영에서 교체 |
| `PORT`·`WEB_ORIGIN`·`KIWOOM_RPS` | | 기본값 있음 |

## 더 보기

- [`CLAUDE.md`](./CLAUDE.md) — 설계 원칙·제약(키움 API 규약)·코드 배치 규칙
- [`docs/`](./docs/) — [기능 현황](./docs/FEATURES.md) · [변경 이력](./docs/CHANGELOG.md) ·
  [ERD](./docs/ERD.md) · [설계 배경(ARCHITECTURE)](./ARCHITECTURE.md)
- 각 앱 기능 목록: [`apps/api/CLAUDE.md`](./apps/api/CLAUDE.md) · [`apps/web/CLAUDE.md`](./apps/web/CLAUDE.md)

## 설계상 반드시 지킬 것 (요약)

- 브라우저는 키움을 직접 부르지 않는다 — appkey/토큰은 BFF 에만 있다.
- 실시간은 WebSocket, REST 폴링 금지(유량 초과로 막힌다).
- 키움 값 정규화(부호·단위)는 BFF mapper 에서만 — 프론트에는 camelCase·number·원 단위만.
- 경쟁(페이퍼)과 실계좌는 완전히 분리 — 경쟁의 현금·보유·체결은 우리 DB 가 진실이다.

자세한 근거는 `CLAUDE.md` 와 `ARCHITECTURE.md`.
