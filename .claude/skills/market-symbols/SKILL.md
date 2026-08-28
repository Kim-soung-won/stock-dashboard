---
name: market-symbols
description: 종목 마스터(SymbolCache) 도메인 — 종목 목록·이름 검색·시가총액 순위가 어떻게 동작하는지 가이드. `SymbolCache` 테이블, 키움 `ka10099`(종목정보 리스트), 종목명/코드 검색, 시가총액(marketCap) 순위, 종목 마스터 캐시/워밍업/TTL, `marketCapOf` 파생, ETF 제외를 다루거나, `GET /api/market/symbols`·`/symbols/search`·`/ranking/marketCap` 를 수정할 때 읽는다. `market/market.service.ts`·`market.mapper.ts`·`prisma/schema.prisma` 의 SymbolCache 를 건드리는 작업에 적용된다.
---

# 종목 마스터 도메인 (SymbolCache)

`SymbolCache` 는 **키움 종목정보(ka10099)를 우리 DB 에 담아둔 하루살이 캐시**다. 종목은 정적
데이터라 매 요청 키움으로 조회하면 유량(`1700`/`1701`/`1702`)만 태운다 — **하루 한 번만 받아
DB 로 답한다.** 세 기능이 이 캐시로만 응답한다: 종목 목록·이름 검색·**시가총액 순위**.

핵심 원본/코드:
- 테이블: `apps/api/prisma/schema.prisma` `model SymbolCache`
- 서비스(쓰기·읽기): `apps/api/src/market/market.service.ts`
- 순수 변환(파생·정렬): `apps/api/src/market/market.mapper.ts` (`marketCapOf`·`rankSymbolMatches`·`toSymbols`)

## 테이블 스키마

| 컬럼 | 타입 | 의미 |
| --- | --- | --- |
| `market` | String | 시장 구분 `kospi`/`kosdaq`/`etf`. **복합 PK 일부** |
| `code` | String | 종목코드 6자리. **복합 PK 일부** |
| `name` | String | 종목명 |
| `lastPrice` | Int? | **전일종가(원)** — ka10099 `lastPrice`. 시총 순위 표시가로도 씀 |
| `listCount` | BigInt? | 상장주식수. Int(≈21억) 초과라 BigInt |
| `marketCap` | BigInt? | **파생값 = 상장주식수 × 전일종가**. DB 가 정렬하려고 저장 |
| `updatedAt` | DateTime `@updatedAt` | TTL(신선도) 판정 |

- `@@id([market, code])` — 복합 기본키 (이유는 아래 함정 1)
- `@@index([market, marketCap])` — 시총 순위 정렬 전용

## 데이터 소스 — 키움 `ka10099`

- ka10099 는 **이 TR 만 예외적으로 응답이 camelCase** (`list[].code/name/marketName/listCount/lastPrice`). 나머지 TR 은 snake_case.
- `listCount`/`lastPrice` 는 **0-padding 된 부호 포함 16자리 문자열** → `parseAmount()` 로 파싱.
- 전 종목을 받으려면 **연속조회**가 필요 → `KiwoomRestClient.callAll('ka10099', { mrkt_tp }, page => page.list)`.
- `mrkt_tp` 매핑: `MARKET_TP` 상수 (코스피=`0`, ETF=`8`, 코스닥은 상수 참조). **주의: 시장 구분이 배타적이지 않다** (함정 1).

## 쓰기 경로 (채우기)

`market.service.ts`:
- **워밍업**: `onModuleInit → warmSymbolCache()` 가 부팅 시 `SEARCHABLE_MARKETS`(`kospi`,`kosdaq`,`etf`)를 **순차로** 데운다. 진행 중인 워밍업은 `symbolWarmUp` 프라미스로 **공유**(첫 타이핑에 검색이 몰려 같은 ka10099 를 동시 다발로 부르지 않게).
- **신선도 판정**(`getSymbols`): `updatedAt` 이 **TTL 24시간**(`SYMBOL_CACHE_TTL_MS`) 안이고 `hasDerived`(marketCap 이 전부 null 은 아님)이면 키움을 **안 부르고** 캐시로 답한다. 파생 칼럼 추가 전 옛 캐시는 TTL 안이어도 재적재.
- **적재**: `$transaction` 으로 종목마다 `upsert` — `where: { market_code: { market, code } }`, `create`/`update` 에 `name`·`lastPrice`·`listCount`·`marketCap`.

## 읽기 경로 (요청 시엔 DB 만, 키움 호출 없음)

| 엔드포인트 | 서비스 | 로직 |
| --- | --- | --- |
| `GET /api/market/symbols?market` | `getSymbols` | `findMany({ where: { market } })` — 전체 목록 |
| `GET /api/market/symbols/search?keyword,limit` | `searchSymbols` | `code`/`name` `contains`(insensitive) OR 로 후보 **~1000건**(`SYMBOL_SEARCH_MAX*20`) → `rankSymbolMatches` 가 관련도 정렬 → 상위 **50**(`SYMBOL_SEARCH_MAX`) |
| `GET /api/market/ranking/marketCap?market` | `getMarketCapRanking` | ETF 코드 먼저 읽고 → `market in […] AND marketCap≠null AND code notIn(ETF)` `orderBy marketCap desc` `take 100`(`MARKET_CAP_RANKING_SIZE`) |

세 경로 모두 **캐시가 비면 `warmSymbolCache()` 를 배경 킥하고 "지금 있는 것"으로 즉답**한다(입력창이 멈춘 것처럼 보이지 않게 — 다음 요청부터 채워진 걸로).

## `marketCapOf` (파생식) — `market.mapper.ts`

```ts
marketCapOf(row) = shares × close   // shares=parseAmount(listCount), close=parseAmount(lastPrice)
// shares/close 가 null 이거나 0 이면 null (ETF·신규상장 등)
```

## 함정 / 설계 결정 (여기가 핵심)

1. **복합키 `(market, code)` 인 이유** — ka10099 의 시장 구분이 **배타적이지 않다.** 같은 코드가
   코스피 목록에도 ETF 목록에도 나온다. 코드 단일키로 캐시하면 나중 조회가 앞을 덮어써
   **"같은 요청이 호출마다 다른 개수를 주는"** 버그가 난다 → 반드시 시장까지 묶어 저장/조회.
2. **`marketCap` 을 파생 저장하는 이유** — 키움에 **국내 시가총액 순위 TR 이 없다**(미국만
   `usa20550`). `상장주식수 × 전일종가` 로 직접 계산해 저장해야 DB 가 `ORDER BY marketCap` 으로
   정렬·상한을 처리한다(전 종목을 앱 메모리로 끌어올 수 없다). **전일 종가 기준이라 장중엔
   순위가 안 움직인다.**
3. **ETF 제외는 `market='etf'` 필터만으론 부족** — 코스피/코스닥 목록에 ETF 가 섞여 오므로
   (함정 1), **ETF 목록의 코드를 따로 읽어 `notIn` 으로 뺀다.**
4. **BigInt** — `listCount`·`marketCap` 은 Int 초과(삼성전자 상장주식 ≈60억, 시총 수백조). BigInt
   저장, 프론트로는 `Number` 변환해 내려준다.
5. **캐시는 진실이 아니다** — 원본은 키움 ka10099. `lastPrice` 는 **전일종가**라 실시간이 아니다.
   (경쟁 포트폴리오 평가의 *현재가* 는 이걸 쓰지 않고 pricebook 의 실시간 `0B` 틱을 쓴다 —
   단, pricebook 이 새 보유 종목을 시딩할 때 `getQuote` 초기값으로만 참고.)
6. **`normalizeStockCode`** — 코드 표기가 계열마다 다르다(`005930` / `039490_NX` / 계좌 `A005930`).
   캐시 키·매칭 전에 정규화한다(안 하면 조용히 미스매치).

## 바꿀 때 규칙

- 컬럼을 추가/변경하면: `schema.prisma` → `pnpm db:migrate` → `toCachedSymbol`/`toSymbols` 매퍼 →
  읽기 경로. 파생값(marketCap 류)은 **적재 시 함께 계산해 저장**해야 DB 가 정렬할 수 있다
  (읽을 때 앱에서 계산하면 전 종목을 못 끌어온다).
- 순수 변환(`marketCapOf`·`rankSymbolMatches`)은 `market.mapper.spec.ts` 로 계약을 고정한다 —
  0-padding 파싱·null 규칙·관련도 정렬을 박제 말고 계약만.
- 시장 구분을 추가하면 `MARKET_TP`·`SEARCHABLE_MARKETS`·`RANKING_MARKET_TP` 세 상수를 함께 본다.
