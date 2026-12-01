# 하나투어 항로 모니터

[대시보드 열기](https://yangsiri75-pixel.github.io/hanatour-price-monitor/)

부산에서 부관훼리로 출발하는 하나투어 후쿠오카·벳부·유후인 4일 상품을 추적합니다. 날짜를 선택하면 성인·아동·유아 요금, 잔여석, 출발확정 여부와 수집 시점별 가격을 볼 수 있습니다. 가격과 좌석은 화면에 표시된 한국시간의 관측값입니다.

## 화면 사용

- 처음에는 오늘 이후 출발일을 보여줍니다. 출발월·상태를 선택하거나 낮은 가격순으로 정렬해 후보를 좁힙니다. ‘과거 기록 포함’을 켜면 마지막 수집에서 빠진 출발일도 조회할 수 있습니다.
- 달력에서 날짜별 성인가를 만원 단위로 비교합니다. 날짜를 누르면 상세 화면에 정확한 원 단위 금액과 하나투어 상품 링크가 표시됩니다.
- 최근 수집 결과에서 가격·출발일·좌석 변화의 상세 내역을 펼칠 수 있습니다. 누적 변동 기록에서는 지난 수집분을 확인하거나 전체 관측값을 엑셀용 CSV로 저장할 수 있습니다.
- ‘다시 불러오기’는 마지막으로 게시된 수집본을 엽니다. 게시된 기록이 24시간 이상 지나면 수집 지연을 표시합니다.

## 수집과 게시

GitHub Actions가 매일 한국시간 08:07, 16:07에 수집을 예약합니다. 실제 시작 시각은 GitHub 실행 대기열에 따라 달라집니다. 공개 상품 목록을 조회한 뒤 전체 응답과 이전 이력의 일관성을 검사하고, 검증된 결과로 Pages를 갱신합니다. 오류가 발생하면 마지막으로 성공한 게시본을 계속 볼 수 있습니다.

- [가격 수집 실행 내역과 수동 실행](https://github.com/yangsiri75-pixel/hanatour-price-monitor/actions/workflows/monitor.yml)
- [대시보드 배포 내역](https://github.com/yangsiri75-pixel/hanatour-price-monitor/actions/workflows/pages.yml)

수집 대상과 조회 기간은 `config.json`에서 관리합니다. 가격 이력은 `data/history.csv`, 최근 출발일은 `data/latest.json`, 직전 수집과의 차이는 `data/changes.json`에 저장합니다. 두 수집 사이에 관측되지 않은 가격은 알 수 없습니다.

메일 알림은 기본으로 꺼져 있습니다. 운영자가 메일을 사용할 때 저장소의 Actions secrets에 `SMTP_USER`, `SMTP_PASS`, `MAIL_TO`를 등록하고 Actions variable `ENABLE_MAIL`을 `true`로 설정합니다. 화면 조회와 가격 수집에는 메일 설정이 필요하지 않습니다.

## 인계 및 로컬 조회

저장소를 내려받고 `dist/index.html`을 브라우저로 열면 동봉된 수집본을 조회할 수 있습니다. 최신 원본 파일로 로컬 화면을 다시 만들 때는 저장소 루트에서 Python 3.12로 다음 명령을 실행합니다.

```sh
python scripts/build_data.py data
```

별도 계정에 인계하는 경우 해당 저장소의 Pages 배포 소스를 **GitHub Actions**로 설정합니다. 이전 저장소에서 만든 바로가기는 원래 계정의 주소를 계속 가리킵니다.
