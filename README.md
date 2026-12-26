# Agent Office

내 컴퓨터와 서버에서 도는 봇이 **결과를 내고 있는지** 한 화면에서 봅니다. 설치하면 내가 쓰는 AI(Claude Code, Codex 등)가 MCP로 봇을 찾아 이름을 짓고 칸을 만듭니다.

*See whether your scheduled bots actually deliver. Your own AI finds them over MCP and lays out the board. The interface is in Korean.*

![피드: 봇이 내놓은 것](docs/feed.png)
![작업: 켜짐과 상태](docs/jobs.png)

두 그림은 지어낸 데이터로 만든 시연판입니다.

## 설치

Node.js 22.13 이상만 있으면 됩니다. 다른 패키지는 받지 않습니다.

```bash
git clone https://github.com/deepdivekr/agent-office.git ~/agent-office
```

쓰는 AI에 등록합니다.

```bash
claude mcp add --scope user agent-office -- node --no-warnings ~/agent-office/mcp.mjs   # Claude Code
codex mcp add agent-office -- node --no-warnings ~/agent-office/mcp.mjs                 # Codex
```

다른 MCP 클라이언트에는 이렇게 적습니다. 경로는 전체 경로로 바꿉니다.

```json
{ "mcpServers": { "agent-office": { "command": "node", "args": ["--no-warnings", "/전체/경로/agent-office/mcp.mjs"] } } }
```

AI를 새로 열고 말합니다.

> 에이전트 오피스 세팅해줘

AI가 봇을 찾고, 스크립트를 읽어 이름과 하는 일을 적고, `http://127.0.0.1:4711`에 화면을 켭니다. 설치하기 전에 모습만 보려면 `node --no-warnings ~/agent-office/demo/demo.mjs`를 실행합니다.

## 봇을 어떻게 찾나

목록을 적은 md 파일을 읽는 것이 아니라 **스케줄러를 직접 읽습니다.**

| 있는 곳 | 읽는 것 |
|---|---|
| 리눅스, WSL | 내 crontab, systemd 타이머와 서비스 |
| 맥 | 내 crontab, `~/Library/LaunchAgents` |
| 윈도우 | 작업 스케줄러(최상위 폴더) |
| 어디나 | Docker 컨테이너, Codex 앱의 자동 작업 |
| 다른 서버 | ssh로 들어가 같은 것을 읽음 |

찾지 못하는 것: GitHub Actions나 n8n처럼 다른 서비스 안에서 도는 일, Claude 앱의 예약 작업, 큰 서비스 하나 안에서 도는 봇, `/etc/cron.d`. 이런 작업은 끝날 때 MCP의 `post`를 부르게 하면 화면에 나옵니다.

맥의 launchd와 윈도우에서 바로 실행하는 것은 지어낸 자료로만 시험했습니다. 안 되면 이슈로 알려 주세요.

## "정상"의 뜻

오류 없이 끝났다고 정상으로 치지 않습니다. 결과가 나왔을 때만 남는 로그 줄이나 파일을 AI가 찾아 규칙으로 적고, 돌았는데 그것이 없으면 **확인 필요**가 됩니다. 규칙이 없는 cron 작업은 **모름**입니다. systemd와 윈도우 작업은 규칙이 없으면 실행 오류만 잡습니다.

## 디자인 규칙

이름 짓는 법, 묶는 법, 아이콘과 색, 한 줄 기록의 말투는 [guide.md](guide.md)에 있습니다. AI는 세팅하기 전에 이것을 읽고, 저장할 때 `design.mjs`가 다시 검사합니다. 어긋나면 저장되지 않고 AI가 고쳐서 다시 냅니다.

## 서버 더하기

서버에도 같은 저장소를 받고 Node.js 22.13 이상을 둡니다. 비밀번호 없이 ssh로 들어갈 수 있어야 합니다. 그다음 AI에게 "me@my-server도 에이전트 오피스에 더해줘"라고 합니다. 서버에 새 포트를 열거나 늘 도는 프로그램을 두지 않습니다.

## 안전

- 화면은 `127.0.0.1`에서만 열리고 비밀번호가 없습니다. 여러 사람이 같이 쓰는 컴퓨터에서는 다른 계정도 열 수 있으니 혼자 쓰는 컴퓨터에 설치합니다.
- AI가 MCP로 넣을 수 있는 것은 이름, 분류, 로그에서 읽을 줄뿐입니다. 명령을 실행하는 규칙은 MCP로 넣을 수 없습니다.
- 자료는 `~/.agent-office`에만 있고 이 프로그램이 밖으로 보내지 않습니다. 단, 세팅하는 AI는 작업의 명령과 로그 일부를 읽습니다. 비밀로 보이는 글은 가리지만 완벽하지 않습니다.
- 찾기와 세팅은 crontab, 서비스, 스크립트를 바꾸지 않습니다.
- 켜고 끄는 스위치는 처음에 꺼져 있습니다. 쓰려면 AI에게 "버튼 켜줘"라고 합니다. 지우기는 없습니다. 맥의 launchd는 읽기만 합니다.
- 폰에서 보려면 `tailscale serve 4711`을 켜고 AI에게 내 Tailscale 로그인 이름을 알려 준 뒤 화면을 껐다 켭니다. 그 사람에게만 열립니다.

## 끄기와 지우기

```bash
node --no-warnings ~/agent-office/office.mjs        # 화면 켜기
node --no-warnings ~/agent-office/office.mjs stop   # 화면 끄기
```

컴퓨터를 다시 켜면 화면은 저절로 켜지지 않습니다. 지우려면 화면을 끄고 MCP 등록과 `~/agent-office`, `~/.agent-office`를 지웁니다.

## 예전 버전

0.8까지의 코드는 [`legacy-0.8`](https://github.com/deepdivekr/agent-office/tree/legacy-0.8) 가지에 있습니다. 2.0은 처음부터 새로 만든 판이라 0.8의 설정을 이어받지 않습니다.

## 라이선스

Apache-2.0. 글꼴 Pretendard와 Nunito는 SIL OFL 1.1, 아이콘 Phosphor Icons와 움직임을 참고한 Lucian UX/UI Prompt는 MIT입니다. 자세한 것은 [NOTICE](NOTICE)에 있습니다.
