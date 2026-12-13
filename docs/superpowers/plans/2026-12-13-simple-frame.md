# 심플 프레임 (새 기본 테마) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 기존 `basic` 테마를 승인된 심플 프레임(머리글 DOTORI와 날짜, 세로 DOTORI, 두 줄 문구, 다람쥐 한 마리)으로 바꾸고, 숲 초록과 크림 테마 카드, 새 8색 팔레트를 붙인다.

**Architecture:** 배치와 색 결정은 DOM 없는 순수 함수 파일 `src/lib/simpleFrame.ts`에 두고 vitest로 검증한다. 캔버스 그리기는 `src/lib/simpleFrameDraw.ts`가 맡고, `compose.ts`는 `decor.theme === 'basic'`일 때 이 둘을 부른다. 촬영 화면과 프레임 고르기 화면은 기존 `cellRects`를 그대로 쓰고, 새 배치는 칸 비율을 기존과 같게(1% 이내) 맞춘다.

**Tech Stack:** React 19, TypeScript, Vite 8, Canvas 2D, zustand, vitest 5(새로 추가).

**Spec:** `docs/superpowers/specs/2026-12-13-simple-frame-design.md` (시안과 원본 그림: `docs/superpowers/specs/2026-12-13-simple-frame-assets/`)

## Global Constraints

- 사진 칸 안에는 다람쥐, 글씨, 장식이 들어가지 않는다.
- 새 배치의 칸 가로세로 비율은 같은 레이아웃의 기존 `cellAspect(layout)`와 1% 이내로 같다.
- 다람쥐와 마지막 칸 사이는 16px 이상, 다람쥐에는 그림자가 없다.
- 날짜는 그림에 박지 않고 `opts.date`(기본 오늘)로 그린다. 형식 `YYYY.MM.DD`.
- 기본 문구는 두 줄 `remember us` / `just like this`, 그 아래 `DOTORI 4CUT`.
- 글꼴: Outfit Bold(DOTORI 머리글), Outfit Regular(`4CUT PHOTO`, 세로 `DOTORI`, `DOTORI 4CUT`), DM Mono Regular(날짜), Instrument Serif Italic(기본 문구), Pretendard 500(사용자 문구).
- 색: 숲 초록 `#3e5442`(글씨 `#f4ecdc`, 칸 `#f3ebdd`, 포즈 카메라), 크림 `#f6efe4`(종이 질감, 글씨 `#7b481e`, 칸 `#e9e2d5`, 포즈 브이). 연한 글씨는 글씨색 60%(어두운 바탕) 또는 55%(밝은 바탕) 불투명.
- 팔레트 순서와 값: 하양 `#ffffff`, 크림 `#f6efe4`, 세이지 `#c7cfb7`, 흐린 하늘 `#cfdbe2`, 말린 장미 `#e8cfc8`, 숲 초록 `#3e5442`, 남색 `#2d3a4f`, 먹색 `#2e2c29`.
- 다람쥐 그림은 승인된 원본을 줄이기만 한다. 다시 그리거나 색을 바꾸지 않는다.
- 기존 테마 네 개(forest, campus, retro, autumn)의 그림, 배치, 아래쪽은 바꾸지 않는다.
- UI 문구, 커밋 메시지에 가운데 점 문자를 쓰지 않는다. 커밋에 Claude 공동 작성자 줄을 넣지 않는다.
- 작업은 `feat/simple-frame` 브랜치에서 한다.

## Review Focus

1. 사용자 문구가 띄어쓰기 없는 긴 영문이나 이모지일 때도 다람쥐 영역을 넘지 않고 "…"로 끝난다. (Task 2 `fitFooterText` 테스트)
2. 배경 사진이 중간 밝기일 때 글씨 색이 샘플한 밝기로 정해져 읽힌다. 기준값 0.18 경계 양쪽을 테스트한다. (Task 2 `simpleStyle` 테스트)
3. GIF와 WebM 저장 첫 프레임부터 새 글꼴로 그려진다. 글꼴 로드가 합성 안에서 끝나야 한다. (Task 4 검증 단계)
4. 8컷 모드에서 칸 순서와 `shotIndex`가 기존 `cellRects`와 같아서 사진이 제자리에 들어간다. (Task 1 테스트)
5. 테마 카드나 색을 누르면 올렸던 배경 사진이 지워지고, 배경 사진을 올리면 새 틀 위에 깔린다. (Task 5 검증 단계)

---

### Task 1: 테스트 도구와 새 배치 계산

**Files:**
- Modify: `package.json` (devDependency `vitest@^5.1.2`, script `"test": "vitest run"`)
- Create: `vitest.config.ts` (vite 설정의 `@` 별칭만 복사, `environment: 'node'`)
- Create: `src/lib/simpleFrame.ts`
- Test: `src/lib/simpleFrame.test.ts`

**Interfaces:**
- Produces:
  - `interface SimpleStrip { x: number; w: number; scale: number }` 머리글, 세로 글씨, 아래 문구, 다람쥐를 하나씩 가진 세로 띠 영역
  - `interface SimpleGeometry { strips: SimpleStrip[]; cells: CellRect[]; cellsBottom: number; headerBaseline: number; poses: Rect[]; footerText: Rect[] }` (`poses`와 `footerText`는 `strips`와 같은 순서)
  - `simpleGeometry(layout: Layout, eightShotMode?: boolean, poseAspect?: number): SimpleGeometry` (`poseAspect`는 포즈 그림의 너비/높이, 기본 1)
  - `frameCellRects(layout: Layout, eightShotMode: boolean, theme: ThemeId): CellRect[]` (`basic`이면 `simpleGeometry(...).cells`, 아니면 `cellRects`)

배치 값(px, 레이아웃 좌표). `cellW`는 띠 너비에서 좌우 여백과 열 간격을 뺀 값을 열 수로 나누고, `cellH = Math.round(cellW / cellAspect(layout))`.

| 레이아웃 | 띠 | left | right | top | gap(행) | colGap | scale | 포즈 높이 |
|---|---|---|---|---|---|---|---|---|
| 1x4 | 1개, 600 | 66 | 40 | 100 | 16 | 0 | 1 | 196 |
| 2x4 | 2개, 600씩 (x=0, 600) | 66 | 40 | 112 | 16 | 0 | 1 | 196 |
| 2x3 | 1개, 1200, 칸 2열 | 110 | 70 | 112 | 24 | 24 | 1.2 | 230 |

- 2x4는 띠마다 칸 한 열(4행). 칸 순서는 기존과 같이 행 우선(r0c0, r0c1, r1c0 …)이고 `shotIndex`는 기존 `cellRects`의 같은 위치 값을 그대로 쓴다.
- `headerBaseline = top - 46 * scale`.
- 포즈 사각형: 높이 = 포즈 높이, 너비 = 높이 × `poseAspect`, 오른쪽 끝 = 띠 x + 띠 w − right, 아래 끝 = 레이아웃 높이 − 18 × scale.
- 문구 사각형: x = 띠 x + left, 오른쪽 끝 = 포즈 왼쪽 − 12 × scale, 세로 범위 = `cellsBottom` + 16 ~ 레이아웃 높이 − 16.

- [ ] **Step 1: 브랜치를 만든다**

Run: `git switch -c feat/simple-frame`

- [ ] **Step 2: vitest를 설치하고 설정한다**

Run: `npm i -D vitest@^5.1.2`, `vitest.config.ts` 작성, `package.json`에 `"test": "vitest run"` 추가.

- [ ] **Step 3: 실패하는 테스트를 쓴다**

`src/lib/simpleFrame.test.ts`. 네 경우 `[['1x4', false], ['2x3', false], ['2x4', false], ['2x4', true]]`마다:

```ts
it.each(CASES)('%s eight=%s: same cell aspect as the shoot crop', (id, eight) => {
  const L = getLayout(id)
  for (const c of simpleGeometry(L, eight).cells)
    expect(Math.abs(c.w / c.h - cellAspect(L, eight)) / cellAspect(L, eight)).toBeLessThan(0.01)
})
it.each(CASES)('%s eight=%s: same cell count and shotIndex order', (id, eight) => {
  const L = getLayout(id)
  expect(simpleGeometry(L, eight).cells.map((c) => c.shotIndex)).toEqual(cellRects(L, eight).map((c) => c.shotIndex))
})
it.each(CASES)('%s eight=%s: everything inside the canvas, nothing overlaps a cell', (id, eight) => {
  const L = getLayout(id)
  const g = simpleGeometry(L, eight, 0.8)
  // every cell, pose and footerText rect is within 0..L.width, 0..L.height
  // no two cells intersect
  // every pose and footerText rect has zero intersection with every cell
  // each pose top >= g.cellsBottom + 16
  // each footerText right <= its pose left
})
it('1x4 uses the spec numbers', () => {
  const g = simpleGeometry(getLayout('1x4'))
  expect(g.cells[0]).toMatchObject({ x: 66, y: 100, w: 494, h: 353 })
  expect(g.cellsBottom).toBe(1560)
})
it('frameCellRects keeps the old rects for the old themes', () => {
  const L = getLayout('1x4')
  expect(frameCellRects(L, false, 'forest')).toEqual(cellRects(L, false))
  expect(frameCellRects(L, false, 'basic')).toEqual(simpleGeometry(L, false).cells)
})
```

- [ ] **Step 4: 테스트가 실패하는지 확인한다**

Run: `npm test`
Expected: FAIL, `simpleFrame` 모듈이나 함수가 없음.

- [ ] **Step 5: `simpleGeometry`, `frameCellRects`를 `src/lib/simpleFrame.ts`에 구현한다**

위 표를 `Record<LayoutId, …>` 상수 하나로 두고 계산한다. 이 파일은 DOM과 캔버스를 쓰지 않는다.

- [ ] **Step 6: 테스트가 통과하는지 확인한다**

Run: `npm test` 후 `npm run build`
Expected: 테스트 모두 PASS, 빌드 오류 없음.

- [ ] **Step 7: 커밋**

```bash
git add package.json package-lock.json vitest.config.ts src/lib/simpleFrame.ts src/lib/simpleFrame.test.ts
git commit -m "심플 프레임: 칸 비율을 유지하는 새 배치 계산"
```

### Task 2: 색, 포즈, 문구 맞추기와 새 팔레트

**Files:**
- Modify: `src/lib/simpleFrame.ts`
- Create: `src/lib/framePresets.ts` (`FRAME_COLORS`를 compose.ts에서 옮긴다. compose.ts는 p5를 불러오는 pen.ts를 import해서 node 테스트에서 불러올 수 없기 때문이다. compose.ts는 `export { FRAME_COLORS } from './framePresets'`로 다시 내보낸다)
- Modify: `src/lib/compose.ts:65-76`
- Test: `src/lib/simpleFrame.test.ts`

**Interfaces:**
- Consumes: Task 1의 `simpleGeometry`.
- Produces:
  - `type PoseId = 'camera' | 'vsign'`
  - `interface SimpleStyle { ink: string; soft: string; cell: string; pose: PoseId; paper: boolean }` (`soft`는 `rgba(...)` 문자열)
  - `simpleStyle(frameColor: string, bgLuminance?: number): SimpleStyle` 배경 사진이 있으면 샘플한 상대 휘도(0~1)를 넘기고, 없으면 `frameColor`에서 계산한다. 휘도 < 0.18이면 어두운 바탕.
  - `interface FooterLines { lines: string[]; font: 'serif' | 'sans'; size: number }`
  - `fitFooterText(text: string, maxW: number, measure: (s: string, font: 'serif' | 'sans', size: number) => number, scale?: number): FooterLines`
  - `FRAME_COLORS`(framePresets.ts): 위 Global Constraints 팔레트 8개, 라벨은 한국어 이름.

규칙:
- 어두운 바탕: ink `#f4ecdc`, soft 60%, cell `#f3ebdd`. 밝은 바탕: ink `#7b481e`, soft 55%, cell = 바탕색 RGB × 0.93. 단 `#3e5442`는 cell `#f3ebdd`, `#f6efe4`는 cell `#e9e2d5`.
- pose: `#3e5442`(대소문자 무시)이고 배경 사진이 없을 때만 `camera`, 나머지는 `vsign`.
- paper: `#f6efe4`이고 배경 사진이 없을 때만 true.
- `fitFooterText`: 빈 문자열이나 공백이면 `{ lines: ['remember us', 'just like this'], font: 'serif', size: 27 * scale }`. 그 밖에는 sans로 27×scale부터 1씩 줄여 한 줄에 맞추고, 16×scale에서도 넘치면 단어 경계(없으면 글자 경계)로 두 줄, 그래도 넘치면 둘째 줄 끝을 "…"로 줄인다.

- [ ] **Step 1: 실패하는 테스트를 쓴다**

```ts
const measure = (s: string, _f: 'serif' | 'sans', size: number) => [...s].length * size * 0.6
it('forest preset', () => expect(simpleStyle('#3E5442')).toMatchObject({ ink: '#f4ecdc', cell: '#f3ebdd', pose: 'camera', paper: false }))
it('cream preset', () => expect(simpleStyle('#f6efe4')).toMatchObject({ ink: '#7b481e', cell: '#e9e2d5', pose: 'vsign', paper: true }))
it('navy and charcoal are dark', () => { expect(simpleStyle('#2d3a4f').ink).toBe('#f4ecdc'); expect(simpleStyle('#2e2c29').ink).toBe('#f4ecdc') })
it('sage and white are light', () => { expect(simpleStyle('#c7cfb7').ink).toBe('#7b481e'); expect(simpleStyle('#ffffff').ink).toBe('#7b481e') })
it('bg photo luminance decides ink, never camera or paper', () => {
  expect(simpleStyle('#3e5442', 0.17)).toMatchObject({ ink: '#f4ecdc', pose: 'vsign', paper: false })
  expect(simpleStyle('#f6efe4', 0.19)).toMatchObject({ ink: '#7b481e', pose: 'vsign', paper: false })
})
it('empty text gives the default two lines', () =>
  expect(fitFooterText('  ', 300, measure)).toEqual({ lines: ['remember us', 'just like this'], font: 'serif', size: 27 }))
it('short text stays one line at full size', () => expect(fitFooterText('우리 첫 네컷', 300, measure)).toMatchObject({ lines: ['우리 첫 네컷'], size: 27 }))
it('long text shrinks, then wraps, then ellipsizes, never wider than maxW', () => {
  for (const t of ['숭실대 미디어앤테크 기말 프로젝트 촬영', 'AAAAAAAAAAAAAAAAAAAA', '🐿️🐿️🐿️🐿️🐿️🐿️🐿️🐿️🐿️🐿️🐿️🐿️🐿️🐿️🐿️🐿️🐿️🐿️🐿️🐿️']) {
    const r = fitFooterText(t, 200, measure)
    expect(r.size).toBeGreaterThanOrEqual(16)
    expect(r.lines.length).toBeLessThanOrEqual(2)
    for (const l of r.lines) expect(measure(l, 'sans', r.size)).toBeLessThanOrEqual(200)
  }
})
it('palette matches the approved eight', () =>
  expect(FRAME_COLORS.map((c) => c.value)).toEqual(['#ffffff', '#f6efe4', '#c7cfb7', '#cfdbe2', '#e8cfc8', '#3e5442', '#2d3a4f', '#2e2c29']))
```

- [ ] **Step 2: 테스트가 실패하는지 확인한다**

Run: `npm test`
Expected: FAIL, `simpleStyle`, `fitFooterText`가 없고 팔레트가 다름.

- [ ] **Step 3: `simpleStyle`, `fitFooterText`를 구현하고 `FRAME_COLORS`를 바꾼다**

휘도는 WCAG 상대 휘도 공식을 쓴다. 라벨: 하양, 크림, 세이지, 흐린 하늘, 말린 장미, 숲 초록, 남색, 먹색.

- [ ] **Step 4: 테스트가 통과하는지 확인한다**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: 커밋**

```bash
git add src/lib/simpleFrame.ts src/lib/simpleFrame.test.ts src/lib/framePresets.ts src/lib/compose.ts
git commit -m "심플 프레임: 바탕에 맞춘 글씨 색과 포즈, 문구 맞추기, 새 팔레트"
```

### Task 3: 그림 자산과 글꼴

**Files:**
- Create: `public/brand/poses/camera.png`, `public/brand/poses/vsign.png`
- Create: `public/frames/paper.webp`
- Create: `src/assets/fonts/Outfit-Regular.ttf`, `Outfit-Bold.ttf`, `InstrumentSerif-Italic.ttf`, `DMMono-Regular.ttf`, 각 OFL 라이선스 파일
- Modify: `src/styles/fonts.css`
- Create: `src/lib/simpleFonts.ts`

**Interfaces:**
- Produces:
  - `POSE_SRC: Record<PoseId, string>` (`asset('/brand/poses/camera.png')` 등), `PAPER_SRC = asset('/frames/paper.webp')` (`simpleFonts.ts`가 아니라 `simpleFrameDraw.ts`에서 정의해도 됨. 위치는 Task 4가 import하는 곳 하나로)
  - `ensureSimpleFonts(): Promise<void>` 네 글꼴을 `document.fonts.load`로 한 번만 불러오고(이후 호출은 같은 Promise), 실패해도 reject하지 않는다.
  - CSS 글꼴 이름: `"Outfit"`(400, 700), `"Instrument Serif"`(italic 400), `"DM Mono"`(400)

- [ ] **Step 1: 그림을 옮긴다**

원본: `docs/superpowers/specs/2026-12-13-simple-frame-assets/pose-camera.png`, `pose-vsign.png`, `paper.png`.
- 포즈: 투명 여백을 잘라내고(`getbbox`) 높이 600px로 줄여 PNG로 저장한다. 다른 처리는 하지 않는다.
- 종이: 2048px 정사각 그대로 WebP(quality 85)로 저장한다.

Run: `python3 -c "from PIL import Image; [print(p, Image.open(p).size, Image.open(p).mode) for p in ['public/brand/poses/camera.png','public/brand/poses/vsign.png','public/frames/paper.webp']]"`
Expected: 포즈 두 장은 높이 600, 모드 RGBA. 종이는 (2048, 2048).

- [ ] **Step 2: 글꼴을 옮기고 등록한다**

원본: `/Users/eunji/.claude/skills/synced/b40cea2d-f8bb-437e-a9b7-6ab82e3bf5c7_c588fe51-4827-4cc9-b369-89cd20f558d7/canvas-design/canvas-fonts/`의 `Outfit-Regular.ttf`, `Outfit-Bold.ttf`, `InstrumentSerif-Italic.ttf`, `DMMono-Regular.ttf`와 `Outfit-OFL.txt`, `InstrumentSerif-OFL.txt`(없으면 InstrumentSans-OFL.txt를 참고해 같은 프로젝트의 OFL 원문), `DMMono-OFL.txt`. `fonts.css`에 Pretendard와 같은 형식으로 `@font-face`를 추가한다(`format("truetype")`, `font-display: swap`).

- [ ] **Step 3: `ensureSimpleFonts`를 구현하고 빌드로 확인한다**

Run: `npm run build`
Expected: 빌드 성공, `dist/assets`에 ttf 네 개가 들어감.

- [ ] **Step 4: 커밋**

```bash
git add public/brand/poses public/frames/paper.webp src/assets/fonts src/styles/fonts.css src/lib/simpleFonts.ts
git commit -m "심플 프레임: 포즈 그림, 종이 질감, 글꼴 추가"
```

### Task 4: 심플 프레임 그리기와 합성 연결

**Files:**
- Create: `src/lib/simpleFrameDraw.ts`
- Modify: `src/lib/compose.ts` (`background`, `composeLayout`, `drawFooter` 호출부, 상단 CONTRACT 주석의 draw order)

**Interfaces:**
- Consumes: `simpleGeometry`, `simpleStyle`, `fitFooterText`(Task 1, 2), `ensureSimpleFonts`, `POSE_SRC`, `PAPER_SRC`(Task 3), compose.ts의 `toDrawable`, `drawCover`, `luminanceAt`(필요하면 export).
- Produces:
  - `drawSimpleBackground(ctx, L, decor, scale): Promise<void>` 바탕만: 배경 사진(cover) > 크림이면 종이 질감(세로로 정사각 타일을 쌓고 홀수 번째는 위아래 반전) > `frameColor` 단색. 기존 `basic-*.webp`는 그리지 않는다.
  - `drawSimpleOverlay(ctx, L, decor, scale, date, eightShotMode): Promise<void>` 사진 위에 올라가는 것: 머리글(`DOTORI`, `4CUT PHOTO`, 날짜), 세로 `DOTORI`, 문구, `DOTORI 4CUT`, 포즈. 배경 사진일 때는 띠마다 머리글 영역의 휘도를 샘플해 `simpleStyle(frameColor, lum)`을 쓴다.

compose.ts 연결:
- `background()`: `decor.theme === 'basic'`이면 `drawSimpleBackground`만 하고 `sideInset = 0`. 캐시 키는 그대로.
- `composeLayout()`: 칸은 `frameCellRects(layout, eightShotMode, decor.theme)`. 사진이 없는 칸은 `basic`이면 `simpleStyle(...).cell`, 아니면 지금처럼 `#e8e8ec`. 칸은 `basic`일 때 반경 5×scale의 둥근 사각형으로 클립해서 그린다.
- `basic`이면 `drawFooter` 대신 `await ensureSimpleFonts()` 후 `drawSimpleOverlay`. 스티커와 펜은 그 위에 지금처럼.

글씨 값(1x4 기준, 모두 × 띠 `scale`): `DOTORI` Outfit 700 27px 자간 2.2px, `4CUT PHOTO` Outfit 400 12.5px 자간 3.2px soft(기준선 + 6 아래 줄), 날짜 DM Mono 15px 자간 1.5px 오른쪽 정렬, 세로 `DOTORI` Outfit 400 40px 자간 12px soft(아래에서 위로, 마지막 칸 아래 끝 기준, 띠 왼쪽 여백 가운데), 기본 문구 Instrument Serif italic 27px 줄 간격 1.42, `DOTORI 4CUT` Outfit 400 12px 자간 3px soft. `decor.dateOn`이 false면 날짜를 그리지 않는다. 자간은 `ctx.letterSpacing`을 쓴다.

- [ ] **Step 1: `simpleFrameDraw.ts`를 구현하고 compose.ts에 연결한다**

- [ ] **Step 2: 타입과 테스트가 그대로인지 확인한다**

Run: `npm run build && npm test`
Expected: 둘 다 성공.

- [ ] **Step 3: 시안과 나란히 비교한다**

Run: `npm run dev` 후 브라우저로
- `http://localhost:5173/?screen=decorate&shots=full&layout=1x4`
- `…&layout=2x4`, `…&layout=2x4&eight=1`, `…&layout=2x3`

기본 상태(숲 초록이 기본이 되기 전이면 프레임 탭에서 색 `#3e5442` 선택)의 미리보기를 캡처해 `docs/superpowers/specs/2026-12-13-simple-frame-assets/final-forest-strip.png`, `final-forest-sheet.png`와 나란히 본다.
Expected: 구성과 정렬이 시안과 같고, 칸 안에 글씨나 다람쥐가 없다. 1x4는 칸이 시안보다 조금 크고 머리글이 조금 위다(설계에서 승인됨).

- [ ] **Step 4: 저장 결과를 확인한다**

같은 화면에서 저장으로 가서 PNG, GIF, WebM을 각각 저장한다.
Expected: 세 파일 모두 첫 장면부터 Outfit, Instrument Serif로 그려진 머리글과 문구, 오늘 날짜, 다람쥐가 보인다. 시스템 글꼴로 그려진 프레임이 하나도 없다.

- [ ] **Step 5: 커밋**

```bash
git add src/lib/simpleFrameDraw.ts src/lib/compose.ts
git commit -m "심플 프레임: 머리글, 세로 글씨, 문구, 다람쥐를 합성에 그리기"
```

### Task 5: 프레임 탭, 기본값, 스티커 위치

**Files:**
- Modify: `src/lib/framePresets.ts` (`THEME_CARDS` 추가), `src/lib/compose.ts` (`THEMES` 제거, 다시 내보내기)
- Modify: `src/screens/decorate/FramePanel.tsx` (테마 카드, `useThemeThumbs`)
- Modify: `src/store/useApp.ts:129-138` (`initialDecor`)
- Modify: `src/screens/decorate/stickers.ts:32` (첫 위치)

**Interfaces:**
- Consumes: `frameCellRects`(Task 1), `FRAME_COLORS`(Task 2).
- Produces:
  - `THEME_CARDS: { key: string; label: string; theme: ThemeId; frameColor?: string }[]` (framePresets.ts에서 export, 테스트는 여기서 import) 순서: `{ key: 'moss', label: '숲 초록', theme: 'basic', frameColor: '#3e5442' }`, `{ key: 'cream', label: '크림', theme: 'basic', frameColor: '#f6efe4' }`, 도토리 숲(`forest`), 숭실대 캠퍼스(`campus`), 레트로 픽셀(`retro`), 가을 낙엽(`autumn`). 기존 `THEMES`는 이것으로 대체하고 쓰는 곳을 모두 바꾼다.

규칙:
- 카드 선택 표시: `basic` 카드는 `theme === 'basic' && !bgImage && frameColor(소문자) === card.frameColor`, 나머지는 지금과 같다. 카드를 누르면 `{ theme, bgImage: null, ...(frameColor ? { frameColor } : {}) }`.
- 테마 썸네일은 카드 `key`로 저장하고 카드의 `frameColor`(없으면 현재 색)로 그린다. 그리드는 6개가 들어가게 `grid-cols-3`.
- 색 줄과 직접 고르기, 배경 사진 올리기는 지금처럼 `theme: 'basic'`으로 바꾼다.
- `initialDecor()`: `theme: 'basic'`, `frameColor: '#3e5442'`.
- 새 스티커 첫 y: `frameCellRects(layout, false, theme)`로 칸 전체 영역의 세로 가운데. 호출부가 theme을 넘기도록 시그니처에 `theme: ThemeId`를 추가한다.

- [ ] **Step 1: 실패하는 테스트를 쓴다**

`src/lib/simpleFrame.test.ts`에 추가:

```ts
it('theme cards: two simple presets first, then the four old themes', () =>
  expect(THEME_CARDS.map((c) => [c.label, c.theme, c.frameColor])).toEqual([
    ['숲 초록', 'basic', '#3e5442'], ['크림', 'basic', '#f6efe4'],
    ['도토리 숲', 'forest', undefined], ['숭실대 캠퍼스', 'campus', undefined], ['레트로 픽셀', 'retro', undefined], ['가을 낙엽', 'autumn', undefined],
  ]))
it('new sessions start on forest green', () =>
  expect(useApp.getState().decor).toMatchObject({ theme: 'basic', frameColor: '#3e5442' }))
```

- [ ] **Step 2: 테스트가 실패하는지 확인한다**

Run: `npm test`
Expected: FAIL, `THEME_CARDS`가 없고 기본 색이 `#ffffff`.

- [ ] **Step 3: 구현한다**

- [ ] **Step 4: 테스트, 빌드, 화면을 확인한다**

Run: `npm test && npm run build`, 그리고 `http://localhost:5173/?screen=decorate&shots=full`
Expected:
- 테스트와 빌드 성공.
- 처음 열면 숲 초록 카드가 선택돼 있고 미리보기가 숲 초록 심플 프레임이다.
- 크림 카드는 종이 질감과 브이 포즈, 팔레트 8색은 각각 승인 시안(`palette.png`)과 같은 글씨 색과 포즈다.
- 배경 사진을 올리면 새 틀 위에 사진이 깔리고 글씨가 읽힌다. 그 상태에서 카드나 색을 누르면 배경 사진이 지워진다.
- 글자 탭에서 날짜를 끄면 날짜가 사라지고, 문구에 "우리 첫 네컷"을 쓰면 두 줄 문구 자리에 들어가고, 20자 문구는 다람쥐를 넘지 않는다.
- 스티커를 추가하면 칸 영역 가운데쯤에 놓인다.

- [ ] **Step 5: 커밋**

```bash
git add src/lib/framePresets.ts src/lib/compose.ts src/screens/decorate/FramePanel.tsx src/store/useApp.ts src/screens/decorate/stickers.ts src/screens/decorate/StickerPanel.tsx src/lib/simpleFrame.test.ts
git commit -m "꾸미기: 숲 초록과 크림 카드, 새 팔레트, 숲 초록 기본값"
```

### Task 6: 문서 정리와 마무리 확인

**Files:**
- Modify: `README.md` (꾸미기 기능 목록의 색 8가지와 테마 목록: "테마 6종(숲 초록, 크림, 도토리 숲, 숭실대 캠퍼스, 레트로 픽셀, 가을 낙엽)", 기술 스택에 글꼴 추가)
- Modify: `docs/user-flow.md` (Decorate 절의 프레임 탭 설명)
- Modify: `src/lib/compose.ts` 상단 CONTRACT 주석(새 틀의 draw order 한 줄)

- [ ] **Step 1: 문서를 고친다**

- [ ] **Step 2: 전체 확인**

Run: `npm test && npm run lint && npm run build`
Expected: 모두 성공.

- [ ] **Step 3: 사용자 확인용 캡처**

네 레이아웃(1x4, 2x3, 2x4, 2x4 8컷)과 숲 초록, 크림의 꾸미기 미리보기를 캡처해 시안과 나란히 사용자에게 보여 준다(1x4 칸 크기 변화, 6컷 구성 확인용).

- [ ] **Step 4: 커밋**

```bash
git add README.md docs/user-flow.md src/lib/compose.ts
git commit -m "문서: 심플 프레임과 새 팔레트 반영"
```
