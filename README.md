# 필론즈페이먼츠 메인페이지

정적 파일은 `public/`, 상담 접수용 Cloudflare Pages Function은 `functions/api/consultations.js`에 있습니다. 별도 프런트엔드 빌드 과정은 없습니다. 페이지는 로컬 이미지와 Pretendard 가변 웹폰트를 사용합니다.

## 로컬 실행

Node.js 22.18 이상과 npm을 사용합니다. 저장소 루트에서 다음 명령을 실행합니다.

```sh
npm ci
npm run db:local
npm run dev
```

[로컬 메인페이지](http://127.0.0.1:8788/)에서 확인합니다. HTML 파일을 직접 열면 모듈과 API를 사용할 수 없습니다. 로컬 DB는 `.wrangler/`에 저장되고 초기화 명령을 다시 실행해도 기존 행은 유지됩니다. `wrangler.local.jsonc`의 DB ID는 로컬 실행 전용입니다.

- `npm test`는 SQLite 메모리 DB와 모의 Telegram 응답으로 저장, 검증, 재시도, 알림 실패를 검사합니다.
- `npm run test:ui`는 로컬 서버를 실행한 상태에서 다른 터미널에서 실행합니다. 설치된 Chrome으로 화면 너비 9종과 상담 흐름을 확인합니다. 이 테스트는 상담 POST를 가로채므로 실제로 접수하지 않습니다.
- 실제 로컬 알림 테스트가 필요할 때만 `.dev.vars.example`을 `.dev.vars`로 복사하고 테스트용 봇 정보를 넣은 뒤 서버를 다시 시작합니다. 브라우저에서 직접 제출하면 설정한 대화방으로 알림이 전송됩니다.

## Cloudflare Pages 연결

1. Cloudflare D1에 운영 DB를 생성합니다. 해당 DB 콘솔에서 [초기 스키마](migrations/0001_consultations.sql)의 SQL을 실행합니다.
2. GitHub 저장소의 `main` 브랜치를 Pages에 연결합니다. 루트는 저장소 최상위, 프레임워크는 없음, 빌드 명령은 공란, 출력 디렉터리는 `public`으로 지정합니다. 저장소의 `functions/`도 함께 배포합니다.
3. Pages 운영 환경에 아래 바인딩과 비밀값을 등록합니다. 미리보기 환경에서 실제 신청과 알림이 섞이지 않도록 별도 테스트 DB와 봇을 사용합니다.

| 항목 | 종류 | 값 |
| --- | --- | --- |
| `DB` | D1 바인딩 | 1단계에서 만든 데이터베이스 |
| `TELEGRAM_BOT_TOKEN` | Secret | 알림 봇의 토큰 |
| `TELEGRAM_CHAT_ID` | Secret | 담당자 본인과 봇의 1:1 대화 ID |

4. 기존 설정도 수신처가 본인과 봇의 1:1 대화인지 확인합니다. 그룹이나 채널 ID를 지정하면 해당 대화의 참여자에게 고객 정보가 공개될 수 있습니다. 설정을 저장한 뒤 다시 배포합니다. Pages 임시 주소에서 가상 정보로 테스트 신청 1건을 제출한 후 본인 대화에만 알림이 오고 D1 행과 Telegram 접수 번호가 일치하는지 확인합니다.

## 상담 확인

신규 상담은 Telegram 알림 한 건에서 확인합니다. 별도 명령어 없이 성명, 전화번호 전체, 사업자 종류, 업종, 선택한 솔루션, 기타 입력 내용(선택 시), 동의 여부, 한국 시간 기준 접수 일시와 접수 번호를 볼 수 있습니다. 기존 신청 건은 다시 보내지 않습니다.

필요한 경우 D1 콘솔에서 접수 번호로 대조합니다. `created_at`은 UTC입니다.

```sql
SELECT id, datetime(created_at, '+9 hours') AS received_kst,
       name, phone, business, industry, solutions, other, notification_status
FROM consultations
WHERE id = '여기에 알림의 접수 번호 입력';
```

D1 저장이 성공하면 고객에게 접수 완료를 표시합니다. 알림 실패 시에도 접수는 유지되며 자동 재전송은 하지 않습니다. 누락 여부는 아래 쿼리로 확인합니다.

```sql
SELECT id, created_at, notification_status
FROM consultations
WHERE notification_status <> 'sent'
ORDER BY created_at DESC;
```

| 상태 | 의미 |
| --- | --- |
| `pending` | 알림 전송 또는 상태 기록이 끝나지 않음 |
| `sent` | Telegram API가 성공 응답을 반환함 |
| `failed` | Telegram API 오류 또는 시간 초과 |
| `unconfigured` | 봇 토큰이나 대화방 ID가 없음 |

같은 신청을 네트워크 오류로 재시도하면 같은 접수 번호를 사용합니다. 같은 전화번호로 10분 동안 새 신청을 3건까지 받습니다. 공개 운영 시 대량 요청에 대비해 Cloudflare에서 `POST /api/consultations` 경로의 요청 제한을 별도로 설정할 수 있습니다.

## 검색 노출과 광고 전환

- 대표 주소는 `https://pylonzpay.com/`입니다. [메인 페이지](public/index.html)에 검색 서비스 소유 확인 태그, 공유 정보, WebSite와 Organization 데이터를 넣었습니다. [사이트맵](public/sitemap.xml)에는 독립 URL이 있는 메인페이지만 포함합니다. [헤더 설정](public/_headers)은 Pages 기본 주소와 미리보기 주소에 `noindex`를 적용합니다.
- [방문 분석 스크립트](public/analytics.js)는 `pylonzpay.com`과 `www.pylonzpay.com`에서 실행합니다. GTM 컨테이너 `GTM-W56JMSR8`에서 Google 태그 `AW-17932138180`을 초기화하므로 별도의 gtag.js를 추가하지 않습니다. 자바스크립트를 끈 방문자를 위한 GTM iframe은 HTML에 포함됩니다.
- 상담 API의 성공 응답을 받으면 Google Ads 문의 전환과 네이버 `lead`를 각각 호출합니다. 기존 GTM의 아임웹 팝업, 링크 및 `/device` 경로용 트리거는 새 페이지 구조와 다릅니다. GTM에서 해당 트리거를 교체할 때 동일한 문의 전환을 중복 등록하지 않도록 확인하세요.
- `npm run test:ui`는 로컬 Pages 응답과 모의 태그로 정상 접수와 저장 실패를 비교합니다. 실제 배포 후에는 운영 도메인에서 Google Tag Assistant와 네이버 전환 검수 도구로 수신 여부를 확인하세요. 브라우저 차단 설정 등으로 광고 집계와 D1 접수 건수가 다를 수 있습니다.

## 공개 전 확인 사항

- [이용약관](public/terms.txt)과 [개인정보처리방침](public/privacy.txt)은 홈페이지의 정보 제공과 상담 신청에 적용합니다. [상담 수집·이용 동의문](public/consent.txt)은 신청 양식에서 별도로 표시합니다. 문구 변경 시 두 개인정보 관련 문서의 일치 여부를 확인하고 [공유 설정](public/options.js)의 `consentVersion`도 갱신합니다.
- 공개 전 개인정보 보호책임자, 적용일, 실제 처리위탁 범위, Cloudflare와 Telegram 등 외부 서비스의 국외 이전 여부와 해당 시 이전 근거·국가·수령자 및 연락처·항목·시기·방법·목적·보유 기간·거부 절차를 확인해 방침과 필요한 동의 절차를 확정합니다. 상담 완료나 취소는 자동으로 기록되지 않습니다. 담당자가 D1과 Telegram 양쪽에서 파기 대상 자료를 직접 정리해야 합니다.
- 메뉴와 더보기는 메인 내 상세 영역 또는 안내 팝업으로 연결합니다. 별도 상세 페이지는 포함하지 않습니다. 화면의 실적 수치는 원본 캡처 기준 고정값입니다.
- Google Play는 제공된 드림페이 검색 링크, App Store는 제공된 앱 상세 링크입니다. 하단 SNS 아이콘은 필론즈 인스타그램, 유튜브 쇼츠, 네이버 블로그, 페이스북을 새 탭에서 엽니다.
- 기존 상담 고객 데이터, 운영 환경 비밀값, 기존 아임웹 접속 정보는 저장소에 포함하지 않습니다.
