![Qbit: real-time multiplayer quiz and coding arena](Qbit-Brand-Kit/social/github-social-preview-1280x640.png)

# Qbit

A live quiz arena. A host opens a room, players join with a 6-character code, and everyone gets the
same question at the same moment. Faster correct answers score more.

Two API nodes share every game, and a round still locks on time if the node that started it dies.

**Stack:** Angular 22, Express 5, Socket.IO 4, Redis 7, BullMQ, MongoDB 8, Nginx, Docker Compose, TypeScript.

## Benchmark

50 bots, 5 questions, through Nginx on one Windows 11 laptop (8 logical CPUs, 8 GB for Docker).
Recorded on 28 December 2026 with `npm run bots -- --auto-host`.

| Metric | Result |
| --- | --- |
| Submissions sent | 350 |
| Accepted | 225 |
| Rejected as duplicate (5 bots sending 5 answers within 10 ms) | 100 |
| Rejected as late (5 bots answering 500 ms after the deadline) | 25 |
| Dropped connections that recovered mid-round | 25 of 25 |
| Answer ACK p50 / p95 / p99 | 4.2 ms / 8.4 ms / 10.6 ms |
| Players scored twice | 0 |
| Score differences between Redis and MongoDB | 0 |

All bots share one IP address, so `ip_hash` sends them to a single API node. Traffic between nodes is
covered separately by `npm run verify:cluster`.

## Architecture

```mermaid
flowchart TB
  C["Angular clients<br/>host and players"] -->|HTTPS + WebSocket| N["Nginx<br/>ip_hash, WS upgrade"]
  N --> A1["api-1<br/>Express + Socket.IO"]
  N --> A2["api-2<br/>Express + Socket.IO"]
  N --> W["client<br/>static Angular build"]

  subgraph hot["Hot path: every live round"]
    R[("Redis 7<br/>room state, Lua scoring, ZSET leaderboard,<br/>Socket.IO stream, BullMQ jobs")]
  end
  subgraph cold["Cold path: before and after a match"]
    M[("MongoDB 8<br/>users, quizzes, match results")]
  end

  A1 <--> R
  A2 <--> R
  R -->|delayed jobs| K["worker<br/>round timer, archive, room cleanup"]
  K -->|question:locked| R
  K -->|one document per match| M
  A1 -->|read quiz once per room| M
  A2 --> M
```

A room moves through one state machine, stored in Redis and changed only by Lua scripts:

```mermaid
stateDiagram-v2
  direction LR
  [*] --> LOBBY
  LOBBY --> ACTIVE: start
  ACTIVE --> LOCKED: timer, everyone answered, or host
  LOCKED --> LEADERBOARD: show
  LEADERBOARD --> ACTIVE: next question
  LEADERBOARD --> FINISHED: finish
  FINISHED --> [*]: archived
```

## Decisions and trade-offs

**Lua for scoring.** Checking the phase, taking the duplicate lock, adding the score and counting the
answer are one atomic script. As separate commands, an answer could pass the phase check, lose the
race with the lock, and score after the leaderboard was read. The cost is that game rules live partly
in Lua, and a slow script would block Redis, so the scripts only touch a fixed number of keys.

**BullMQ instead of `setTimeout`.** A timer in memory dies with its process and leaves the room
frozen. The deadline is a delayed job in Redis, so any worker can finish the round. The lock is
idempotent and tied to its question number, so the timer, an early lock and a retry cannot lock twice.
The cost is some scheduling delay: the lock landed 230 ms after the deadline in the last
crash test, and 150 ms of that is the grace period.

**A 150 ms grace period.** Answers up to 150 ms late still count, without a speed bonus. The timer job
waits those 150 ms too, otherwise the round would lock before the grace period could help anyone.

**Redis Streams instead of Pub/Sub.** Pub/Sub drops messages while a node is disconnected. With the
Streams adapter a node continues from its last offset. The worker must publish with
`@socket.io/redis-streams-emitter`: the better known `@socket.io/redis-emitter` uses Pub/Sub, which
this adapter never reads, and its events would vanish without an error.

**Progress goes to the host only, at most every 250 ms.** Sending each answer to everyone in a
500-player room would be 250,000 frames per question. Players do not need the count, and a Redis gate
keeps the limit across nodes.

**`{code}` hash tags.** Every room key looks like `room:{QZ4822}:state`, so Redis Cluster keeps a room in one
slot and the multi-key scripts keep working. One room cannot be split across shards, which is fine:
rooms are small and there are many of them.

**No early hints about the answer.** The ACK says that an answer was recorded, not whether it was
right. A sync during the round also hides the new score and rank, because either would give it away.

**WebSocket only.** Clients skip HTTP polling, so sticky sessions are not required. `ip_hash` stays as a
safety net, but it does put everyone behind one campus or office IP on the same node. Removing that
one line gives round robin.

### What happens when something breaks

| Failure | Result |
| --- | --- |
| An API node dies mid-round | Clients reconnect to the other node and resume; the worker locks on time |
| A node dies between locking and announcing it | The timer job finds the lock unconfirmed and announces it |
| A player refreshes mid-question | Remaining time and the chosen answer are restored |
| A player's clock is wrong | No effect: the server sends the time left, not a timestamp |
| The host disappears | After 5 minutes the room closes and what was played is archived |
| MongoDB is down when a match ends | The archive job retries 5 times with backoff, then stays in the failed set |

## Run it

Needs Docker Desktop. The commands work in Windows PowerShell 5.1.

```powershell
Copy-Item .env.example .env
```

Edit `.env`: set `JWT_SECRET` to a random string of at least 32 characters and choose a
`SEED_HOST_PASSWORD`. Then start the stack and add the demo host and quiz:

```powershell
docker compose up --build -d --wait
```

```powershell
docker compose exec api-1 node dist/scripts/seed-quiz.js
```

Open <http://localhost:8080>, sign in with the seed account, and choose **Host live**. Join from a
second window with the room code.

**Managed databases.** Set `MONGODB_URI` (for example an Atlas `mongodb+srv://` address) or `REDIS_URL`
(`rediss://` for TLS) in `.env`. Redis must use the `noeviction` policy, or BullMQ jobs can disappear.

**Admin console.** The account whose email is `ADMIN_EMAIL` sees **Admin console** in the profile menu, where it adds
and removes quiz categories without a redeploy. It is created on first start with `ADMIN_PASSWORD`, and
nobody can sign up with that email. To make an existing account the admin, set `ADMIN_EMAIL` to its
email, run `docker compose up -d --wait`, then sign in again. Quizzes that use a removed category keep it.

**Accounts.** New passwords need 8 characters with a capital letter, a small letter, a number and a special
character. The round icon opens the profile menu. Under **Profile**, hosts change their name, their
password, or their email once they open the link sent to the new address. A new password signs their other
devices out. The admin's email only changes through `ADMIN_EMAIL`. **Past quizzes** lists every finished
match with its date.

**Email.** A new host confirms their address before hosting live, and can reset a forgotten password. Until
`SMTP_HOST` is set, emails stay on your machine: read them at <http://localhost:8025>. To send real ones
through Google Workspace or Gmail, turn on 2-Step Verification for the sending account, create an app
password, and fill in `.env`:

| Key | Value |
| --- | --- |
| `APP_URL` | Where people open Qbit, such as `https://qbit.example.com`. Links in emails start with it |
| `SMTP_HOST`, `SMTP_PORT` | `smtp.gmail.com`, `587` |
| `SMTP_USER`, `SMTP_PASSWORD` | The account's address and its app password |
| `MAIL_FROM` | `"Qbit <address>"`, using that address or one of its aliases |

Then run `docker compose up -d --wait`. Accounts older than this feature count as confirmed. Sign-in,
sign-up and email requests are limited per address, counted in Redis so both API nodes share the count.

### Deploy to Render

`render.yaml` sets up the free plan: one web service that runs the API, the background jobs and the web app
from the root `Dockerfile`, plus a free Key Value store. MongoDB stays on Atlas and email on Resend.

1. Push this repository to GitHub, then choose **New > Blueprint** in Render and pick it.
2. Render asks for the secret values. They are never stored in the repository.
3. In Atlas, under **Network Access**, allow the outbound addresses that Render lists for the service.
4. At your DNS provider, point the `qbit` CNAME at the service's `onrender.com` address.

A free service sleeps after 15 quiet minutes and takes about a minute to wake. If the free Key Value store
restarts, live matches are lost; finished ones are safe in MongoDB. At this size, 50 players work, but the
slowest answers take about half a second to confirm.

## Tests and tools

These run on the host and need Node 26.15.1. Run `npm install` in the root and in `server` first, and
keep the stack running.

| Command | What it checks |
| --- | --- |
| `npm run test:server` | API, accounts, email links, Lua scoring, socket gateway, locking and archiving, in a separate test database |
| `npm run bots -- --auto-host` | The 50-bot chaos run above |
| `npm run bots -- --room=ABC234 --bots=50 --url=http://localhost:8080` | The same bots in a room that you host |
| `npm run verify:cluster` | Kills `api-1` mid-round and checks that the game carries on |
| `npm run audit:components` | Every Angular component has separate `.ts`, `.html` and `.scss` files |

`verify:cluster` needs each API node on its own port:

```powershell
docker compose -f docker-compose.yml -f docker-compose.verify.yml up -d --wait
```

## Layout

```text
client/    Angular app: core services, shared components, feature views
server/    router -> validations -> controller -> service -> repository, plus sockets and workers
  src/scripts/   Lua scripts and the seed script
nginx/     Load balancer config
scripts/   Bot swarm, cluster check, component audit
```
