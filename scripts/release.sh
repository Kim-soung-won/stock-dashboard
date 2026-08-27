#!/usr/bin/env bash
#
# 패치 릴리스 — 이미지 버전을 올려 교체한다.
#
#   scripts/release.sh            # 패치 bump (0.1.0 → 0.1.1)
#   scripts/release.sh minor      # 마이너 (0.1.1 → 0.2.0)
#   scripts/release.sh major      # 메이저
#   TAG=0.3.0 scripts/release.sh  # bump 없이 명시한 버전으로 빌드·배포
#
# 하는 일: 루트 package.json 버전을 올리고 → 그 버전 태그로 두 이미지를 빌드 →
# latest 로도 태깅(기본 참조·롤백용) → 새 버전으로 컨테이너를 재기동한다.
# 버전 bump 는 package.json 만 고친다(git 커밋·태그는 만들지 않는다 — 커밋은 사람이).
set -euo pipefail

cd "$(dirname "$0")/.."

# TAG 를 직접 주면 bump 하지 않고 그 버전으로 배포한다.
if [ -z "${TAG:-}" ]; then
  BUMP="${1:-patch}"
  npm version "$BUMP" --no-git-tag-version >/dev/null
  TAG="$(node -p "require('./package.json').version")"
  echo "▶ 버전 bump: $TAG (package.json — 커밋은 직접 해주세요)"
else
  echo "▶ 지정 버전으로 배포: $TAG (bump 생략)"
fi

echo "▶ 이미지 빌드: stock-api:$TAG / stock-web:$TAG"
TAG="$TAG" docker compose build

echo "▶ latest 태깅(기본 참조·롤백용)"
docker tag "stock-api:$TAG" stock-api:latest
docker tag "stock-web:$TAG" stock-web:latest

echo "▶ 재기동"
TAG="$TAG" docker compose up -d

echo "✔ 배포 완료 — stock-api:$TAG / stock-web:$TAG (latest 갱신)"
echo "  롤백: TAG=<이전버전> docker compose up -d"
